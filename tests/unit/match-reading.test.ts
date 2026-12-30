import { describe, expect, it } from "vitest";
import events from "../fixtures/odds/cricket-events-2026-12-30.json";
import adelaideStars from "../fixtures/odds/bbl-adelaide-stars-odds-2026-12-30.json";
import { isInternational, marketPrices, pickEvent, teamScore, type OddsBookmaker, type OddsEvent } from "@/lib/odds/match";
import { matchVerdict } from "@/lib/kp/match-verdict";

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
