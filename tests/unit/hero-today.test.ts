import { describe, expect, it } from "vitest";
import { heroMatch, teamFor } from "@/components/kp/match-list";
import type { MatchCard } from "@/lib/odds/espn-parse";
import type { TeamSummary } from "@/lib/types";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 31, 8, 0);
const card = (event: string, startMs: number, state = "pre"): MatchCard => ({
  league: "1",
  event,
  leagueName: "Big Bash League",
  home: `H${event}`,
  away: `A${event}`,
  startMs,
  hours: 4,
  format: "T20",
  international: false,
  state,
  opensAt: startMs,
  endsAt: startMs + 4 * HOUR,
});

describe("the hero's match of the day", () => {
  it("shows the match being played before the next one to start", () => {
    const live = card("1", NOW - HOUR, "in");
    const next = card("2", NOW + HOUR);
    expect(heroMatch([next, live], NOW)?.event).toBe("1");
  });

  it("otherwise the next to start, and nothing once every match is over", () => {
    expect(heroMatch([card("3", NOW + 5 * HOUR), card("2", NOW + 2 * HOUR)], NOW)?.event).toBe("2");
    expect(heroMatch([card("4", NOW - 6 * HOUR, "post")], NOW)).toBeNull();
    expect(heroMatch([], NOW)).toBeNull();
  });
});

describe("teams on the hero's wheel", () => {
  const stars: TeamSummary = { id: "t1", name: "Melbourne Stars", short_name: "STA", logo_path: null, primary_color: "#00953b" };

  it("uses the site's own team (colour, short name) when the name matches", () => {
    expect(teamFor("melbourne stars", [stars])).toBe(stars);
  });

  it("makes a monogram for a team the site does not have", () => {
    expect(teamFor("Citizens Bank", [stars])).toMatchObject({ name: "Citizens Bank", short_name: "CB", logo_path: null });
    expect(teamFor("Fortune", [])).toMatchObject({ short_name: "FOR" });
  });
});
