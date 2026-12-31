import { describe, expect, it } from "vitest";
import { accuracyByWay, periodRange, summarizeAccuracy } from "@/lib/kp/accuracy";
import events from "../fixtures/odds/cricket-events-2026-12-30.json";
import adelaideStars from "../fixtures/odds/bbl-adelaide-stars-odds-2026-12-30.json";
import { isInternational, marketPrices, pickEvent, teamScore, type OddsBookmaker, type OddsEvent } from "@/lib/odds/match";
import { patternPick, rulePick, resultOf, matchVerdict, OTHER_WIN_PERCENT, PICK_WIN_PERCENT } from "@/lib/kp/match-verdict";
import header30 from "../fixtures/espn/header-2026-12-30.json";
import header28 from "../fixtures/espn/header-2026-12-28.json";
import header30results from "../fixtures/espn/header-2026-12-30-results.json";
import aucklandBat from "../fixtures/espn/summary-auckland-bat.json";
import ndField from "../fixtures/espn/summary-nd-field.json";
import perthPre from "../fixtures/espn/summary-bbl-perth-pre.json";
import heatStrikers from "../fixtures/espn/summary-bbl-heat-strikers-2026-12-28.json";
import { battingFirst, cardWindow, espnFixtures, formatOf, isInternationalSeries, matchCard, parseToss, patternOpen, patternOpensAt, playableMatches, withToss } from "@/lib/odds/espn-parse";
import { pickFixture } from "@/lib/odds/match";

// Real snapshots from The Odds API, 30 Dec 2026 (events list and one BBL match's odds, AU + UK books).
const feed = events as OddsEvent[];
const at = (iso: string) => Date.parse(iso);

describe("finding the typed match in the odds feed", () => {
  it("scores typed names: exact, contained, shared word, none", () => {
    expect(teamScore("Perth Scorchers", "Perth Scorchers")).toBe(3);
    expect(teamScore("perth", "Perth Scorchers")).toBe(2);
    expect(teamScore("Scorchers Perth", "Perth Scorchers")).toBe(1);
    expect(teamScore("Hobart", "Perth Scorchers")).toBe(0);
  });

  it("finds a BBL match from short names typed either way round, near the IST start time", () => {
    // 13:45 IST on 31 Dec = 08:15 UTC.
    const p = pickEvent(feed, "Stars", "Adelaide", at("2026-12-31T08:15:00Z"));
    expect(p?.event.home_team).toBe("Adelaide Strikers");
    expect(p?.team1IsHome).toBe(false);
  });

  it("tells the two Sydney teams and the two Melbourne teams apart", () => {
    const p = pickEvent(feed, "Melbourne Renegades", "Sydney Sixers", at("2027-01-01T05:00:00Z"));
    expect(p?.event.away_team).toBe("Sydney Sixers");
    expect(pickEvent(feed, "Perth", "Sydney Thunder", at("2026-12-30T08:15:00Z"))?.event.away_team).toBe("Sydney Thunder");
  });

  it("ignores a match far from the typed time, and teams that are not playing each other", () => {
    expect(pickEvent(feed, "Adelaide", "Melbourne Stars", at("2027-01-05T08:15:00Z"))).toBeNull();
    expect(pickEvent(feed, "Perth Scorchers", "Hobart Hurricanes", at("2026-12-30T08:15:00Z"))).toBeNull();
  });

  it("sorts league and international sport keys", () => {
    const keys = new Set(feed.map((e) => e.sport_key));
    expect([...keys].sort()).toEqual(["cricket_big_bash", "cricket_odi", "cricket_test_match"]);
    expect(isInternational("cricket_big_bash")).toBe(false);
    expect(isInternational("cricket_ipl")).toBe(false);
    expect(isInternational("cricket_the_hundred")).toBe(false);
    expect(isInternational("cricket_odi")).toBe(true);
    expect(isInternational("cricket_test_match")).toBe(true);
    expect(isInternational("cricket_international_t20")).toBe(true);
    expect(isInternational("cricket_t20_world_cup")).toBe(true);
    expect(isInternational("cricket_asia_cup")).toBe(true);
  });
});

describe("market favourite", () => {
  it("takes the median match-winner price across the bookmakers (Melbourne Stars favourite)", () => {
    const m = marketPrices(adelaideStars.bookmakers as OddsBookmaker[], "Adelaide Strikers", "Melbourne Stars");
    expect(m).toEqual({ home: 2.04, away: 1.77, books: 13 });
  });
});

describe("putting the pattern and the favourite rule together", () => {
  it("2nd Bat Win and the favourite batting second: the readings differ", () => {
    // Team 1 bats first; the pattern favours Team 2; Team 2 is the market favourite, so the rule favours Team 1.
    expect(matchVerdict({ call: "bat2Win", batFirst: 1, favourite: 2, international: false })).toEqual({ patternSide: 2, ruleSide: 1, side: null, agreement: "split" });
  });

  it("both point to the same team when the favourite is the side the pattern goes against", () => {
    expect(matchVerdict({ call: "bat2", batFirst: 1, favourite: 1, international: false })).toEqual({ patternSide: 2, ruleSide: 2, side: 2, agreement: "both" });
    expect(matchVerdict({ call: "bat1", batFirst: 2, favourite: 1, international: false })).toEqual({ patternSide: 2, ruleSide: 2, side: 2, agreement: "both" });
  });

  it("international matches use the pattern only", () => {
    expect(matchVerdict({ call: "bat1", batFirst: 1, favourite: 1, international: true })).toEqual({ patternSide: 1, ruleSide: null, side: 1, agreement: "pattern" });
  });

  it("no pattern for the period: the favourite rule alone, or nothing", () => {
    expect(matchVerdict({ call: null, batFirst: 1, favourite: 1, international: false })).toEqual({ patternSide: null, ruleSide: 2, side: 2, agreement: "rule" });
    expect(matchVerdict({ call: "none", batFirst: 1, favourite: null, international: false })).toEqual({ patternSide: null, ruleSide: null, side: null, agreement: "none" });
    // Unknown match type: the favourite rule is not used.
    expect(matchVerdict({ call: null, batFirst: 1, favourite: 1, international: null }).agreement).toBe("none");
  });
});


// Real ESPN snapshots (public cricket API), 30 Dec 2026, trimmed to the fields read.
describe("the toss from ESPN", () => {
  it("lists matches from every league and finds the typed one", () => {
    const list = espnFixtures(header30);
    expect(list.length).toBeGreaterThan(20);
    const p = pickFixture(list, "Sydney Thunder", "Perth", Date.parse("2026-12-30T08:15:00Z"));
    expect(p?.item).toMatchObject({ league: "8044", leagueName: "Big Bash League", home: "Perth Scorchers", away: "Sydney Thunder" });
    expect(p?.team1IsHome).toBe(false);
    expect(pickFixture(espnFixtures(header28), "Brisbane Heat", "Adelaide Strikers", Date.parse("2026-12-28T08:15:00Z"))?.item.event).toBe("1545512");
  });

  it("reads who bats first: elected to bat, elected to field, not tossed yet", () => {
    const bat = parseToss(aucklandBat)!;
    expect(bat).toEqual({ winner: "Auckland", choice: "bat" });
    expect(battingFirst(bat, "Canterbury", "Auckland")).toBe("Auckland");
    const field = parseToss(ndField)!;
    expect(field).toEqual({ winner: "Northern Districts", choice: "field" });
    expect(battingFirst(field, "Northern Districts", "Central Districts")).toBe("Central Districts");
    expect(parseToss(perthPre)).toBeNull();
    // 28 Dec BBL: Adelaide Strikers won the toss and fielded, so Brisbane Heat batted first.
    expect(battingFirst(parseToss(heatStrikers)!, "Brisbane Heat", "Adelaide Strikers")).toBe("Brisbane Heat");
  });

  it("keeps the match format and international flag ESPN gives", () => {
    const list = espnFixtures(header30);
    const by = (home: string) => list.find((f) => f.home === home)!;
    expect(by("Perth Scorchers")).toMatchObject({ format: "T20", international: false, state: "pre" });
    expect(by("Northern Districts")).toMatchObject({ format: "T20", international: false, state: "in" });
    expect(by("South Africa Women")).toMatchObject({ format: "T20", international: true });
    expect(by("Ghani")).toMatchObject({ format: "ODI", international: false });
    // Tests and first-class matches are not read.
    expect(by("Australia")).toMatchObject({ format: null, international: true });
    expect(formatOf({ generalClassCard: "First-class", eventType: "Test" })).toBeNull();
    expect(formatOf({ generalClassCard: "Women's T20", eventType: "" })).toBe("T20");
  });

  it("lists a day's T20 and one-day matches: not yesterday's finished ones, yes yesterday's still running", () => {
    const list = espnFixtures(header30);
    // 30 Dec in India: 29 Dec 18:30 UTC to 30 Dec 18:30 UTC; "now" is when the snapshot was taken.
    const day = { from: Date.parse("2026-12-29T18:30:00Z"), to: Date.parse("2026-12-30T18:30:00Z") };
    const now = Date.parse("2026-12-30T05:29:19Z");
    const shown = playableMatches(list, day.from, day.to, now);
    const names = shown.map((m) => `${m.home} v ${m.away}`);
    expect(names).toContain("Perth Scorchers v Sydney Thunder");
    expect(names).toContain("Canterbury Women v Auckland Women");
    expect(names).not.toContain("Australia v New Zealand");
    // 30 Dec in New York starts at 05:00 UTC: a match that began earlier and finished is left out,
    // one that began earlier and is still being played stays.
    const ny = playableMatches(list, Date.parse("2026-12-30T05:00:00Z"), Date.parse("2026-12-31T05:00:00Z"), now).map((m) => `${m.home} v ${m.away}`);
    expect(ny).not.toContain("Canterbury Women v Auckland Women");
    expect(ny).toContain("Canterbury v Auckland");
    expect(ny).toContain("Perth Scorchers v Sydney Thunder");
    expect(shown.find((m) => m.home === "Ghani")?.hours).toBe(8);
    // The prediction opens 20 minutes before the start (10 after a toss 30 minutes before) and closes at the end.
    const perth = matchCard(shown.find((m) => m.home === "Perth Scorchers")!);
    expect(new Date(perth.opensAt).toISOString()).toBe("2026-12-30T07:55:00.000Z");
    expect(new Date(perth.endsAt).toISOString()).toBe("2026-12-30T12:15:00.000Z");
  });

  it("tells tours and world cups from leagues by the series name", () => {
    const names = new Set(espnFixtures(header30).map((f) => f.leagueName));
    expect(names.has("New Zealand tour of Australia 2026/27")).toBe(true);
    expect(isInternationalSeries("New Zealand tour of Australia 2026/27")).toBe(true);
    expect(isInternationalSeries("India Women tour of South Africa 2026/27")).toBe(true);
    expect(isInternationalSeries("Big Bash League")).toBe(false);
    expect(isInternationalSeries("New Zealand Domestic Twenty20")).toBe(false);
    expect(isInternationalSeries("Indian Street Premier League")).toBe(false);
  });

  it("the pattern waits for the toss to name a team", () => {
    expect(matchVerdict({ call: "bat2Win", batFirst: null, favourite: null, international: false })).toEqual({ patternSide: null, ruleSide: null, side: null, agreement: "none" });
    expect(matchVerdict({ call: "bat2Win", batFirst: null, favourite: 1, international: false }).agreement).toBe("rule");
  });
});

describe("two prediction ways, each giving one team 65% and the other 35%", () => {
  it("the percentages add up", () => {
    expect([PICK_WIN_PERCENT, OTHER_WIN_PERCENT]).toEqual([65, 35]);
  });
  it("default rule: the team that was not the favourite; no odds, no team", () => {
    expect(rulePick(1)).toEqual({ status: "pick", team: 2 });
    expect(rulePick(2)).toEqual({ status: "pick", team: 1 });
    expect(rulePick(null)).toEqual({ status: "none" });
  });
  it("pattern: 2nd Bat Win names the side batting second once the toss is known, whatever the market says", () => {
    expect(patternPick({ call: "bat2Win", batFirst: 1 })).toEqual({ status: "pick", team: 2 });
    expect(patternPick({ call: "bat2", batFirst: 2 })).toEqual({ status: "pick", team: 1 });
    expect(patternPick({ call: "bat1", batFirst: 2 })).toEqual({ status: "pick", team: 2 });
  });
  it("pattern without the toss waits for it; no pattern (or 'no prediction') gives none", () => {
    expect(patternPick({ call: "bat2Win", batFirst: null })).toEqual({ status: "toss" });
    expect(patternPick({ call: null, batFirst: 1 })).toEqual({ status: "none" });
    expect(patternPick({ call: "none", batFirst: 1 })).toEqual({ status: "none" });
  });
  it("the two ways can name different teams", () => {
    // Team 1 bats first and team 2 is the favourite: the rule backs team 1, 2nd Bat Win backs team 2.
    expect([rulePick(2), patternPick({ call: "bat2Win", batFirst: 1 })]).toEqual([
      { status: "pick", team: 1 },
      { status: "pick", team: 2 },
    ]);
  });
});

describe("the pattern way opens 15 minutes after the toss, 5 minutes after the default rule", () => {
  // Real ESPN snapshot: Perth Scorchers v Sydney Thunder, 30 Dec 2026, 08:15 UTC start.
  const at = (iso: string) => Date.parse(iso);
  const list = playableMatches(espnFixtures(header30), at("2026-12-29T18:30:00Z"), at("2026-12-30T18:30:00Z"), at("2026-12-30T05:29:19Z"));
  const perth = matchCard(list.find((m) => m.home === "Perth Scorchers")!);
  const c = withToss(perth, at("2026-12-30T07:42:00Z"));

  it("default rule at toss + 10 minutes, pattern at toss + 15 minutes", () => {
    expect(new Date(c.opensAt).toISOString()).toBe("2026-12-30T07:52:00.000Z");
    expect(new Date(patternOpensAt(c)).toISOString()).toBe("2026-12-30T07:57:00.000Z");
    expect(cardWindow(c, at("2026-12-30T07:56:59Z"))).toBe("open");
    expect(patternOpen(c, at("2026-12-30T07:56:59Z"))).toBe(false);
    expect(patternOpen(c, at("2026-12-30T07:57:00Z"))).toBe(true);
  });
  it("closed while no toss is recorded, open once ESPN shows the match live, closed after the end", () => {
    expect(patternOpen(withToss(perth, null), at("2026-12-30T08:30:00Z"))).toBe(false);
    expect(patternOpen({ ...withToss(perth, null), state: "in" }, at("2026-12-30T08:30:00Z"))).toBe(true);
    expect(patternOpen(c, c.endsAt + 1)).toBe(false);
  });
});

describe("accuracy is counted per way", () => {
  it("never mixes the default rule and the pattern", () => {
    const a = accuracyByWay([
      { leagueName: "BBL", result: "pass", source: "odds" },
      { leagueName: "BBL", result: "fail", source: "odds" },
      { leagueName: "BBL", result: "pass", source: "pattern" },
      { leagueName: "BBL", result: "no_result", source: "pattern" },
    ]);
    expect(a.odds.overall).toEqual({ league: "", pass: 1, fail: 1, percent: 50 });
    expect(a.pattern.overall).toEqual({ league: "", pass: 1, fail: 0, percent: 100 });
  });
});

describe("the recorded toss decides when the prediction opens", () => {
  // Real records: the database's ESPN poll first saw this toss at 2026-12-30T07:00:01Z, i.e. only
  // when polling began, after the 04:45 start; Perth Scorchers v Sydney Thunder (08:15) had none yet.
  const at = (iso: string) => Date.parse(iso);
  const list = playableMatches(espnFixtures(header30), at("2026-12-29T18:30:00Z"), at("2026-12-30T18:30:00Z"), at("2026-12-30T05:29:19Z"));
  const nd = matchCard(list.find((m) => m.home === "Northern Districts")!);
  const perth = matchCard(list.find((m) => m.home === "Perth Scorchers")!);

  it("opens 10 minutes after the toss; a toss noticed only after the start counts from the start", () => {
    const seenLate = withToss(nd, at("2026-12-30T07:00:01Z"));
    expect(new Date(seenLate.tossAt!).toISOString()).toBe("2026-12-30T04:45:00.000Z");
    expect(new Date(seenLate.opensAt).toISOString()).toBe("2026-12-30T04:55:00.000Z");
    // A toss seen 33 minutes before the start: open 10 minutes later, not at the usual estimate.
    const seen = withToss(perth, at("2026-12-30T07:42:00Z"));
    expect(new Date(seen.opensAt).toISOString()).toBe("2026-12-30T07:52:00.000Z");
    expect(cardWindow(seen, at("2026-12-30T07:51:59Z"))).toBe("early");
    expect(cardWindow(seen, at("2026-12-30T07:52:00Z"))).toBe("open");
  });

  it("without a recorded toss it never opens: it waits for one", () => {
    const none = withToss(perth, null);
    expect(cardWindow(none, at("2026-12-30T07:00:00Z"))).toBe("early");
    expect(cardWindow(none, at("2026-12-30T08:30:00Z"))).toBe("toss");
  });

  it("a match ESPN shows as live opens at once, even with no toss on record", () => {
    const ghani = withToss(matchCard(list.find((m) => m.home === "Ghani")!), null);
    expect(ghani.state).toBe("in");
    expect(cardWindow(ghani, at("2026-12-30T05:29:19Z"))).toBe("open");
  });

  it("with no records at all (local mode) the usual estimate applies, and the end closes it", () => {
    expect(cardWindow(perth, at("2026-12-30T07:55:00Z"))).toBe("open");
    expect(cardWindow(perth, at("2026-12-30T12:15:00Z"))).toBe("ended");
    expect(cardWindow({ ...withToss(perth, at("2026-12-30T07:40:00Z")), state: "post" }, at("2026-12-30T09:00:00Z"))).toBe("ended");
  });
});

describe("results: the winner from ESPN, and pass / fail against the recorded prediction", () => {
  // Real scoreboard after the day's matches; Sydney Thunder beat Perth Scorchers (195/7 v 112).
  const fixtures = espnFixtures(header30results);
  const byTeams = (a: string) => fixtures.find((f) => f.home === a)!;

  it("reads the winner of finished matches only", () => {
    expect(byTeams("Perth Scorchers")).toMatchObject({ state: "post", winner: "Sydney Thunder" });
    expect(byTeams("Canterbury")).toMatchObject({ state: "post", winner: "Canterbury" });
    expect(byTeams("Otago Women").winner).toBe("Otago Women");
  });

  it("a finished match with no winner (a draw) has none", () => {
    const draw = fixtures.find((f) => f.home === "Colombo Cricket Club")!;
    expect(draw.state).toBe("post");
    expect(draw.winner).toBeNull();
  });

  it("pass when the astrologer's team won, fail when it lost, no result without a winner", () => {
    expect(resultOf("Sydney Thunder", byTeams("Perth Scorchers").winner ?? null)).toBe("pass");
    expect(resultOf("Perth Scorchers", byTeams("Perth Scorchers").winner ?? null)).toBe("fail");
    expect(resultOf("Colombo Cricket Club", null)).toBe("no_result");
  });
});

describe("prediction accuracy by league and overall", () => {
  it("counts pass and fail per league, leaves out no-result matches", () => {
    const a = summarizeAccuracy([
      { leagueName: "Big Bash League", result: "pass" },
      { leagueName: "Big Bash League", result: "pass" },
      { leagueName: "Big Bash League", result: "fail" },
      { leagueName: "New Zealand Domestic Twenty20", result: "fail" },
      { leagueName: "New Zealand Domestic Twenty20", result: "no_result" },
    ]);
    expect(a.overall).toEqual({ league: "", pass: 2, fail: 2, percent: 50 });
    expect(a.leagues).toEqual([
      { league: "Big Bash League", pass: 2, fail: 1, percent: 67 },
      { league: "New Zealand Domestic Twenty20", pass: 0, fail: 1, percent: 0 },
    ]);
    expect(summarizeAccuracy([]).overall.percent).toBeNull();
  });

  it("weeks run Monday to Sunday and months from the 1st, in the viewer's calendar", () => {
    // Wednesday 30 December 2026, 20:00 local time.
    const now = new Date(2026, 11, 30, 20, 0);
    const day = (ms: number) => new Date(ms).toDateString();
    expect(day(periodRange("thisWeek", now).from)).toBe("Mon Dec 28 2026");
    expect(day(periodRange("thisWeek", now).to)).toBe("Mon Jan 04 2027");
    expect(day(periodRange("lastWeek", now).from)).toBe("Mon Dec 21 2026");
    expect(day(periodRange("thisMonth", now).from)).toBe("Tue Dec 01 2026");
    expect(day(periodRange("lastMonth", now).to)).toBe("Tue Dec 01 2026");
    // A Sunday still belongs to the week that began the Monday before.
    expect(day(periodRange("thisWeek", new Date(2027, 0, 3, 23, 0)).from)).toBe("Mon Dec 28 2026");
  });
});

