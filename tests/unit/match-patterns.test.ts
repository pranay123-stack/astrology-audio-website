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

  it("every other dasha as given 2026-12-31; every period not listed has none yet", () => {
    const given: Record<string, string> = {
      "Ju-Ju": "bat2", "Ju-Ra": "bat2", "Ju-Mo": "bat1", "Ju-Su": "bat2",
      "Sa-Ju": "bat2", "Sa-Mo": "bat2", "Sa-Ra": "bat1", "Sa-Su": "bat2", "Sa-Ma": "bat2",
      "Ra-Ra": "bat2", "Ra-Sa": "bat2", "Ra-Ve": "bat2",
      "Me-Sa": "bat2", "Me-Ju": "bat1", "Me-Ma": "bat2", "Me-Ve": "bat2", "Me-Ra": "bat1",
      // Ketu: the real list (the first one was for testing only and is gone).
      "Ke-Me": "bat2", "Ke-Ju": "bat2", "Ke-Ra": "bat1",
      "Ma-Su": "bat1", "Ma-Ju": "bat2", "Ma-Ve": "bat2",
      "Ve-Me": "bat2", "Ve-Ra": "bat2", "Ve-Ju": "bat1",
      "Mo-Ke": "bat1", "Mo-Ra": "bat1", "Mo-Ve": "bat1",
    };
    for (const dasha of DASHA_ORDER.filter((d) => d !== "Su")) for (const antar of DASHA_ORDER) expect(matchPattern(dasha, antar)).toBe(given[`${dasha}-${antar}`] ?? null);
  });
});
