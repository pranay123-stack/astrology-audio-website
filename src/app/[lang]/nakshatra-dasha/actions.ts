"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { nakshatraWindow, type NakshatraWindow } from "@/lib/kp/engine";
import { nakshatraDashaTree } from "@/lib/kp/lords";
import { getAdmin } from "@/lib/auth/admin";
import { getToolAccess, spendTry, type ToolAccess } from "@/lib/auth/tool-access";
import { MATCH_HOURS, matchPattern, type BatCall } from "@/lib/kp/match-patterns";
import { matchVerdict, type Side, type Verdict } from "@/lib/kp/match-verdict";
import { lookupMarket } from "@/lib/odds/the-odds-api";
import { rateLimit } from "@/lib/rate-limit";

/** What every visitor sees: the teams, the reading and the market, never the dasha periods. */
export interface MatchReading {
  at: number;
  hours: number;
  teams: [string, string];
  batFirst: Side;
  /** The pattern of the period running when play begins (null: none given for that period yet). */
  call: BatCall | null;
  verdict: Verdict;
  /** Team 1 or 2 the market (or the visitor) makes favourite after the toss. */
  favourite: Side | null;
  favouriteFrom: "market" | "you" | null;
  /** League or international: from the odds feed, or as chosen. Null when unknown. */
  international: boolean | null;
  market:
    | { status: "off" | "notFound" | "error" | "skipped" }
    | { status: "found"; sportTitle: string; names: [string, string]; prices: [number, number] | null; books: number; checkedAt: number };
}

/** For the administrator only: the nakshatra(s) of the match and the pattern of each main period. */
export interface AdminDetail {
  windows: NakshatraWindow[];
  /** "Ke-Me" → its call, for the main periods that run in these nakshatras. */
  calls: Record<string, BatCall>;
}

export type MatchResponse =
  | { ok: true; reading: MatchReading; admin: AdminDetail | null; access: ToolAccess }
  | { ok: false; error: string; locked?: true; access?: ToolAccess };

/** The page opens on the present moment: looking at "now" is free, every other time uses a try. */
const NOW_SLACK_MS = 10 * 60 * 1000;
const MIN_MS = Date.UTC(1800, 0, 1);
const MAX_MS = Date.UTC(2200, 0, 1);

const team = z.string().trim().min(1).max(60);
const Input = z.object({
  at: z.number().finite().min(MIN_MS).max(MAX_MS),
  hours: z.number().refine((h) => (MATCH_HOURS as readonly number[]).includes(h)),
  team1: team,
  team2: team,
  batFirst: z.union([z.literal(1), z.literal(2)]),
  /** "auto" = from the odds feed. */
  favourite: z.union([z.literal("auto"), z.literal(1), z.literal(2)]),
  kind: z.enum(["auto", "league", "intl"]),
});
export type MatchInput = z.input<typeof Input>;

/**
 * Reads a match: the Nakshatra Dasha pattern of the period running when play begins, turned into
 * a team with the toss (who bats first), and, for league matches, the market favourite after the
 * toss (more likely to lose). Nothing is stored. Any moment other than the present uses one of a
 * visitor's free tries; members and administrators have no limit. Only an administrator gets the
 * dasha periods themselves.
 */
export async function readMatch(raw: MatchInput): Promise<MatchResponse> {
  const parsed = Input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Please fill in both teams, the date and time, and who bats first." };
  const input = parsed.data;
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  if (!rateLimit(`nakdasha:${ip}`, 120, 10 * 60 * 1000).ok) return { ok: false, error: "Too many requests in a short time. Please wait a few minutes." };
  const isNow = Math.abs(input.at - Date.now()) <= NOW_SLACK_MS;
  const gate = isNow ? { ok: true, access: await getToolAccess("nak") } : await spendTry("nak");
  if (!gate.ok) return { ok: false, locked: true, error: "Your free tries are used up. Sign in as a member to continue.", access: gate.access };

  let windows: NakshatraWindow[];
  try {
    windows = [nakshatraWindow(input.at)];
    // A nakshatra lasts 23+ hours, so an 8-hour match crosses at most one edge.
    if (windows[0].end < input.at + input.hours * 3_600_000) windows.push(nakshatraWindow(windows[0].end));
  } catch (err) {
    console.error("nakshatra window failed", err);
    return { ok: false, error: "The Moon's position could not be calculated." };
  }
  const first = windows[0];
  const running = nakshatraDashaTree(first.lord, first.start, first.end, 1).find((p) => p.start <= input.at && input.at < p.end);
  const call = running ? matchPattern(first.lord, running.lord) : null;

  // The odds feed: free to find the match (and so whether it is international); the prices are
  // fetched only when the favourite is left to the market and it is a league match.
  const wantPrices = input.favourite === "auto" && input.kind !== "intl";
  const wantLookup = wantPrices || input.kind === "auto";
  const allowed = wantLookup && rateLimit(`odds:${ip}`, 40, 10 * 60 * 1000).ok;
  const lookup = allowed ? await lookupMarket(input.team1, input.team2, input.at, wantPrices) : null;
  const market: MatchReading["market"] = lookup
    ? lookup.status === "found"
      ? { status: "found", sportTitle: lookup.sportTitle, names: lookup.names, prices: lookup.prices, books: lookup.books, checkedAt: lookup.checkedAt }
      : { status: lookup.status }
    : { status: wantLookup ? "error" : "skipped" };

  const international = input.kind === "intl" ? true : input.kind === "league" ? false : lookup?.status === "found" ? lookup.international : null;
  let favourite: Side | null = null;
  let favouriteFrom: MatchReading["favouriteFrom"] = null;
  if (input.favourite !== "auto") {
    favourite = input.favourite;
    favouriteFrom = "you";
  } else if (market.status === "found" && market.prices && market.prices[0] !== market.prices[1]) {
    favourite = market.prices[0] < market.prices[1] ? 1 : 2;
    favouriteFrom = "market";
  }
  const verdict = matchVerdict({ call, batFirst: input.batFirst, favourite, international });

  const reading: MatchReading = {
    at: input.at,
    hours: input.hours,
    teams: [input.team1, input.team2],
    batFirst: input.batFirst,
    call,
    verdict,
    favourite,
    favouriteFrom,
    international,
    market,
  };

  let admin: AdminDetail | null = null;
  if (await getAdmin()) {
    const calls: Record<string, BatCall> = {};
    for (const w of windows)
      for (const p of nakshatraDashaTree(w.lord, w.start, w.end, 1)) {
        const c = matchPattern(w.lord, p.lord);
        if (c) calls[`${w.lord}-${p.lord}`] = c;
      }
    admin = { windows, calls };
  }
  return { ok: true, reading, admin, access: gate.access };
}
