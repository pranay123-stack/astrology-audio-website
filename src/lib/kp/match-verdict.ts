import type { BatCall } from "./match-patterns";

/** Team 1 or Team 2, as the visitor entered them. */
export type Side = 1 | 2;

/** The astrologer's figures: the team he names wins 65%, the other team 35%. */
export const PICK_WIN_PERCENT = 65;
export const OTHER_WIN_PERCENT = 100 - PICK_WIN_PERCENT;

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

/**
 * The astrologer's team (65%; the other team 35%). It comes from the Nakshatra Dasha pattern once the
 * toss says who bats first, and may be the odds favourite or the non-favourite. When no pattern is
 * given for the time, from the market rule (the odds favourite loses).
 * - `toss`: a pattern is given but the toss is not known yet, so it cannot name a team.
 * - `none`: no pattern and no odds.
 */
export type AstroPick = { status: "pick"; team: Side; source: "pattern" | "odds" } | { status: "toss" } | { status: "none" };

export function astroPick(input: { call: BatCall | null; batFirst: Side | null; favourite: Side | null }): AstroPick {
  const v = matchVerdict({ ...input, international: false });
  if (v.patternSide !== null) return { status: "pick", team: v.patternSide, source: "pattern" };
  if (input.call !== null && input.call !== "none" && input.batFirst === null) return { status: "toss" };
  if (v.ruleSide !== null) return { status: "pick", team: v.ruleSide, source: "odds" };
  return { status: "none" };
}

/**
 * The pick given the favourite locked when the prediction opened: a pattern pick (or a wait for the
 * toss) stays as it is; without a pattern the team that was not the locked favourite gets 65%.
 * The lock never changes, so later odds moves change only the favourite label, not this pick.
 */
export function repick(pick: AstroPick, favourite: Side | null): AstroPick {
  if (pick.status === "toss" || (pick.status === "pick" && pick.source === "pattern")) return pick;
  return favourite === null ? { status: "none" } : { status: "pick", team: otherSide(favourite), source: "odds" };
}

/** How a recorded prediction did: its team won, lost, or the match had no winner. */
export type PredictionResult = "pass" | "fail" | "no_result";

/** Pass when the astrologer's team won, fail when the other won, no_result without a winner. */
export function resultOf(pickTeam: string, winner: string | null): PredictionResult {
  if (!winner) return "no_result";
  return winner === pickTeam ? "pass" : "fail";
}
