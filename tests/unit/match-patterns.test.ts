import { describe, expect, it } from "vitest";
import { DASHA_ORDER } from "@/lib/kp/lords";
import { matchPattern } from "@/lib/kp/match-patterns";

describe("astrologer's match patterns (period running when play begins)", () => {
  it("Sun dasha, as given 2026-12-31; Sun/Moon, Sun/Mars and Sun/Mercury have none yet", () => {
    expect(matchPattern("Su", "Su")).toBe("bat2");
    expect(matchPattern("Su", "Ve")).toBe("bat1");
    expect(matchPattern("Su", "Ju")).toBe("bat2");
    expect(matchPattern("Su", "Ra")).toBe("bat1");
    expect(matchPattern("Su", "Sa")).toBe("bat1");
    for (const a of ["Mo", "Ma", "Me"] as const) expect(matchPattern("Su", a)).toBeNull();
  });

  it("Jupiter, Shani, Rahu, Mercury and Ketu dashas, as given 2026-12-31; every other period of theirs has none yet", () => {
    const given: Record<string, string> = {
      "Ju-Ju": "bat2", "Ju-Ra": "bat2", "Ju-Mo": "bat1",
      "Sa-Ju": "bat2", "Sa-Mo": "bat2", "Sa-Ra": "bat1", "Sa-Su": "bat2", "Sa-Ma": "bat2",
      "Ra-Ra": "bat2", "Ra-Sa": "bat2", "Ra-Ve": "bat2",
      "Me-Sa": "bat2", "Me-Ju": "bat1", "Me-Ma": "bat2", "Me-Ve": "bat2", "Me-Ra": "bat1",
      // Ketu: the real list (the first one was for testing only and is gone).
      "Ke-Me": "bat2", "Ke-Ju": "bat2", "Ke-Ra": "bat1",
    };
    for (const dasha of ["Ju", "Sa", "Ra", "Me", "Ke"] as const) for (const antar of DASHA_ORDER) expect(matchPattern(dasha, antar)).toBe(given[`${dasha}-${antar}`] ?? null);
  });

  it("other dashas have no pattern yet", () => {
    for (const dasha of DASHA_ORDER.filter((d) => !["Su", "Ju", "Sa", "Ra", "Me", "Ke"].includes(d))) for (const antar of DASHA_ORDER) expect(matchPattern(dasha, antar)).toBeNull();
  });
});
