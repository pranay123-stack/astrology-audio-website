import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { battingFirst, espnFixtures, FORMAT_HOURS, parseToss, type EspnFixture, type Toss } from "./espn-parse";

/**
 * Today's cricket and each match's toss from ESPN's public cricket API (no key, no cost), cached
 * for a minute.
 *
 * ESPN_FIXTURES (tests only): a folder of recorded ESPN responses read instead of the network,
 * with every start time moved by (now − the recording time) so the recorded day is "today".
 */
const BASE = "https://site.api.espn.com/apis";
const TIMEOUT_MS = 8000;
const TTL_MS = 60_000;
const DAY_MS = 86_400_000;
const cache = new Map<string, { at: number; value: unknown }>();

async function getJson(url: string): Promise<unknown> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`ESPN ${new URL(url).pathname}: HTTP ${res.status}`);
  const value = await res.json();
  cache.set(url, { at: Date.now(), value });
  if (cache.size > 300) for (const [k, v] of cache) if (Date.now() - v.at > 10 * TTL_MS) cache.delete(k);
  return value;
}

const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");

/** A playable match: T20 or one-day, with its length and prediction window. */
export interface Match extends EspnFixture {
  format: "T20" | "ODI";
  hours: number;
}

async function recorded(): Promise<{ fixtures: EspnFixture[]; dir: string } | null> {
  const dir = process.env.ESPN_FIXTURES;
  if (!dir) return null;
  const json = JSON.parse(await readFile(path.join(dir, "header.json"), "utf8")) as { recordedAt: string };
  const shift = Date.now() - Date.parse(json.recordedAt);
  return { fixtures: espnFixtures(json).map((f) => ({ ...f, startMs: f.startMs + shift })), dir };
}

/** Every T20 and one-day match ESPN lists starting between `fromMs` and `toMs`, and earlier ones still being played. */
export async function espnMatches(fromMs: number, toMs: number): Promise<Match[]> {
  const rec = await recorded();
  let all: EspnFixture[];
  if (rec) all = rec.fixtures;
  else {
    const days: string[] = [];
    for (let t = fromMs - DAY_MS; t <= toMs + 1; t += DAY_MS) days.push(ymd(t));
    days.push(ymd(toMs));
    const lists = await Promise.all([...new Set(days)].map((d) => getJson(`${BASE}/personalized/v2/scoreboard/header?sport=cricket&dates=${d}`).catch(() => null)));
    if (lists.every((j) => j === null)) throw new Error("ESPN scoreboard unavailable");
    all = lists.flatMap((j) => (j ? espnFixtures(j) : []));
  }
  const byId = new Map<string, Match>();
  for (const f of all) {
    if (!f.format) continue;
    const hours = FORMAT_HOURS[f.format];
    // Matches starting that day, and earlier ones still being played (not yesterday's finished ones).
    const startsInDay = f.startMs >= fromMs && f.startMs < toMs;
    const stillOn = f.startMs < fromMs && f.state !== "post" && f.startMs + hours * 3_600_000 > Date.now();
    if (!startsInDay && !stillOn) continue;
    byId.set(`${f.league}:${f.event}`, { ...f, format: f.format, hours });
  }
  return [...byId.values()].sort((a, b) => a.startMs - b.startMs);
}

/** One match by its ESPN ids, looked up around a start time the page already showed. */
export async function espnMatch(league: string, event: string, nearMs: number): Promise<Match | null> {
  const list = await espnMatches(nearMs - 12 * 3_600_000, nearMs + 12 * 3_600_000);
  return list.find((m) => m.league === league && m.event === event) ?? null;
}

export type TossResult = { status: "found"; toss: Toss | null; battingFirst: string | null } | { status: "error" };

/** The toss of a match (null until it is made) and the team batting first, as ESPN names it. */
export async function espnToss(m: Match): Promise<TossResult> {
  try {
    const rec = await recorded();
    const summary = rec
      ? await readFile(path.join(rec.dir, `summary-${m.event}.json`), "utf8").then((s) => JSON.parse(s) as unknown, () => ({}))
      : await getJson(`${BASE}/site/v2/sports/cricket/${encodeURIComponent(m.league)}/summary?event=${encodeURIComponent(m.event)}`);
    const toss = parseToss(summary);
    return { status: "found", toss, battingFirst: toss ? battingFirst(toss, m.home, m.away) : null };
  } catch (err) {
    console.error("toss lookup failed", err instanceof Error ? err.message : err);
    return { status: "error" };
  }
}
