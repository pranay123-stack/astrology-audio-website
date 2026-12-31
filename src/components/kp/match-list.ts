import { espnDates, espnFixtures, ESPN_HEADER_URL, matchCard, playableMatches, type MatchCard } from "@/lib/odds/espn-parse";
import type { TeamSummary } from "@/lib/types";

/** Browser-side helpers for listing a day's league T20 matches (shared by Nakshatra Dasha and the home page). */

/** "2026-12-30" for a moment in the visitor's own time zone. */
export function localDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The start and end of a local day ("2026-12-30"), in UTC milliseconds. */
export function dayRange(day: string): { from: number; to: number } {
  const [y, m, d] = day.split("-").map(Number);
  return { from: new Date(y, m - 1, d).getTime(), to: new Date(y, m - 1, d + 1).getTime() };
}

export const keyOf = (m: Pick<MatchCard, "league" | "event">) => `${m.league}:${m.event}`;

export async function getEspn(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * The day's matches read by the browser straight from ESPN, for when the server cannot reach it
 * (ESPN answers browsers from anywhere). The prediction itself is still worked out on the server.
 */
export async function browserList(range: { from: number; to: number }): Promise<MatchCard[]> {
  const lists = await Promise.all(espnDates(range.from, range.to).map((d) => getEspn(ESPN_HEADER_URL(d)).catch(() => null)));
  if (lists.every((j) => j === null)) throw new Error("ESPN unavailable");
  return playableMatches(lists.flatMap((j) => (j ? espnFixtures(j) : [])), range.from, range.to, Date.now())
    .filter((m) => !m.international && m.format === "T20")
    .map(matchCard);
}

export type Phase = "live" | "soon" | "ended";
/** Live: from the toss to the end; soon: before the toss; ended: over. */
export function phaseOf(m: MatchCard, now: number): Phase {
  if (m.state === "post" || now >= m.endsAt) return "ended";
  if (m.state === "in" || now >= m.startMs - 30 * 60_000) return "live";
  return "soon";
}


const HERO_ORDER: Record<Phase, number> = { live: 0, soon: 1, ended: 2 };

/** A team as the site knows it (logo, colour), or a monogram for one it does not. */
export function teamFor(name: string, known: TeamSummary[]): TeamSummary {
  const hit = known.find((t) => t.name.toLowerCase() === name.trim().toLowerCase());
  if (hit) return hit;
  const words = name.trim().split(/\s+/).filter(Boolean);
  const short = (words.length > 1 ? words.map((w) => w[0]).join("") : name.slice(0, 3)).slice(0, 3).toUpperCase();
  return { id: name, name, short_name: short, logo_path: null, primary_color: "#7c2d12" };
}

/** The match the hero shows today: the one being played, else the next to start (none when all are over). */
export function heroMatch(matches: MatchCard[], now: number): MatchCard | null {
  const open = matches.filter((m) => phaseOf(m, now) !== "ended");
  return open.sort((a, b) => HERO_ORDER[phaseOf(a, now)] - HERO_ORDER[phaseOf(b, now)] || a.startMs - b.startMs)[0] ?? null;
}

