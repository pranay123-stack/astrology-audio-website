import type { DashaLord } from "./lords";

/** What the astrologer reads from the period the match starts in. */
export type BatCall = "bat2Win" | "bat2" | "bat1" | "none";

/**
 * The astrologer's patterns: the Nakshatra Dasha period (dasha / antar) running when play begins,
 * and the side it favours. Written exactly as given by the astrologer; pairs not listed have no
 * pattern yet and show a dash. (A first Ketu dasha list of 2026-12-24/28 was for testing only and was
 * removed on 2026-12-31; the Ketu patterns below are the real ones, given afterwards.)
 */
export const MATCH_PATTERNS: Partial<Record<`${DashaLord}-${DashaLord}`, BatCall>> = {
  // Sun dasha (Krittika, Uttara Phalguni, Uttara Ashadha), given by the astrologer 2026-12-31.
  // Sun/Moon, Sun/Mars and Sun/Mercury not given yet.
  "Su-Su": "bat2",
  "Su-Ve": "bat1",
  "Su-Ju": "bat2",
  "Su-Ra": "bat1",
  "Su-Sa": "bat1",
  // Jupiter dasha (Punarvasu, Vishakha, Purva Bhadrapada), 2026-12-31.
  "Ju-Ju": "bat2",
  "Ju-Ra": "bat2",
  "Ju-Mo": "bat1",
  "Ju-Su": "bat2",
  // Saturn (Shani) dasha (Pushya, Anuradha, Uttara Bhadrapada), 2026-12-31.
  "Sa-Ju": "bat2",
  "Sa-Mo": "bat2",
  "Sa-Ra": "bat1",
  "Sa-Su": "bat2",
  "Sa-Ma": "bat2",
  // Rahu dasha (Ardra, Swati, Shatabhisha), 2026-12-31.
  "Ra-Ra": "bat2",
  "Ra-Sa": "bat2",
  "Ra-Ve": "bat2",
  // Mercury (Budha) dasha (Ashlesha, Jyeshtha, Revati), 2026-12-31.
  "Me-Sa": "bat2",
  "Me-Ju": "bat1",
  "Me-Ma": "bat2",
  "Me-Ve": "bat2",
  "Me-Ra": "bat1",
  // Ketu dasha (Ashwini, Magha, Mula), 2026-12-31.
  "Ke-Me": "bat2",
  "Ke-Ju": "bat2",
  "Ke-Ra": "bat1",
  // Mars dasha (Mrigashira, Chitra, Dhanishta), 2026-12-31.
  "Ma-Su": "bat1",
  "Ma-Ju": "bat2",
  "Ma-Ve": "bat2",
  // Venus (Shukra) dasha (Bharani, Purva Phalguni, Purva Ashadha), 2026-12-31.
  "Ve-Me": "bat2",
  "Ve-Ra": "bat2",
  "Ve-Ju": "bat1",
  // Moon dasha (Rohini, Hasta, Shravana), 2026-12-31.
  "Mo-Ke": "bat1",
  "Mo-Ra": "bat1",
  "Mo-Ve": "bat1",
};

export function matchPattern(dasha: DashaLord, antar: DashaLord): BatCall | null {
  return MATCH_PATTERNS[`${dasha}-${antar}`] ?? null;
}

/** Match lengths offered in Nakshatra Dasha: T20 (4 hours) and ODI (8 hours). */
export const MATCH_HOURS = [4, 8] as const;
export type MatchHours = (typeof MATCH_HOURS)[number];
