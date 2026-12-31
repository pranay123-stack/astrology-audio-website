import type { PredictionResult, PredictionSource } from "./match-verdict";

/** One league's (or all leagues') record over a period. No-result matches are not counted. */
export interface AccuracyRow {
  league: string;
  pass: number;
  fail: number;
  /** Pass ÷ (pass + fail), as a whole percent; null with nothing settled. */
  percent: number | null;
}

/** Fewer settled predictions than this and a percentage says nothing: show that results are being recorded instead. */
export const MIN_ACCURACY_SAMPLE = 10;

export interface Accuracy {
  overall: AccuracyRow;
  leagues: AccuracyRow[];
}

const row = (league: string, pass: number, fail: number): AccuracyRow => ({
  league,
  pass,
  fail,
  percent: pass + fail ? Math.round((100 * pass) / (pass + fail)) : null,
});

/** Accuracy by league (most predictions first) and overall, from settled prediction records. */
export function summarizeAccuracy(records: { leagueName: string; result: PredictionResult | null }[]): Accuracy {
  const by = new Map<string, { pass: number; fail: number }>();
  let pass = 0;
  let fail = 0;
  for (const r of records) {
    if (r.result !== "pass" && r.result !== "fail") continue;
    const s = by.get(r.leagueName) ?? { pass: 0, fail: 0 };
    s[r.result]++;
    by.set(r.leagueName, s);
    if (r.result === "pass") pass++;
    else fail++;
  }
  const leagues = [...by].map(([l, s]) => row(l, s.pass, s.fail)).sort((a, b) => b.pass + b.fail - (a.pass + a.fail) || a.league.localeCompare(b.league));
  return { overall: row("", pass, fail), leagues };
}

/** The record of each prediction way: the default odds rule and the pattern, never mixed. */
export type AccuracyByWay = Record<PredictionSource, Accuracy>;

export function accuracyByWay(records: { leagueName: string; result: PredictionResult | null; source: PredictionSource }[]): AccuracyByWay {
  return {
    odds: summarizeAccuracy(records.filter((r) => r.source === "odds")),
    pattern: summarizeAccuracy(records.filter((r) => r.source === "pattern")),
  };
}

export type AccuracyPeriod = "thisWeek" | "lastWeek" | "thisMonth" | "lastMonth" | "all";

/**
 * The start and end (UTC ms) of a period in the viewer's own calendar: weeks run Monday to Sunday,
 * months from the 1st to the last day. `now` is a Date in the viewer's time zone (the browser's).
 */
export function periodRange(period: AccuracyPeriod, now: Date): { from: number; to: number } {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const today = startOfDay(now);
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  switch (period) {
    case "thisWeek":
      return { from: monday.getTime(), to: new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7).getTime() };
    case "lastWeek":
      return { from: new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7).getTime(), to: monday.getTime() };
    case "thisMonth":
      return { from: new Date(today.getFullYear(), today.getMonth(), 1).getTime(), to: new Date(today.getFullYear(), today.getMonth() + 1, 1).getTime() };
    case "lastMonth":
      return { from: new Date(today.getFullYear(), today.getMonth() - 1, 1).getTime(), to: new Date(today.getFullYear(), today.getMonth(), 1).getTime() };
    case "all":
      return { from: Date.UTC(2026, 0, 1), to: today.getTime() + 2 * 86_400_000 };
  }
}
