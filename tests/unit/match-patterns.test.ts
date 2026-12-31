import { describe, expect, it } from "vitest";
import { DASHA_ORDER } from "@/lib/kp/lords";
import { matchPattern } from "@/lib/kp/match-patterns";

describe("astrologer's match patterns (period running when play begins)", () => {
  it("Ketu dasha: none (the first list was for testing only and was removed)", () => {
    for (const antar of DASHA_ORDER) expect(matchPattern("Ke", antar)).toBeNull();
  });

  it("Sun dasha, as given 2026-12-31; Sun/Moon, Sun/Mars and Sun/Mercury have none yet", () => {
    expect(matchPattern("Su", "Su")).toBe("bat2");
    expect(matchPattern("Su", "Ve")).toBe("bat1");
    expect(matchPattern("Su", "Ju")).toBe("bat2");
    expect(matchPattern("Su", "Ra")).toBe("bat1");
    expect(matchPattern("Su", "Sa")).toBe("bat1");
    for (const a of ["Mo", "Ma", "Me"] as const) expect(matchPattern("Su", a)).toBeNull();
  });

  it("other dashas have no pattern yet", () => {
    for (const dasha of DASHA_ORDER.filter((d) => d !== "Su")) for (const antar of DASHA_ORDER) expect(matchPattern(dasha, antar)).toBeNull();
  });
});
