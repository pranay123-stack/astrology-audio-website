import "server-only";
import { nakshatraWindow, type NakshatraWindow } from "./engine";
import { nakshatraDashaTree } from "./lords";
import { matchPattern, type BatCall } from "./match-patterns";
import { matchVerdict, patternPick, rulePick, type PatternPick, type RulePick, type Side, type Verdict } from "./match-verdict";
import { espnToss, type Match } from "../odds/espn";
import { battingFirst, cardWindow, parseToss, patternOpen, patternOpensAt, type MatchCard } from "../odds/espn-parse";
import { favouriteLock, type TossRecord } from "../odds/toss-store";
import { lookupMarket } from "../odds/the-odds-api";
import { recordPrediction } from "../odds/predictions";

/**
 * What every visitor sees: the two teams, which one the odds make favourite, and each prediction
 * way's team (65%; the other 35%): the default odds rule and, 15 minutes after the toss, the
 * pattern. Never the dasha, the pattern itself or the toss.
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
  /** The default rule (10 minutes after the toss): the team that was not the locked favourite. */
  rule: RulePick;
  /** The pattern way (15 minutes after the toss). */
  pattern: PatternPick;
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
  /** The favourite locked when the prediction opened (it decides the default rule's team). */
  lock: { team: string; at: number } | null;
}

export async function liveMarket(home: string, away: string, startMs: number): Promise<{ market: Market; favourite: Side | null }> {
  const lookup = await lookupMarket(home, away, startMs, true);
  const market: Market =
    lookup.status === "found"
      ? { status: "found", sportTitle: lookup.sportTitle, names: lookup.names, prices: lookup.prices, books: lookup.books, checkedAt: lookup.checkedAt }
      : { status: lookup.status };
  const favourite: Side | null =
    market.status === "found" && market.prices && market.prices[0] !== market.prices[1] ? (market.prices[0] < market.prices[1] ? 1 : 2) : null;
  return { market, favourite };
}

/**
 * The favourite that decides the 65% team: the one locked when the prediction opened. `open`: the
 * prediction is open now, so a match without a lock gets the current favourite locked. Without a
 * store (local data mode) the live favourite is used as it is.
 */
export async function lockedFavourite(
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

/** The astrologer's pattern for the Nakshatra Dasha period running when play begins (null: none given). */
function callAt(first: NakshatraWindow, start: number): BatCall | null {
  const running = nakshatraDashaTree(first.lord, first.start, first.end, 1).find((p) => p.start <= start && start < p.end);
  return running ? matchPattern(first.lord, running.lord) : null;
}

/** Whether the pattern way can name a team for a match starting then (a pattern other than "no call"). */
export function hasPattern(startMs: number): boolean {
  try {
    const call = callAt(nakshatraWindow(startMs), startMs);
    return call !== null && call !== "none";
  } catch {
    return false;
  }
}

export type Predicted = { ok: true; reading: MatchReading; admin: AdminDetail } | { ok: false; error: string };

/**
 * The prediction for one match, worked out the same way for the page and for the recorder: the
 * live odds, the favourite locked when the prediction opened, the Nakshatra Dasha pattern of the
 * period running when play begins and the toss. Each way is recorded the first time it names a team
 * while open, so it can be checked against the result once the match is over.
 * `browserTossNote`: the toss as the page read it, when neither the record nor ESPN has it.
 * `admin`: the administrator sees the pattern way before it opens (nothing extra is recorded).
 */
export async function predictMatch(
  m: Match,
  c: MatchCard,
  tossRecord: TossRecord | null,
  opts: { fromBrowser: boolean; browserTossNote: string | null; admin?: boolean },
): Promise<Predicted> {
  const { market, favourite } = await liveMarket(m.home, m.away, m.startMs);

  let windows: NakshatraWindow[];
  try {
    windows = [nakshatraWindow(m.startMs)];
    // A nakshatra lasts 23+ hours, so an 8-hour match crosses at most one edge.
    if (windows[0].end < c.endsAt) windows.push(nakshatraWindow(windows[0].end));
  } catch (err) {
    console.error("nakshatra window failed", err);
    return { ok: false, error: "The Moon's position could not be calculated." };
  }
  const call = callAt(windows[0], m.startMs);
  const fromNote = (note: string | null) => {
    const t = parseToss({ notes: note ? [{ type: "toss", text: note }] : [] });
    return { status: "found" as const, toss: t, battingFirst: t ? battingFirst(t, m.home, m.away) : null };
  };
  const toss = tossRecord
    ? fromNote(tossRecord.text)
    : opts.fromBrowser
      ? fromNote(opts.browserTossNote)
      : await espnToss(m).then((r) => (r.status === "error" && opts.browserTossNote !== null ? fromNote(opts.browserTossNote) : r));
  const batFirst: Side | null = toss.status === "found" && toss.battingFirst ? (toss.battingFirst === m.home ? 1 : 2) : null;
  const calls: Record<string, BatCall> = {};
  for (const w of windows)
    for (const p of nakshatraDashaTree(w.lord, w.start, w.end, 1)) {
      const cl = matchPattern(w.lord, p.lord);
      if (cl) calls[`${w.lord}-${p.lord}`] = cl;
    }
  // The default rule: the team that was not the favourite when the prediction opened; that
  // favourite is locked once and kept for the whole match.
  const now = Date.now();
  const open = cardWindow(c, now) === "open";
  const locked = await lockedFavourite(m.event, [m.home, m.away], favourite, open);
  const rule = rulePick(locked.side);
  // The pattern way opens 15 minutes after the toss; before that a visitor only learns when.
  const pOpen = patternOpen(c, now);
  const pattern: PatternPick = pOpen || opts.admin ? patternPick({ call, batFirst }) : { status: "later", opensAt: c.tossAt === null ? null : patternOpensAt(c) };
  const odds = market.status === "found" ? market.prices : null;
  const record = (team: Side, source: "odds" | "pattern") =>
    recordPrediction({
      event: m.event,
      league: m.league,
      leagueName: m.leagueName,
      startMs: m.startMs,
      home: m.home,
      away: m.away,
      pickTeam: team === 1 ? m.home : m.away,
      source,
      favourite: locked.lock?.team ?? (locked.side ? (locked.side === 1 ? m.home : m.away) : null),
      odds,
    });
  if (open && rule.status === "pick") await record(rule.team, "odds");
  if (pOpen && pattern.status === "pick") await record(pattern.team, "pattern");
  const reading: MatchReading = {
    at: m.startMs,
    hours: m.hours,
    leagueName: m.leagueName,
    format: m.format,
    teams: [m.home, m.away],
    oddsFavourite: favourite,
    odds,
    rule,
    pattern,
  };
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
  return { ok: true, reading, admin };
}
