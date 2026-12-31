/**
 * Pure readers for ESPN's public cricket JSON (no key): the matches around a date and the toss of
 * one match. Kept free of network code so they are unit tested on real snapshots.
 */
import { teamScore, type Fixture } from "./match";

/** The match lengths the Nakshatra Dasha reading covers: T20 (4 hours) and one-day (8 hours). */
export type MatchFormat = "T20" | "ODI";
export const FORMAT_HOURS: Record<MatchFormat, number> = { T20: 4, ODI: 8 };

export interface EspnFixture extends Fixture {
  league: string;
  leagueName: string;
  event: string;
  /** Null for Tests, first-class and other multi-day matches. */
  format: MatchFormat | null;
  international: boolean;
  /** "pre", "in" or "post". */
  state: string;
  /** The team ESPN marks as the winner once the match is over; null before, and for a tie or no result. */
  winner?: string | null;
}

interface EspnClass {
  internationalClassId?: string;
  generalClassCard?: string;
  eventType?: string;
}

interface HeaderJson {
  sports?: {
    leagues?: {
      id: string;
      name: string;
      events?: { id: string; date: string; status?: string; class?: EspnClass; competitors?: { displayName?: string; winner?: boolean }[] }[];
    }[];
  }[];
}

/** T20 or one-day from ESPN's match class ("Twenty20", "Women T20", "List A", "ODI" …). */
export function formatOf(cls: EspnClass | undefined): MatchFormat | null {
  const card = cls?.generalClassCard ?? "";
  const type = cls?.eventType ?? "";
  if (/t20|twenty20/i.test(card) || type === "T20") return "T20";
  if (/list a|\bodi\b|one-day|other od/i.test(card) || type === "ODI") return "ODI";
  return null;
}

/** Tours, world cups and other country-vs-country series (league names as ESPN gives them). */
export function isInternationalSeries(leagueName: string): boolean {
  return /\btour of\b|world cup|\bicc\b|asia cup|champions trophy|tri-series|\bt20i\b|\bodi\b/i.test(leagueName);
}

/** Every two-team match in a scoreboard header response. */
export function espnFixtures(json: unknown): EspnFixture[] {
  const out: EspnFixture[] = [];
  for (const l of (json as HeaderJson)?.sports?.[0]?.leagues ?? []) {
    for (const e of l.events ?? []) {
      const [a, b] = (e.competitors ?? []).map((c) => c.displayName ?? "");
      const startMs = Date.parse(e.date);
      if (!a || !b || !Number.isFinite(startMs)) continue;
      const intl = e.class?.internationalClassId;
      out.push({
        league: String(l.id),
        leagueName: l.name,
        event: String(e.id),
        home: a,
        away: b,
        startMs,
        format: formatOf(e.class),
        international: intl !== undefined && intl !== "" ? intl !== "0" : isInternationalSeries(l.name),
        state: e.status ?? "",
        winner: e.status === "post" ? ((e.competitors ?? []).find((c) => c.winner === true)?.displayName ?? null) : null,
      });
    }
  }
  return out;
}

export type Toss = { winner: string; choice: "bat" | "field" };

/** "Hobart Hurricanes , elected to field first" → the winner and the choice; null when not decided. */
export function parseToss(json: unknown): Toss | null {
  const notes = (json as { notes?: { type?: string; text?: string }[] })?.notes ?? [];
  const text = notes.find((n) => n.type === "toss")?.text ?? "";
  const m = /^\s*(.+?)\s*,\s*elected to (bat|field|bowl)\b/i.exec(text);
  if (!m) return null;
  return { winner: m[1], choice: m[2].toLowerCase() === "bat" ? "bat" : "field" };
}

/** The team batting first, as the feed names it: the toss winner if they chose to bat, else the other team. */
export function battingFirst(toss: Toss, home: string, away: string): string | null {
  const h = teamScore(toss.winner, home);
  const a = teamScore(toss.winner, away);
  if (h === a) return null;
  const winner = h > a ? home : away;
  const other = winner === home ? away : home;
  return toss.choice === "bat" ? winner : other;
}

/**
 * The toss is taken as 30 minutes before the start (T20 and ODI). The default-rule prediction opens
 * 10 minutes after it, the pattern prediction 15 minutes after it.
 */
export const TOSS_BEFORE_START_MS = 30 * 60 * 1000;
export const OPENS_AFTER_TOSS_MS = 10 * 60 * 1000;
export const PATTERN_AFTER_TOSS_MS = 15 * 60 * 1000;
const HOUR_MS = 3_600_000;

/** A playable match: T20 or one-day, with its length. */
export interface Match extends EspnFixture {
  format: MatchFormat;
  hours: number;
}

/**
 * The T20 and one-day matches starting between `fromMs` and `toMs`, and earlier ones still being
 * played (not finished ones from the day before), one per ESPN match, by start time.
 */
export function playableMatches(fixtures: EspnFixture[], fromMs: number, toMs: number, now: number): Match[] {
  const byId = new Map<string, Match>();
  for (const f of fixtures) {
    if (!f.format) continue;
    const hours = FORMAT_HOURS[f.format];
    const startsInDay = f.startMs >= fromMs && f.startMs < toMs;
    const stillOn = f.startMs < fromMs && f.state !== "post" && f.startMs + hours * HOUR_MS > now;
    if (!startsInDay && !stillOn) continue;
    byId.set(`${f.league}:${f.event}`, { ...f, format: f.format, hours });
  }
  return [...byId.values()].sort((a, b) => a.startMs - b.startMs);
}

/** A match box on the page. Times are UTC milliseconds; the page shows them in the visitor's time zone. */
export interface MatchCard {
  league: string;
  event: string;
  leagueName: string;
  home: string;
  away: string;
  startMs: number;
  hours: number;
  format: MatchFormat;
  international: boolean;
  /** ESPN's state: "pre", "in" or "post". */
  state: string;
  /** When "Show prediction" works: from 10 minutes after the toss until the match ends. */
  opensAt: number;
  endsAt: number;
  /**
   * The toss as the database recorded it: its time (UTC ms), or null while no toss has been seen.
   * Absent when there is no record to go by; then the toss is taken as 30 minutes before the start.
   */
  tossAt?: number | null;
}

export const matchCard = (m: Match): MatchCard => ({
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

/**
 * The card with the recorded toss: the prediction opens 10 minutes after the toss was first seen
 * (or after the start, if it was only noticed later). `firstSeen` null: no toss seen yet.
 */
export function withToss(c: MatchCard, firstSeen: number | null): MatchCard {
  if (firstSeen === null) return { ...c, tossAt: null };
  const tossAt = Math.min(firstSeen, c.startMs);
  return { ...c, tossAt, opensAt: tossAt + OPENS_AFTER_TOSS_MS };
}

/** Where a match stands for a visitor: not open yet, waiting for the toss, open, or over. */
export type CardWindow = "early" | "toss" | "open" | "ended";

export function cardWindow(c: MatchCard, now: number): CardWindow {
  if (c.state === "post" || now >= c.endsAt) return "ended";
  // A match ESPN shows as live is open straight away, toss recorded or not.
  if (c.state === "in") return "open";
  if (now < c.opensAt) return "early";
  return c.tossAt === null ? "toss" : "open";
}

/** When the pattern prediction opens: 15 minutes after the toss (5 minutes after the default rule). */
export const patternOpensAt = (c: MatchCard): number => c.opensAt + PATTERN_AFTER_TOSS_MS - OPENS_AFTER_TOSS_MS;

/** Whether the pattern prediction is open: the match is open and 15 minutes have passed since the toss (a live match: always). */
export function patternOpen(c: MatchCard, now: number): boolean {
  return cardWindow(c, now) === "open" && (c.state === "in" || now >= patternOpensAt(c));
}

/** The UTC dates (YYYYMMDD) ESPN's scoreboard needs to cover a local day, plus the day before. */
export function espnDates(fromMs: number, toMs: number): string[] {
  const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");
  const days: string[] = [];
  for (let t = fromMs - 86_400_000; t <= toMs + 1; t += 86_400_000) days.push(ymd(t));
  days.push(ymd(toMs));
  return [...new Set(days)];
}

export const ESPN_HEADER_URL = (date: string) => `https://site.api.espn.com/apis/personalized/v2/scoreboard/header?sport=cricket&dates=${date}`;
export const ESPN_SUMMARY_URL = (league: string, event: string) =>
  `https://site.api.espn.com/apis/site/v2/sports/cricket/${encodeURIComponent(league)}/summary?event=${encodeURIComponent(event)}`;
