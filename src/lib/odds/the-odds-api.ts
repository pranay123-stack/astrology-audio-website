import "server-only";
import { isInternational, marketPrices, pickEvent, type MarketPrices, type OddsBookmaker, type OddsEvent } from "./match";

/**
 * Cricket match-winner odds from The Odds API (the-odds-api.com). The key is server-only
 * (ODDS_API_KEY). Listing sports and matches costs no credits; one match's odds cost one credit
 * per region, so they are fetched only for league matches and cached for a short while.
 */
const BASE = "https://api.the-odds-api.com/v4";
/** Australian and UK books cover the leagues the astrologer follows (BBL, IPL, PSL, The Hundred …). */
const REGIONS = "au,uk";
const TIMEOUT_MS = 8000;
/** Match-winner prices are fetched at most this often per match (each fetch costs 2 credits). */
export const ODDS_TTL_MS = 5 * 60_000;

const cache = new Map<string, { at: number; value: unknown }>();

async function getJson<T>(path: string, params: Record<string, string>, ttlMs: number): Promise<T> {
  const key = `${path}?${new URLSearchParams(params)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const url = new URL(`${BASE}${path}`);
  for (const [k, v] of Object.entries({ ...params, apiKey: process.env.ODDS_API_KEY ?? "" })) url.searchParams.set(k, v);
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`The Odds API ${path}: HTTP ${res.status}`);
  const value = (await res.json()) as T;
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 500) for (const [k, v] of cache) if (Date.now() - v.at > 30 * 60_000) cache.delete(k);
  return value;
}

export function oddsConfigured(): boolean {
  return !!process.env.ODDS_API_KEY;
}

export type MarketLookup =
  | { status: "off" }
  | { status: "notFound" }
  | { status: "error" }
  | {
      status: "found";
      sportTitle: string;
      international: boolean;
      /** The feed's names for the visitor's Team 1 and Team 2. */
      names: [string, string];
      /** Median match-winner odds for Team 1 and Team 2; null when not fetched or not quoted. */
      prices: [number, number] | null;
      books: number;
      checkedAt: number;
    };

/**
 * Finds the match in the feed and, when `withPrices` and it is a league match, its current
 * match-winner odds.
 */
export async function lookupMarket(team1: string, team2: string, atUtcMs: number, withPrices: boolean): Promise<MarketLookup> {
  if (!oddsConfigured()) return { status: "off" };
  try {
    const sports = await getJson<{ key: string; group: string; active: boolean }[]>("/sports", {}, 30 * 60_000);
    const cricket = sports.filter((s) => s.group === "Cricket" && s.active).map((s) => s.key);
    const lists = await Promise.all(cricket.map((k) => getJson<OddsEvent[]>(`/sports/${k}/events`, {}, 5 * 60_000).catch(() => [])));
    const picked = pickEvent(lists.flat(), team1, team2, atUtcMs);
    if (!picked) return { status: "notFound" };
    const { event, team1IsHome } = picked;
    const international = isInternational(event.sport_key);
    const names: [string, string] = team1IsHome ? [event.home_team, event.away_team] : [event.away_team, event.home_team];
    let market: MarketPrices | null = null;
    if (withPrices && !international) {
      const data = await getJson<{ bookmakers?: OddsBookmaker[] }>(
        `/sports/${event.sport_key}/events/${event.id}/odds`,
        { regions: REGIONS, markets: "h2h", oddsFormat: "decimal" },
        ODDS_TTL_MS,
      );
      market = marketPrices(data.bookmakers ?? [], event.home_team, event.away_team);
    }
    const prices: [number, number] | null = market ? (team1IsHome ? [market.home, market.away] : [market.away, market.home]) : null;
    return { status: "found", sportTitle: event.sport_title, international, names, prices, books: market?.books ?? 0, checkedAt: Date.now() };
  } catch (err) {
    console.error("odds lookup failed", err instanceof Error ? err.message : err);
    return { status: "error" };
  }
}
