"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { nakshatraWindow, type NakshatraWindow } from "@/lib/kp/engine";
import { nakshatraDashaTree } from "@/lib/kp/lords";
import { getAdmin } from "@/lib/auth/admin";
import { getToolAccess, spendTry, type ToolAccess } from "@/lib/auth/tool-access";
import { matchPattern, type BatCall } from "@/lib/kp/match-patterns";
import { astroPick, matchVerdict, type AstroPick, type Side, type Verdict } from "@/lib/kp/match-verdict";
import { espnMatch, espnMatches, espnToss, type Match } from "@/lib/odds/espn";
import { battingFirst, cardWindow, FORMAT_HOURS, matchCard, parseToss, withToss, type MatchCard } from "@/lib/odds/espn-parse";
import { favouriteLock, recordedTosses, recordedTossesBetween } from "@/lib/odds/toss-store";
import { lookupMarket } from "@/lib/odds/the-odds-api";
import { rateLimit } from "@/lib/rate-limit";

const HOUR_MS = 3_600_000;

export type { MatchCard };

/**
 * What every visitor sees: the two teams, which one the odds make favourite, and the astrologer's
 * team (65%; the other 35%). Never the dasha, the pattern, the toss or the odds prices.
 */
export interface MatchReading {
  at: number;
  hours: number;
  leagueName: string;
  format: "T20" | "ODI";
  /** ESPN's names: home, away. */
  teams: [string, string];
  /** Side 1 or 2 (of `teams`) with the lower live match-winner odds now; null without odds. */
  oddsFavourite: Side | null;
  /** The live median match-winner odds of `teams` (decimal); null without odds. */
  odds: [number, number] | null;
  pick: AstroPick;
}

export type Market =
  | { status: "off" | "notFound" | "error" }
  | { status: "found"; sportTitle: string; names: [string, string]; prices: [number, number] | null; books: number; checkedAt: number };

/** For the administrator only: the Nakshatra Dasha of the match, its pattern and the toss. */
export interface AdminDetail {
  windows: NakshatraWindow[];
  /** "Ke-Me" → its call, for the main periods that run in these nakshatras. */
  calls: Record<string, BatCall>;
  /** The pattern of the period running when play begins. */
  call: BatCall | null;
  batFirst: Side | null;
  toss: { status: "error" } | { status: "found"; text: string | null };
  verdict: Verdict;
  /** The live match-winner odds. */
  market: Market;
  /** The favourite locked when the prediction opened (it decides the 65% team without a pattern). */
  lock: { team: string; at: number } | null;
}

export type ListResponse =
  | { ok: true; matches: MatchCard[]; admin: boolean; now: number }
  /** `browser`: the server could not reach ESPN; the page loads the list itself. `detail`: the cause, for the administrator. */
  | {
      ok: false;
      error: string;
      browser?: true;
      admin?: boolean;
      detail?: string;
      /** With `browser`: the recorded toss times (UTC ms) by ESPN event id, or null without records. */
      tosses?: Record<string, number> | null;
    };

export type MatchResponse =
  | { ok: true; reading: MatchReading; admin: AdminDetail | null; access: ToolAccess }
  /** `closed`: outside the prediction window ("early": it opens at `opensAt`; "ended": the match is over). */
  | { ok: false; error: string; locked?: true; closed?: "early" | "toss" | "ended"; opensAt?: number; access?: ToolAccess };

async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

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
    // League T20 matches only (one-day and international matches are not predicted).
    const cards = (await espnMatches(from, to)).filter((m) => !m.international && m.format === "T20").map(matchCard);
    const tosses = await recordedTosses(cards.map((c) => c.event));
    const matches = tosses ? cards.map((c) => withToss(c, tosses.get(c.event)?.firstSeen ?? null)) : cards;
    return { ok: true, matches, admin, now };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("match list failed", detail);
    // The browser loads the list from ESPN itself; it gets the recorded toss times of the last day.
    const tosses = await recordedTossTimes(from, to);
    return { ok: false, browser: true, admin, tosses, error: "Today's matches could not be loaded. Please try again in a minute.", ...(admin ? { detail } : {}) };
  }
}

async function recordedTossTimes(from: number, to: number): Promise<Record<string, number> | null> {
  const recent = await recordedTossesBetween(from - 36 * HOUR_MS, to);
  return recent ? Object.fromEntries([...recent].map(([event, t]) => [event, t.firstSeen])) : null;
}

const Id = z.string().regex(/^\d{1,12}$/);
/** The match as the browser read it from ESPN, used only when the server cannot reach ESPN. */
const BrowserMatch = z.object({
  league: Id,
  event: Id,
  leagueName: z.string().max(160),
  home: z.string().min(1).max(100),
  away: z.string().min(1).max(100),
  startMs: z.number().finite(),
  format: z.enum(["T20", "ODI"]),
  international: z.boolean(),
  state: z.string().max(12),
  /** ESPN's toss note, e.g. "Hobart Hurricanes , elected to field first"; null before the toss. */
  tossNote: z.string().max(200).nullable(),
});
const Pick = z.object({ league: Id, event: Id, startMs: z.number().finite(), browser: BrowserMatch.optional() });
export type BrowserMatchInput = z.input<typeof BrowserMatch>;

/**
 * The prediction for one match: the Nakshatra Dasha pattern of the period running when play
 * begins, turned into a team by the toss (ESPN), and for league matches the market favourite
 * (lower odds, The Odds API), which is more likely to lose. Open from 10 minutes after the toss
 * until the match ends (the administrator: any time). Uses one of a visitor's free tries; members
 * and administrators have no limit. Only an administrator gets the dasha periods themselves.
 */
export async function readMatch(pick: z.input<typeof Pick>): Promise<MatchResponse> {
  const parsed = Pick.safeParse(pick);
  if (!parsed.success) return { ok: false, error: "Please choose a match." };
  const ip = await clientIp();
  if (!rateLimit(`nakdasha:${ip}`, 120, 10 * 60 * 1000).ok) return { ok: false, error: "Too many requests in a short time. Please wait a few minutes." };
  let m: Match | null;
  let fromBrowser = false;
  try {
    m = await espnMatch(parsed.data.league, parsed.data.event, parsed.data.startMs);
  } catch {
    // The server cannot reach ESPN: use the match the browser read, if it is the one asked for
    // and its start time is plausible (today, give or take a day).
    const b = parsed.data.browser;
    m =
      b && b.league === parsed.data.league && b.event === parsed.data.event && Math.abs(b.startMs - Date.now()) < 36 * HOUR_MS
        ? { ...b, hours: FORMAT_HOURS[b.format] }
        : null;
    fromBrowser = !!m;
  }
  if (!m) return { ok: false, error: "This match could not be found. Please reload the list." };
  if (m.international || m.format !== "T20") return { ok: false, error: "Predictions are given for league T20 matches only." };

  const isAdmin = !!(await getAdmin());
  // The toss as the database recorded it from ESPN (with the time it was first seen).
  const recorded = await recordedTosses([m.event]);
  const tossRecord = recorded?.get(m.event) ?? null;
  const c = recorded ? withToss(matchCard(m), tossRecord?.firstSeen ?? null) : matchCard(m);
  const now = Date.now();
  const win = cardWindow(c, now);
  // Before a recorded toss its time is not known yet: no time is given.
  if (!isAdmin && win === "early") return { ok: false, closed: "early", ...(c.tossAt === null ? {} : { opensAt: c.opensAt }), error: "The prediction opens 10 minutes after the toss." };
  if (!isAdmin && win === "toss") return { ok: false, closed: "toss", error: "The toss has not been announced yet. Please check again in a few minutes." };
  // Over when ESPN says so (a T20 often finishes inside its 4 hours) or its time is up.
  if (!isAdmin && win === "ended") return { ok: false, closed: "ended", error: "This match has ended, so there is no prediction." };
  const gate = isAdmin ? { ok: true, access: await getToolAccess("nak") } : await spendTry("nak");
  if (!gate.ok) return { ok: false, locked: true, error: "Your free tries are used up. Sign in as a member to continue.", access: gate.access };

  // The market favourite from the live match-winner odds (finding the match is free; its prices
  // cost credits and are cached for two minutes).
  const lookup = await lookupMarket(m.home, m.away, m.startMs, true);
  const market: Market =
    lookup.status === "found"
      ? { status: "found", sportTitle: lookup.sportTitle, names: lookup.names, prices: lookup.prices, books: lookup.books, checkedAt: lookup.checkedAt }
      : { status: lookup.status };
  const favourite: Side | null =
    market.status === "found" && market.prices && market.prices[0] !== market.prices[1] ? (market.prices[0] < market.prices[1] ? 1 : 2) : null;

  // The Nakshatra Dasha of the match, its pattern and the toss: they name the astrologer's team.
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
  const match = m;
  const browserToss = () => {
    const t = parseToss({ notes: parsed.data.browser?.tossNote ? [{ type: "toss", text: parsed.data.browser.tossNote }] : [] });
    return { status: "found" as const, toss: t, battingFirst: t ? battingFirst(t, match.home, match.away) : null };
  };
  const recordedToss = () => {
    const t = parseToss({ notes: [{ type: "toss", text: tossRecord?.text ?? "" }] });
    return { status: "found" as const, toss: t, battingFirst: t ? battingFirst(t, match.home, match.away) : null };
  };
  const toss = tossRecord
    ? recordedToss()
    : fromBrowser
      ? browserToss()
      : await espnToss(m).then((r) => (r.status === "error" && parsed.data.browser ? browserToss() : r));
  const batFirst: Side | null = toss.status === "found" && toss.battingFirst ? (toss.battingFirst === m.home ? 1 : 2) : null;
  const calls: Record<string, BatCall> = {};
  for (const w of windows)
    for (const p of nakshatraDashaTree(w.lord, w.start, w.end, 1)) {
      const cl = matchPattern(w.lord, p.lord);
      if (cl) calls[`${w.lord}-${p.lord}`] = cl;
    }
  // Without a pattern, the 65% team is the one that was not the favourite when the prediction
  // opened: that favourite is locked once and kept for the whole match.
  const locked = await lockedFavourite(m.event, [m.home, m.away], favourite, cardWindow(c, Date.now()) === "open");
  const reading: MatchReading = {
    at: m.startMs,
    hours: m.hours,
    leagueName: m.leagueName,
    format: m.format,
    teams: [m.home, m.away],
    oddsFavourite: favourite,
    odds: market.status === "found" ? market.prices : null,
    pick: astroPick({ call, batFirst, favourite: locked.side }),
  };
  if (!isAdmin) return { ok: true, reading, admin: null, access: gate.access };
  const admin: AdminDetail = {
    windows,
    calls,
    call,
    batFirst,
    toss: toss.status === "found" ? { status: "found", text: toss.toss ? `${toss.toss.winner}, elected to ${toss.toss.choice} first` : null } : { status: "error" },
    verdict: matchVerdict({ call, batFirst, favourite: locked.side, international: false }),
    market,
    lock: locked.lock,
  };
  return { ok: true, reading, admin, access: gate.access };
}

/**
 * The favourite that decides the 65% team: the one locked when the prediction opened. `open`: the
 * prediction is open now, so a match without a lock gets the current favourite locked. Without a
 * store (local data mode) the live favourite is used as it is.
 */
async function lockedFavourite(
  event: string,
  teams: [string, string],
  live: Side | null,
  open: boolean,
): Promise<{ side: Side | null; lock: { team: string; at: number } | null }> {
  const lock = await favouriteLock(event, open && live !== null ? teams[live - 1] : null);
  if (lock === undefined) return { side: live, lock: null };
  if (!lock) return { side: null, lock: null };
  const side: Side | null = lock.team === teams[0] ? 1 : lock.team === teams[1] ? 2 : null;
  return { side, lock };
}

const OddsPick = z.object({ event: Id, home: z.string().min(1).max(120), away: z.string().min(1).max(120), startMs: z.number().int() });

/** `lockedFavourite`: the favourite locked when the prediction opened (null: none yet). */
export type OddsResponse =
  | { ok: true; oddsFavourite: Side | null; odds: [number, number] | null; lockedFavourite: Side | null; market: Market | null }
  | { ok: false };

/**
 * The live odds favourite again, for a prediction already open on the page. Spends no free try:
 * it only says which team the odds make favourite (the administrator also gets the prices).
 * Prices are cached per match, so many visitors cost one fetch every few minutes.
 */
export async function refreshOdds(input: z.input<typeof OddsPick>): Promise<OddsResponse> {
  const parsed = OddsPick.safeParse(input);
  if (!parsed.success) return { ok: false };
  const { event, home, away, startMs } = parsed.data;
  const now = Date.now();
  // Only around a match that has started or is about to (an 8-hour one-day match plus delays).
  if (startMs > now + HOUR_MS || startMs < now - 12 * HOUR_MS) return { ok: false };
  if (!rateLimit(`nakodds:${await clientIp()}`, 60, 60 * 60 * 1000).ok) return { ok: false };
  const lookup = await lookupMarket(home, away, startMs, true);
  const market: Market =
    lookup.status === "found"
      ? { status: "found", sportTitle: lookup.sportTitle, names: lookup.names, prices: lookup.prices, books: lookup.books, checkedAt: lookup.checkedAt }
      : { status: lookup.status };
  const oddsFavourite: Side | null =
    market.status === "found" && market.prices && market.prices[0] !== market.prices[1] ? (market.prices[0] < market.prices[1] ? 1 : 2) : null;
  // Open once the recorded toss is 10 minutes old, or once the match has started.
  const toss = (await recordedTosses([event]))?.get(event);
  const open = now >= startMs || (toss !== undefined && now >= Math.min(toss.firstSeen, startMs) + 10 * 60_000);
  const locked = await lockedFavourite(event, [home, away], oddsFavourite, open);
  const isAdmin = !!(await getAdmin());
  return { ok: true, oddsFavourite, odds: market.status === "found" ? market.prices : null, lockedFavourite: locked.side, market: isAdmin ? market : null };
}
