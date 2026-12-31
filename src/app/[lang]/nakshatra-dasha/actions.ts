"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { getAdmin } from "@/lib/auth/admin";
import { getToolAccess, spendTry, type ToolAccess } from "@/lib/auth/tool-access";
import { liveMarket, lockedFavourite, predictMatch, type AdminDetail, type Market, type MatchReading } from "@/lib/kp/match-predict";
import type { Side } from "@/lib/kp/match-verdict";
import { espnMatch, espnMatches, type Match } from "@/lib/odds/espn";
import { cardWindow, FORMAT_HOURS, matchCard, withToss, type MatchCard } from "@/lib/odds/espn-parse";
import { predictionsFor, settledBetween, type MatchRecords, type PredictionRecord } from "@/lib/odds/predictions";
import { accuracyByWay, type Accuracy, type AccuracyByWay } from "@/lib/kp/accuracy";
import { recordedTosses, recordedTossesBetween } from "@/lib/odds/toss-store";
import { rateLimit } from "@/lib/rate-limit";

const HOUR_MS = 3_600_000;

export type { Accuracy, AccuracyByWay, AdminDetail, Market, MatchCard, MatchReading, MatchRecords, PredictionRecord };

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
 * The prediction for one match, two ways: the default rule (the market favourite, by The Odds API,
 * is more likely to lose), open from 10 minutes after the toss, and the astrologer's Nakshatra
 * Dasha pattern of the period running when play begins, turned into a team by the toss, from 15
 * minutes after it. Until the match ends (the administrator: any time). Uses one of a visitor's free tries; members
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
  // One try per match: opening it again (e.g. for the pattern way 5 minutes later) is free.
  const gate = isAdmin ? { ok: true, access: await getToolAccess("nak") } : await spendTry("nak", m.event);
  if (!gate.ok) return { ok: false, locked: true, error: "Your free tries are used up. Sign in as a member to continue.", access: gate.access };

  const res = await predictMatch(m, c, tossRecord, { fromBrowser, browserTossNote: parsed.data.browser?.tossNote ?? null, admin: isAdmin });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, reading: res.reading, admin: isAdmin ? res.admin : null, access: gate.access };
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
  const { market, favourite: oddsFavourite } = await liveMarket(home, away, startMs);
  // Open once the recorded toss is 10 minutes old, or once the match has started.
  const toss = (await recordedTosses([event]))?.get(event);
  const open = now >= startMs || (toss !== undefined && now >= Math.min(toss.firstSeen, startMs) + 10 * 60_000);
  const locked = await lockedFavourite(event, [home, away], oddsFavourite, open);
  const isAdmin = !!(await getAdmin());
  return { ok: true, oddsFavourite, odds: market.status === "found" ? market.prices : null, lockedFavourite: locked.side, market: isAdmin ? market : null };
}

const Events = z.array(Id).max(200);

/**
 * The prediction records of these matches (free, no try): what was predicted when the prediction
 * opened and, once the match is over, whether it passed or failed. Never the dasha or the pattern.
 */
export async function matchResults(events: string[]): Promise<Record<string, MatchRecords>> {
  const parsed = Events.safeParse(events);
  if (!parsed.success) return {};
  if (!rateLimit(`nakresults:${await clientIp()}`, 120, 10 * 60 * 1000).ok) return {};
  return predictionsFor(parsed.data);
}

const Span = z.object({ from: z.number().finite(), to: z.number().finite() }).refine((r) => r.to > r.from && r.to - r.from <= 400 * 24 * HOUR_MS);

/** Prediction accuracy of each way (default rule, pattern) by league and overall, for matches that started in this span (free). */
export async function predictionAccuracy(span: { from: number; to: number }): Promise<AccuracyByWay | null> {
  const parsed = Span.safeParse(span);
  if (!parsed.success) return null;
  if (!rateLimit(`nakaccuracy:${await clientIp()}`, 60, 10 * 60 * 1000).ok) return null;
  return accuracyByWay(await settledBetween(parsed.data.from, parsed.data.to));
}
