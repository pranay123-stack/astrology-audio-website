"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { nakshatraWindow, type NakshatraWindow } from "@/lib/kp/engine";
import { nakshatraDashaTree } from "@/lib/kp/lords";
import { getAdmin } from "@/lib/auth/admin";
import { getToolAccess, spendTry, type ToolAccess } from "@/lib/auth/tool-access";
import { matchPattern, type BatCall } from "@/lib/kp/match-patterns";
import { matchVerdict, type Side, type Verdict } from "@/lib/kp/match-verdict";
import { espnMatch, espnMatches, espnToss, type Match } from "@/lib/odds/espn";
import { lookupMarket } from "@/lib/odds/the-odds-api";
import { rateLimit } from "@/lib/rate-limit";

/** The toss is taken as 30 minutes before the start (T20 and ODI); the prediction opens 10 minutes after it. */
const TOSS_BEFORE_START_MS = 30 * 60 * 1000;
const OPENS_AFTER_TOSS_MS = 10 * 60 * 1000;
const HOUR_MS = 3_600_000;

/** A match box on the page. Times are UTC milliseconds; the page shows them in the visitor's time zone. */
export interface MatchCard {
  league: string;
  event: string;
  leagueName: string;
  home: string;
  away: string;
  startMs: number;
  hours: number;
  format: "T20" | "ODI";
  international: boolean;
  /** ESPN's state: "pre", "in" or "post". */
  state: string;
  /** When "Show prediction" works: from 10 minutes after the toss until the match ends. */
  opensAt: number;
  endsAt: number;
}

/** What every visitor sees: the teams, the reading and the market, never the dasha periods. */
export interface MatchReading {
  at: number;
  hours: number;
  leagueName: string;
  format: "T20" | "ODI";
  /** ESPN's names: home, away. */
  teams: [string, string];
  /** Side 1 or 2 (of `teams`) batting first, from the toss; null until the toss is known. */
  batFirst: Side | null;
  toss: { status: "error" } | { status: "found"; text: string | null };
  /** The pattern of the period running when play begins (null: none given for that period yet). */
  call: BatCall | null;
  verdict: Verdict;
  /** Side 1 or 2 the market makes favourite (lower odds). */
  favourite: Side | null;
  international: boolean;
  market:
    | { status: "off" | "notFound" | "error" }
    | { status: "found"; sportTitle: string; names: [string, string]; prices: [number, number] | null; books: number; checkedAt: number };
}

/** For the administrator only: the nakshatra(s) of the match and the pattern of each main period. */
export interface AdminDetail {
  windows: NakshatraWindow[];
  /** "Ke-Me" → its call, for the main periods that run in these nakshatras. */
  calls: Record<string, BatCall>;
}

export type ListResponse = { ok: true; matches: MatchCard[]; admin: boolean; now: number } | { ok: false; error: string };

export type MatchResponse =
  | { ok: true; reading: MatchReading; admin: AdminDetail | null; access: ToolAccess }
  /** `closed`: outside the prediction window ("early": it opens at `opensAt`; "ended": the match is over). */
  | { ok: false; error: string; locked?: true; closed?: "early" | "ended"; opensAt?: number; access?: ToolAccess };

async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

const card = (m: Match): MatchCard => ({
  league: m.league,
  event: m.event,
  leagueName: m.leagueName,
  home: m.home,
  away: m.away,
  startMs: m.startMs,
  hours: m.hours,
  format: m.format,
  international: m.international,
  state: m.state,
  opensAt: m.startMs - TOSS_BEFORE_START_MS + OPENS_AFTER_TOSS_MS,
  endsAt: m.startMs + m.hours * HOUR_MS,
});

const Range = z.object({ from: z.number().finite(), to: z.number().finite() }).refine((r) => r.to > r.from && r.to - r.from <= 2 * 24 * HOUR_MS);

/**
 * The T20 and one-day matches of a day (the visitor's own day, given as its start and end). Free:
 * listing uses no try. Visitors get today only; the administrator can open any day.
 */
export async function listMatches(range: { from: number; to: number }): Promise<ListResponse> {
  const parsed = Range.safeParse(range);
  if (!parsed.success) return { ok: false, error: "Please choose a day." };
  if (!rateLimit(`nakmatches:${await clientIp()}`, 60, 10 * 60 * 1000).ok) return { ok: false, error: "Too many requests in a short time. Please wait a few minutes." };
  const admin = !!(await getAdmin());
  const now = Date.now();
  const { from, to } = parsed.data;
  if (!admin && (from > now + 36 * HOUR_MS || to < now - 36 * HOUR_MS)) return { ok: false, error: "Only today's matches are shown." };
  try {
    return { ok: true, matches: (await espnMatches(from, to)).map(card), admin, now };
  } catch (err) {
    console.error("match list failed", err instanceof Error ? err.message : err);
    return { ok: false, error: "Today's matches could not be loaded. Please try again in a minute." };
  }
}

const Pick = z.object({ league: z.string().regex(/^\d{1,12}$/), event: z.string().regex(/^\d{1,12}$/), startMs: z.number().finite() });

/**
 * The prediction for one match: the Nakshatra Dasha pattern of the period running when play
 * begins, turned into a team by the toss (ESPN), and for league matches the market favourite
 * (lower odds, The Odds API), which is more likely to lose. Open from 10 minutes after the toss
 * until the match ends (the administrator: any time). Uses one of a visitor's free tries; members
 * and administrators have no limit. Only an administrator gets the dasha periods themselves.
 */
export async function readMatch(pick: { league: string; event: string; startMs: number }): Promise<MatchResponse> {
  const parsed = Pick.safeParse(pick);
  if (!parsed.success) return { ok: false, error: "Please choose a match." };
  const ip = await clientIp();
  if (!rateLimit(`nakdasha:${ip}`, 120, 10 * 60 * 1000).ok) return { ok: false, error: "Too many requests in a short time. Please wait a few minutes." };
  let m: Match | null;
  try {
    m = await espnMatch(parsed.data.league, parsed.data.event, parsed.data.startMs);
  } catch {
    m = null;
  }
  if (!m) return { ok: false, error: "This match could not be found. Please reload the list." };

  const isAdmin = !!(await getAdmin());
  const c = card(m);
  const now = Date.now();
  if (!isAdmin && now < c.opensAt) return { ok: false, closed: "early", opensAt: c.opensAt, error: "The prediction opens 10 minutes after the toss." };
  // Over when ESPN says so (a T20 often finishes inside its 4 hours) or its time is up.
  if (!isAdmin && (m.state === "post" || now >= c.endsAt)) return { ok: false, closed: "ended", error: "This match has ended, so there is no prediction." };
  const gate = isAdmin ? { ok: true, access: await getToolAccess("nak") } : await spendTry("nak");
  if (!gate.ok) return { ok: false, locked: true, error: "Your free tries are used up. Sign in as a member to continue.", access: gate.access };

  let windows: NakshatraWindow[];
  try {
    windows = [nakshatraWindow(m.startMs)];
    // A nakshatra lasts 23+ hours, so an 8-hour match crosses at most one edge.
    if (windows[0].end < c.endsAt) windows.push(nakshatraWindow(windows[0].end));
  } catch (err) {
    console.error("nakshatra window failed", err);
    return { ok: false, error: "The Moon's position could not be calculated." };
  }
  const first = windows[0];
  const start = m.startMs;
  const running = nakshatraDashaTree(first.lord, first.start, first.end, 1).find((p) => p.start <= start && start < p.end);
  const call = running ? matchPattern(first.lord, running.lord) : null;

  // The toss (ESPN, free) and, for league matches, the market favourite (finding the match is
  // free; its prices cost credits, so international matches skip them).
  const [toss, lookup] = await Promise.all([espnToss(m), lookupMarket(m.home, m.away, m.startMs, !m.international)]);
  const market: MatchReading["market"] =
    lookup.status === "found"
      ? { status: "found", sportTitle: lookup.sportTitle, names: lookup.names, prices: lookup.prices, books: lookup.books, checkedAt: lookup.checkedAt }
      : { status: lookup.status };
  const favourite: Side | null =
    market.status === "found" && market.prices && market.prices[0] !== market.prices[1] ? (market.prices[0] < market.prices[1] ? 1 : 2) : null;
  const batFirst: Side | null = toss.status === "found" && toss.battingFirst ? (toss.battingFirst === m.home ? 1 : 2) : null;
  const verdict = matchVerdict({ call, batFirst, favourite, international: m.international });

  const reading: MatchReading = {
    at: m.startMs,
    hours: m.hours,
    leagueName: m.leagueName,
    format: m.format,
    teams: [m.home, m.away],
    batFirst,
    toss: toss.status === "found" ? { status: "found", text: toss.toss ? `${toss.toss.winner}, elected to ${toss.toss.choice} first` : null } : { status: "error" },
    call,
    verdict,
    favourite,
    international: m.international,
    market,
  };

  let admin: AdminDetail | null = null;
  if (isAdmin) {
    const calls: Record<string, BatCall> = {};
    for (const w of windows)
      for (const p of nakshatraDashaTree(w.lord, w.start, w.end, 1)) {
        const cl = matchPattern(w.lord, p.lord);
        if (cl) calls[`${w.lord}-${p.lord}`] = cl;
      }
    admin = { windows, calls };
  }
  return { ok: true, reading, admin, access: gate.access };
}
