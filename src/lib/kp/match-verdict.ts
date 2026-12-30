import type { BatCall } from "./match-patterns";

/** Team 1 or Team 2, as the visitor entered them. */
export type Side = 1 | 2;

export const otherSide = (s: Side): Side => (s === 1 ? 2 : 1);

/** How the two readings relate: both point to one team, only one gives a team, they differ, or neither. */
export type Agreement = "both" | "pattern" | "rule" | "split" | "none";

export interface Verdict {
  /** The team the astrologer's pattern favours (1st Bat = the side batting first). */
  patternSide: Side | null;
  /** The team favoured because the market favourite tends to lose (league matches only). */
  ruleSide: Side | null;
  /** The team to show as favoured, when the readings do not contradict each other. */
  side: Side | null;
  agreement: Agreement;
}

/**
 * Puts the astrologer's two readings together for one match:
 * - the Nakshatra Dasha pattern of the period running when play begins says 1st or 2nd Bat;
 * - in a league (non-international) match, the team the market makes favourite after the toss
 *   is more likely to lose, so the other team is favoured.
 */
export function matchVerdict(input: { call: BatCall | null; batFirst: Side | null; favourite: Side | null; international: boolean | null }): Verdict {
  const { call, batFirst, favourite, international } = input;
  // The pattern names a batting order, so it needs the toss to become a team.
  const patternSide = batFirst === null ? null : call === "bat1" ? batFirst : call === "bat2" || call === "bat2Win" ? otherSide(batFirst) : null;
  const ruleSide = favourite !== null && international === false ? otherSide(favourite) : null;
  if (patternSide !== null && ruleSide !== null) {
    return patternSide === ruleSide ? { patternSide, ruleSide, side: patternSide, agreement: "both" } : { patternSide, ruleSide, side: null, agreement: "split" };
  }
  if (patternSide !== null) return { patternSide, ruleSide, side: patternSide, agreement: "pattern" };
  if (ruleSide !== null) return { patternSide, ruleSide, side: ruleSide, agreement: "rule" };
  return { patternSide, ruleSide, side: null, agreement: "none" };
}
