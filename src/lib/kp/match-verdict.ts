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
 * The two ways the site predicts a league T20 match, each giving one team 65% (the other 35%):
 * - `odds` (the default rule, 10 minutes after the toss): the team that was NOT the odds favourite
 *   when the prediction opened;
 * - `pattern` (15 minutes after the toss, only when the astrologer has a pattern for the
 *   Nakshatra Dasha period running when play begins): e.g. "2nd Bat wins" names the side batting
 *   second, so it needs the toss.
 * They are worked out, shown and recorded separately; they may name different teams.
 */
export type PredictionSource = "odds" | "pattern";

/** The default rule: `none` without odds (no favourite). */
export type RulePick = { status: "pick"; team: Side } | { status: "none" };

export function rulePick(favourite: Side | null): RulePick {
  return favourite === null ? { status: "none" } : { status: "pick", team: otherSide(favourite) };
}

/**
 * The pattern way:
 * - `pick`: the pattern names a batting order and the toss turns it into a team;
 * - `toss`: a pattern is given but the toss is not known yet;
 * - `none`: no pattern for this match's time (or the pattern says no call);
 * - `later`: not open yet (it opens at `opensAt`, 15 minutes after the toss); visitors only.
 */
export type PatternPick = { status: "pick"; team: Side } | { status: "toss" } | { status: "none" } | { status: "later"; opensAt: number | null };

export function patternPick(input: { call: BatCall | null; batFirst: Side | null }): PatternPick {
  const { call, batFirst } = input;
  if (call === null || call === "none") return { status: "none" };
  if (batFirst === null) return { status: "toss" };
  return { status: "pick", team: call === "bat1" ? batFirst : otherSide(batFirst) };
}

/** How a recorded prediction did: its team won, lost, or the match had no winner. */
export type PredictionResult = "pass" | "fail" | "no_result";

/** Pass when the astrologer's team won, fail when the other won, no_result without a winner. */
export function resultOf(pickTeam: string, winner: string | null): PredictionResult {
  if (!winner) return "no_result";
  return winner === pickTeam ? "pass" : "fail";
}
