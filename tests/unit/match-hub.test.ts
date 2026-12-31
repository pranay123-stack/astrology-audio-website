import { describe, expect, it } from "vitest";
import header30 from "../fixtures/espn/header-2026-12-30.json";
import { espnFixtures, playableMatches } from "@/lib/odds/espn-parse";
import type { PredictionRecord } from "@/lib/odds/predictions";
import {
  hubMatches,
  kundliHref,
  leagueByName,
  leagueOfEspn,
  LEAGUE_SLUGS,
  matchContents,
  matchSlug,
  MATCH_GROUPS,
  postMatchHref,
  settledRecords,
  siteDate,
  slugDate,
} from "@/lib/match-hub";
import type { EpisodeListing, TeamSummary } from "@/lib/types";

/** Real posts from the live site (31 Dec 2026), with the fields the match pages read. */
const team = (name: string, short_name: string): TeamSummary => ({ id: short_name, name, short_name, logo_path: null, primary_color: "#4c1d95" });
const IND = team("India", "IND");
const NZ = team("New Zealand", "NZ");
const HEA = team("Brisbane Heat", "HEA");
const SIX = team("Sydney Sixers", "SIX");

function post(slug: string, category: string, comp: string, a: TeamSummary, b: TeamSummary, matchDate: string, venue: string, media: { audio?: boolean; article?: boolean }): EpisodeListing {
  return {
    id: slug,
    slug,
    title: slug,
    category: { id: category, name: category, name_hi: "", slug: category, section: "cricket" },
    audio_storage_path: media.audio ? `audio/${slug}.mp3` : null,
    audio_link: "",
    video_storage_path: null,
    video_link: "",
    has_article: !!media.article,
    has_article_alt: false,
    published_at: "2026-11-01T00:00:00Z",
    created_at: "2026-11-01T00:00:00Z",
    match: {
      id: slug,
      episode_id: slug,
      competition_id: comp,
      team_a_id: a.id,
      team_b_id: b.id,
      match_date: matchDate,
      venue,
      match_status: "completed",
      competition: { id: comp, name: comp, short_name: comp.toUpperCase(), slug: comp },
      team_a: a,
      team_b: b,
    },
  } as unknown as EpisodeListing;
}

const hamilton = [
  post("india-vs-new-zealand-5th-t20i-hamilton", "latest-matches", "t20i", IND, NZ, "2026-11-01T07:00:00Z", "Seddon Park, Hamilton", { audio: true }),
  post("india-vs-new-zealand-5th-t20i-hamilton-part-2", "latest-matches", "t20i", IND, NZ, "2026-11-01T07:00:00Z", "Seddon Park, Hamilton", { audio: true }),
  // The same match entered the other way round (New Zealand first).
  post("new-zealand-vs-india-5th-t20i-hamilton-kp-chart", "cricket-astrology", "t20i", NZ, IND, "2026-11-01T07:00:00Z", "Seddon Park, Hamilton", { article: true }),
];
const gabba = post("brisbane-heat-vs-sydney-sixers-bbl-2020-21-24th-match", "prediction-records", "bbl", HEA, SIX, "2021-01-02T09:15:00Z", "The Gabba, Brisbane", { audio: true });

/** The live prediction records (match_prediction, 31 Dec 2026). */
const rec = (event: string, startIso: string, home: string, away: string, source: "odds" | "pattern", pickTeam: string, result: "pass" | null, winner: string | null): PredictionRecord => ({
  event,
  leagueName: "Big Bash League",
  startMs: Date.parse(startIso),
  home,
  away,
  pickTeam,
  source,
  favourite: null,
  odds: null,
  predictedAt: Date.parse(startIso),
  winner,
  result,
});
const records = [
  rec("1545514", "2026-12-30T08:15:00Z", "Perth Scorchers", "Sydney Thunder", "odds", "Sydney Thunder", "pass", "Sydney Thunder"),
  rec("1545515", "2026-12-31T08:15:00Z", "Adelaide Strikers", "Melbourne Stars", "odds", "Adelaide Strikers", "pass", "Adelaide Strikers"),
  rec("1545515", "2026-12-31T08:15:00Z", "Adelaide Strikers", "Melbourne Stars", "pattern", "Adelaide Strikers", "pass", "Adelaide Strikers"),
];

const NOW = Date.parse("2026-12-31T12:00:00Z");

describe("the Matches menu", () => {
  it("is T20 League (IPL, BBL, WPL, WBBL), T20 International (men, women) and ODI (men, women)", () => {
    expect(MATCH_GROUPS.map((g) => [g.id, [...g.leagues]])).toEqual([
      ["t20-league", ["ipl", "bbl", "wpl", "wbbl"]],
      ["t20-international", ["t20i", "wt20i"]],
      ["odi", ["odi", "wodi"]],
    ]);
    expect(LEAGUE_SLUGS).toHaveLength(8);
  });
});

describe("one match from several sources", () => {
  it("names a match by its teams (alphabetical) and its India date", () => {
    expect(matchSlug("New Zealand", "India", Date.parse("2026-11-01T07:00:00Z"))).toBe("india-vs-new-zealand-2026-11-01");
    expect(matchSlug("India", "New Zealand", Date.parse("2026-11-01T07:00:00Z"))).toBe("india-vs-new-zealand-2026-11-01");
    // A women's team named with or without "Women" is the same team.
    expect(matchSlug("South Africa Women", "India Women", Date.parse("2026-12-30T16:00:00Z"))).toBe("india-vs-south-africa-2026-12-30");
    // 20:00 UTC is already the next day in India.
    expect(siteDate(Date.parse("2026-12-30T20:00:00Z"))).toBe("2026-12-31");
    expect(slugDate("india-vs-new-zealand-2026-11-01")).toBe("2026-11-01");
  });

  it("puts the three posts on the Hamilton T20I on one match page, whichever team was entered first", () => {
    const matches = hubMatches({ league: "t20i", posts: [...hamilton, gabba], records, espn: [], teams: [IND, NZ], now: NOW });
    expect(matches).toHaveLength(1);
    const [m] = matches;
    expect(m.slug).toBe("india-vs-new-zealand-2026-11-01");
    expect(m.posts.map((p) => p.slug).sort()).toEqual(hamilton.map((p) => p.slug).sort());
    expect(m.venue).toBe("Seddon Park, Hamilton");
    expect(matchContents(m)).toEqual({ audio: 2, video: 0, read: 1, kundli: 0, prediction: 0 });
    expect(postMatchHref(hamilton[2])).toBe("/matches/t20i/india-vs-new-zealand-2026-11-01");
  });

  it("adds the prediction records to the league's matches, and shows a pick only once settled", () => {
    const matches = hubMatches({ league: "bbl", posts: [gabba], records, espn: [], teams: [HEA, SIX], now: NOW });
    expect(matches.map((m) => m.slug)).toEqual([
      "adelaide-strikers-vs-melbourne-stars-2026-12-31",
      "perth-scorchers-vs-sydney-thunder-2026-12-30",
      "brisbane-heat-vs-sydney-sixers-2021-01-02",
    ]);
    const adelaide = matches[0];
    expect(Object.keys(adelaide.records).sort()).toEqual(["odds", "pattern"]);
    expect(adelaide.status).toBe("completed");
    expect(matchContents(adelaide).prediction).toBe(2);
    expect(matchContents(matches[2])).toMatchObject({ prediction: 1, audio: 1 });

    const open = { ...records[1], result: null, winner: null };
    expect(settledRecords({ odds: open })).toEqual([]);
    expect(settledRecords({ odds: records[1], pattern: records[2] }).map((r) => r.source)).toEqual(["odds", "pattern"]);
  });

  it("lists today's ESPN matches of the league, merged with the record of the same match", () => {
    // The real ESPN header of 30 Dec 2026: Perth Scorchers v Sydney Thunder (BBL) and India Women in South Africa.
    const espn = playableMatches(espnFixtures(header30), Date.parse("2026-12-29T18:30:00Z"), Date.parse("2026-12-31T18:30:00Z"), Date.parse("2026-12-30T05:00:00Z"));
    const bbl = hubMatches({ league: "bbl", posts: [], records: records.slice(0, 1), espn, teams: [], now: Date.parse("2026-12-30T05:00:00Z") });
    const perth = bbl.find((m) => m.slug === "perth-scorchers-vs-sydney-thunder-2026-12-30")!;
    expect(perth.espn?.event).toBe("1545514");
    expect(perth.records.odds?.pickTeam).toBe("Sydney Thunder");

    const women = hubMatches({ league: "wt20i", posts: [], records: [], espn, teams: [], now: Date.parse("2026-12-30T05:00:00Z") });
    expect(women.map((m) => m.slug)).toContain("india-vs-south-africa-2026-12-30");
    expect(women.find((m) => m.slug === "india-vs-south-africa-2026-12-30")!.status).toBe("scheduled");
    // Domestic leagues outside the menu (New Zealand's T20, Bangladesh's D3) are on no page.
    for (const m of espn.filter((m) => /New Zealand Domestic|BCB D3/.test(m.leagueName))) expect(leagueOfEspn(m)).toBeNull();
  });

  it("knows the four leagues by ESPN's names", () => {
    expect(leagueByName("Big Bash League")).toBe("bbl");
    expect(leagueByName("Women's Big Bash League")).toBe("wbbl");
    expect(leagueByName("Indian Premier League")).toBe("ipl");
    expect(leagueByName("Women's Premier League")).toBe("wpl");
    expect(leagueByName("Indian Street Premier League")).toBeNull();
  });

  it("opens the KP chart with the match and its start time filled in", () => {
    expect(kundliHref({ teamA: IND, teamB: NZ, startMs: Date.parse("2026-11-01T07:00:00Z") })).toBe(
      `/kp-chart?match=India%20vs%20New%20Zealand&at=${Date.parse("2026-11-01T07:00:00Z")}`,
    );
  });
});
