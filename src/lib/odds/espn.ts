import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  battingFirst,
  espnDates,
  espnFixtures,
  ESPN_HEADER_URL,
  ESPN_SUMMARY_URL,
  parseToss,
  playableMatches,
  type EspnFixture,
  type Match,
  type Toss,
} from "./espn-parse";

import { storedHeader } from "./toss-store";

export type { Match } from "./espn-parse";

/**
 * Today's cricket and each match's toss from ESPN's public cricket API (no key, no cost), cached
 * for a minute. When the server cannot reach ESPN (its network may refuse a hosting provider),
 * the page fetches the same JSON in the browser and sends it along; see readMatch.
 *
 * ESPN_FIXTURES (tests only): a folder of recorded ESPN responses read instead of the network,
 * with every start time moved by (now − the recording time) so the recorded day is "today".
 * ESPN_FAIL=1 (tests only): every ESPN call fails, as on a host ESPN refuses.
 */
const TIMEOUT_MS = 8000;
const TTL_MS = 60_000;
const cache = new Map<string, { at: number; value: unknown }>();

async function getJson(url: string): Promise<unknown> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; AstroCricket/1.0)" },
  });
  if (!res.ok) throw new Error(`ESPN ${new URL(url).pathname}: HTTP ${res.status}`);
  const value = await res.json();
  cache.set(url, { at: Date.now(), value });
  if (cache.size > 300) for (const [k, v] of cache) if (Date.now() - v.at > 10 * TTL_MS) cache.delete(k);
  return value;
}

async function recorded(): Promise<{ fixtures: EspnFixture[]; dir: string } | null> {
  const dir = process.env.ESPN_FIXTURES;
  if (!dir) return null;
  const json = JSON.parse(await readFile(path.join(dir, "header.json"), "utf8")) as { recordedAt: string };
  const shift = Date.now() - Date.parse(json.recordedAt);
  return { fixtures: espnFixtures(json).map((f) => ({ ...f, startMs: f.startMs + shift })), dir };
}

const failing = () => process.env.ESPN_FAIL === "1";

/** Every T20 and one-day match starting between `fromMs` and `toMs`, and earlier ones still being played. Throws when ESPN cannot be reached. */
export async function espnMatches(fromMs: number, toMs: number): Promise<Match[]> {
  if (failing()) throw new Error("ESPN_FAIL is set");
  const rec = await recorded();
  let all: EspnFixture[];
  if (rec) all = rec.fixtures;
  else {
    // ESPN itself, or else the copy the database's poll saved (the web host cannot reach ESPN).
    const lists = await Promise.all(
      espnDates(fromMs, toMs).map((d) =>
        getJson(ESPN_HEADER_URL(d)).catch(async (e: unknown) => {
          const saved = await storedHeader(d);
          // A copy older than 15 minutes would show stale states (live / ended).
          if (saved && Date.now() - saved.fetchedAt < 15 * 60_000) return saved.body;
          return e instanceof Error ? e : new Error(String(e));
        }),
      ),
    );
    const ok = lists.filter((j) => !(j instanceof Error));
    if (!ok.length) throw lists.find((j) => j instanceof Error) ?? new Error("ESPN scoreboard unavailable");
    all = ok.flatMap((j) => espnFixtures(j));
  }
  return playableMatches(all, fromMs, toMs, Date.now());
}

/** One match by its ESPN ids, looked up around a start time the page already showed. Throws when ESPN cannot be reached. */
export async function espnMatch(league: string, event: string, nearMs: number): Promise<Match | null> {
  const list = await espnMatches(nearMs - 12 * 3_600_000, nearMs + 12 * 3_600_000);
  return list.find((m) => m.league === league && m.event === event) ?? null;
}

export type TossResult = { status: "found"; toss: Toss | null; battingFirst: string | null } | { status: "error" };

/** The toss of a match (null until it is made) and the team batting first, as ESPN names it. */
export async function espnToss(m: Match): Promise<TossResult> {
  try {
    if (failing()) throw new Error("ESPN_FAIL is set");
    const rec = await recorded();
    const summary = rec
      ? await readFile(path.join(rec.dir, `summary-${m.event}.json`), "utf8").then((s) => JSON.parse(s) as unknown, () => ({}))
      : await getJson(ESPN_SUMMARY_URL(m.league, m.event));
    const toss = parseToss(summary);
    return { status: "found", toss, battingFirst: toss ? battingFirst(toss, m.home, m.away) : null };
  } catch (err) {
    console.error("toss lookup failed", err instanceof Error ? err.message : err);
    return { status: "error" };
  }
}
