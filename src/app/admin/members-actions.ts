"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { addMember, MemberError, removeMember, setMemberActive, setMemberPassword } from "@/lib/auth/members";
import { getDataBackend } from "@/lib/config";

type Result = { ok: true } | { ok: false; error: string };

const password = z.string().min(8, "The password needs at least 8 characters").max(72, "The password can have at most 72 characters");
const memberSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email")),
  name: z.string().trim().max(80),
  password,
});
const id = z.uuid();

async function run(work: () => Promise<void>): Promise<Result> {
  await requireAdmin();
  if (getDataBackend() === "local") return { ok: false, error: "Members need Supabase (not available in local mode)." };
  try {
    await work();
    return { ok: true };
  } catch (err) {
    if (err instanceof MemberError) return { ok: false, error: err.message };
    console.error("[admin] members:", err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Please check the details.";

export async function addMemberAction(input: { email: string; name: string; password: string }): Promise<Result> {
  const parsed = memberSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  return run(() => addMember(parsed.data));
}

export async function setMemberActiveAction(userId: string, active: boolean): Promise<Result> {
  if (!id.safeParse(userId).success) return { ok: false, error: "No such member." };
  return run(() => setMemberActive(userId, active));
}

export async function setMemberPasswordAction(userId: string, newPassword: string): Promise<Result> {
  if (!id.safeParse(userId).success) return { ok: false, error: "No such member." };
  const parsed = password.safeParse(newPassword);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  return run(() => setMemberPassword(userId, parsed.data));
}

export async function removeMemberAction(userId: string): Promise<Result> {
  if (!id.safeParse(userId).success) return { ok: false, error: "No such member." };
  return run(() => removeMember(userId));
}
