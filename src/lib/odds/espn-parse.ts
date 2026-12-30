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
      events?: { id: string; date: string; status?: string; class?: EspnClass; competitors?: { displayName?: string }[] }[];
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
