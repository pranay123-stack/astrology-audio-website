import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { getDataBackend } from "../config";
import { createServiceClient, createSessionClient } from "../data/supabase-clients";
import { rateLimit } from "../rate-limit";
import { getAdmin } from "./admin";
import { getSessionSecret, signToken, verifyToken } from "./tokens";

/**
 * The KP Chart and Nakshatra Dasha tools: anyone gets a few free tries per tool; members (an email
 * and password made by the astrologer in Admin › Members) and administrators use them without a
 * limit. Tries are counted on the server, in a signed cookie, with a per-IP ceiling behind it so a
 * new private window does not reset them indefinitely.
 */
export type ToolKey = "kp" | "nak";
export const TOOL_KEYS: readonly ToolKey[] = ["kp", "nak"];
export const FREE_TRIES = 3;
/** Free tries per tool per IP address per day, across browsers (mobile networks share addresses). */
const IP_TRIES_PER_DAY = 30;
const TRIES_COOKIE = "tool_tries";
const TRIES_TTL_SECONDS = 365 * 24 * 60 * 60;

export interface ToolAccess {
  member: boolean;
  /** The member's email, when signed in as one. */
  email?: string;
  triesLeft: number;
  freeTries: number;
}

export interface Member {
  email: string;
}

/** The signed-in member (or administrator), or null. */
export async function getMember(): Promise<Member | null> {
  if (getDataBackend() === "local") {
    const admin = await getAdmin();
    return admin ? { email: admin.email } : null;
  }
  const supabase = await createSessionClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  // Google sign-in is switched off: only email + password sessions count.
  const { data: s } = await supabase.auth.getSession();
  return passwordSession(s.session?.access_token) ? memberFor(supabase, data.user) : null;
}

/** The access token's `amr` claim says how the session was signed in (getUser above verified it). */
function passwordSession(token: string | undefined): boolean {
  if (!token) return false;
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")) as { amr?: { method?: string }[] };
    return !!claims.amr?.some((a) => a.method === "password");
  } catch {
    return false;
  }
}

async function memberFor(supabase: SupabaseClient, user: User): Promise<Member | null> {
  const { data: row } = await createServiceClient().from("tool_members").select("active").eq("user_id", user.id).maybeSingle();
  if (row?.active === true) return { email: user.email ?? "" };
  const { data: isAdmin } = await supabase.rpc("is_admin");
  return isAdmin === true ? { email: user.email ?? "" } : null;
}

function triesSecret(): string {
  if (getDataBackend() === "local") return getSessionSecret();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  // A key of its own, derived from the server-only secret (never sent to the browser).
  return createHash("sha256").update(`tool-tries|${key}`).digest("hex");
}

/** Tries used per tool, and the last few things a try was spent on (opening one again is free). */
type Used = Record<ToolKey, number> & { seen?: string[] };
const SEEN_KEEP = 20;

async function readUsed(): Promise<Used> {
  const token = (await cookies()).get(TRIES_COOKIE)?.value;
  const payload = verifyToken<Partial<Used>>(token, triesSecret());
  const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  const seen = Array.isArray(payload?.seen) ? payload.seen.filter((x): x is string => typeof x === "string").slice(-SEEN_KEEP) : [];
  return { kp: count(payload?.kp), nak: count(payload?.nak), seen };
}

async function writeUsed(used: Used): Promise<void> {
  (await cookies()).set(TRIES_COOKIE, signToken({ ...used }, TRIES_TTL_SECONDS, triesSecret()), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && !process.env.ALLOW_INSECURE_COOKIES,
    sameSite: "lax",
    path: "/",
    maxAge: TRIES_TTL_SECONDS,
  });
}

async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

const left = (used: number) => Math.max(0, FREE_TRIES - used);

/** What this visitor may do with a tool right now (nothing is counted). */
export async function getToolAccess(tool: ToolKey): Promise<ToolAccess> {
  const member = await getMember();
  if (member) return { member: true, email: member.email, triesLeft: FREE_TRIES, freeTries: FREE_TRIES };
  return { member: false, triesLeft: left((await readUsed())[tool]), freeTries: FREE_TRIES };
}

/**
 * Uses one free try for a visitor who is not a member. `ok: false` when the free tries are used up;
 * members always pass and nothing is counted. `item`: what the try is for (e.g. one match); opening
 * the same item again later costs nothing.
 */
export async function spendTry(tool: ToolKey, item?: string): Promise<{ ok: boolean; access: ToolAccess }> {
  const member = await getMember();
  if (member) return { ok: true, access: { member: true, email: member.email, triesLeft: FREE_TRIES, freeTries: FREE_TRIES } };
  const used = await readUsed();
  const key = item ? `${tool}:${item}` : null;
  if (key && used.seen?.includes(key)) return { ok: true, access: { member: false, triesLeft: left(used[tool]), freeTries: FREE_TRIES } };
  const locked = { ok: false, access: { member: false, triesLeft: 0, freeTries: FREE_TRIES } };
  if (used[tool] >= FREE_TRIES) return locked;
  if (!rateLimit(`tool-tries:${tool}:${await clientIp()}`, IP_TRIES_PER_DAY, 24 * 60 * 60 * 1000).ok) return locked;
  const next: Used = { ...used, [tool]: used[tool] + 1, seen: key ? [...(used.seen ?? []), key].slice(-SEEN_KEEP) : used.seen };
  await writeUsed(next);
  return { ok: true, access: { member: false, triesLeft: left(next[tool]), freeTries: FREE_TRIES } };
}

export type MemberLoginResult = { ok: true } | { ok: false; error: string };

/** Email + password sign-in for members. Accounts that are not (active) members are signed out again. */
export async function loginMember(email: string, password: string): Promise<MemberLoginResult> {
  if (getDataBackend() === "local") {
    return { ok: false, error: "Member sign-in works only with Supabase (in local mode, sign in to the admin panel)." };
  }
  const limit = rateLimit(`member-login:${await clientIp()}`, 10, 15 * 60 * 1000);
  if (!limit.ok) {
    return { ok: false, error: `Too many attempts. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.` };
  }
  const supabase = await createSessionClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error || !data.user) return { ok: false, error: "invalid" };
  if (!(await memberFor(supabase, data.user))) {
    await supabase.auth.signOut({ scope: "local" });
    return { ok: false, error: "notMember" };
  }
  return { ok: true };
}

export async function logoutMember(): Promise<void> {
  if (getDataBackend() === "local") return;
  const supabase = await createSessionClient();
  await supabase.auth.signOut({ scope: "local" });
}
