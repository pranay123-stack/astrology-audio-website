import type { DashaLord } from "./lords";

/** What the astrologer reads from the period the match starts in. */
export type BatCall = "bat2Win" | "bat2" | "bat1" | "none";

/**
 * The astrologer's patterns: the Nakshatra Dasha period (dasha / antar) running when play begins,
 * and the side it favours. Written exactly as given by the astrologer; pairs not listed have no
 * pattern yet and show a dash. (The Ketu dasha list of 2026-12-24/28 was for testing only and was
 * removed on 2026-12-31.)
 */
export const MATCH_PATTERNS: Partial<Record<`${DashaLord}-${DashaLord}`, BatCall>> = {
  // Sun dasha (Krittika, Uttara Phalguni, Uttara Ashadha), given by the astrologer 2026-12-31.
  // Sun/Moon, Sun/Mars and Sun/Mercury not given yet.
  "Su-Su": "bat2",
  "Su-Ve": "bat1",
  "Su-Ju": "bat2",
  "Su-Ra": "bat1",
  "Su-Sa": "bat1",
};

export function matchPattern(dasha: DashaLord, antar: DashaLord): BatCall | null {
  return MATCH_PATTERNS[`${dasha}-${antar}`] ?? null;
}

/** Match lengths offered in Nakshatra Dasha: T20 (4 hours) and ODI (8 hours). */
export const MATCH_HOURS = [4, 8] as const;
export type MatchHours = (typeof MATCH_HOURS)[number];
