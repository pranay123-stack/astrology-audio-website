import "server-only";
import { connection } from "next/server";
import { espnMatches } from "./odds/espn";
import { predictionsBetween } from "./odds/predictions";
import { getEpisodes, getTeams } from "./queries";
import { hubMatches, type EspnHubMatch, type HubMatch, type LeagueSlug } from "./match-hub";

const DAY_MS = 86_400_000;

/** ESPN's matches from yesterday to two days ahead; none when ESPN cannot be reached. */
async function nearEspn(now: number): Promise<EspnHubMatch[]> {
  try {
    return await espnMatches(now - DAY_MS, now + 2 * DAY_MS);
  } catch {
    return [];
  }
}

/**
 * A league's matches for its page and its match pages: the posts (cached), the prediction records
 * and ESPN's matches around today (read on each visit, as records settle and matches start).
 */
export async function leagueMatches(league: LeagueSlug): Promise<HubMatch[]> {
  await connection();
  const now = Date.now();
  const [{ items: posts }, teams, records, espn] = await Promise.all([
    getEpisodes({ competitionSlug: league, withMatch: true, sort: "match_date_desc", limit: 1000 }),
    getTeams(),
    predictionsBetween(Date.UTC(2026, 0, 1), now + 3 * DAY_MS),
    nearEspn(now),
  ]);
  return hubMatches({ league, posts, records, espn, teams, now });
}

/** Every league's matches (the Matches page's counts and newest match of each). */
export async function allLeagueMatches(leagues: readonly LeagueSlug[]): Promise<Record<string, HubMatch[]>> {
  await connection();
  const now = Date.now();
  const [teams, records, espn] = await Promise.all([getTeams(), predictionsBetween(Date.UTC(2026, 0, 1), now + 3 * DAY_MS), nearEspn(now)]);
  const out: Record<string, HubMatch[]> = {};
  await Promise.all(
    leagues.map(async (league) => {
      const { items: posts } = await getEpisodes({ competitionSlug: league, withMatch: true, sort: "match_date_desc", limit: 1000 });
      out[league] = hubMatches({ league, posts, records, espn, teams, now });
    }),
  );
  return out;
}
