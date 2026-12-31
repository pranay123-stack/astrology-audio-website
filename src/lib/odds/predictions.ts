import "server-only";
import { getDataBackend } from "../config";
import { createServiceClient } from "../data/supabase-clients";

/**
 * The prediction records (supabase/migrations/20261231000000_match_prediction.sql, keyed by match
 * and way since 20270101000000_two_prediction_ways.sql): for each way (the default odds rule and
 * the pattern), the first prediction that named a team while it was open, and, once the match is
 * over, whether that team won. Supabase mode only; without it nothing is recorded.
 */
import type { PredictionResult, PredictionSource } from "../kp/match-verdict";

export { resultOf, type PredictionResult } from "../kp/match-verdict";

export interface PredictionRecord {
  event: string;
  leagueName: string;
  startMs: number;
  home: string;
  away: string;
  /** The astrologer's team (65%). */
  pickTeam: string;
  source: PredictionSource;
  /** The odds favourite locked when the prediction opened. */
  favourite: string | null;
  /** The odds of home and away when it was recorded. */
  odds: [number, number] | null;
  predictedAt: number;
  winner: string | null;
  result: PredictionResult | null;
}

type Row = {
  event: string;
  league_name: string;
  start_at: string;
  home: string;
  away: string;
  pick_team: string;
  pick_source: string;
  favourite: string | null;
  odds_home: number | string | null;
  odds_away: number | string | null;
  predicted_at: string;
  winner: string | null;
  result: string | null;
};

const COLUMNS = "event, league_name, start_at, home, away, pick_team, pick_source, favourite, odds_home, odds_away, predicted_at, winner, result";

const fromRow = (r: Row): PredictionRecord => ({
  event: r.event,
  leagueName: r.league_name,
  startMs: Date.parse(r.start_at),
  home: r.home,
  away: r.away,
  pickTeam: r.pick_team,
  source: r.pick_source === "pattern" ? "pattern" : "odds",
  favourite: r.favourite,
  odds: r.odds_home !== null && r.odds_away !== null ? [Number(r.odds_home), Number(r.odds_away)] : null,
  predictedAt: Date.parse(r.predicted_at),
  winner: r.winner,
  result: r.result === "pass" || r.result === "fail" || r.result === "no_result" ? r.result : null,
});

const enabled = () => getDataBackend() === "supabase";

/** A match's records, one per way. */
export type MatchRecords = Partial<Record<PredictionSource, PredictionRecord>>;

/** Records a prediction unless the match already has one of this way: the first prediction stands. */
export async function recordPrediction(p: {
  event: string;
  league: string;
  leagueName: string;
  startMs: number;
  home: string;
  away: string;
  pickTeam: string;
  source: PredictionSource;
  favourite: string | null;
  odds: [number, number] | null;
}): Promise<void> {
  if (!enabled()) return;
  const { error } = await createServiceClient()
    .from("match_prediction")
    .upsert(
      {
        event: p.event,
        league: p.league,
        league_name: p.leagueName,
        start_at: new Date(p.startMs).toISOString(),
        home: p.home,
        away: p.away,
        pick_team: p.pickTeam,
        pick_source: p.source,
        favourite: p.favourite,
        odds_home: p.odds?.[0] ?? null,
        odds_away: p.odds?.[1] ?? null,
      },
      { onConflict: "event,pick_source", ignoreDuplicates: true },
    );
  if (error) console.error("match_prediction write failed", error.message);
}

/** The records of these matches, by ESPN event id and way (empty without a store). */
export async function predictionsFor(events: string[]): Promise<Record<string, MatchRecords>> {
  if (!enabled() || events.length === 0) return {};
  const { data, error } = await createServiceClient().from("match_prediction").select(COLUMNS).in("event", events.slice(0, 200));
  if (error) {
    console.error("match_prediction read failed", error.message);
    return {};
  }
  const out: Record<string, MatchRecords> = {};
  for (const r of (data as Row[]).map(fromRow)) (out[r.event] ??= {})[r.source] = r;
  return out;
}

/** Records still waiting for a result, of matches that started at least an hour ago. */
export async function unsettledPredictions(): Promise<PredictionRecord[]> {
  if (!enabled()) return [];
  const { data, error } = await createServiceClient()
    .from("match_prediction")
    .select(COLUMNS)
    .is("result", null)
    .lt("start_at", new Date(Date.now() - 3_600_000).toISOString())
    .limit(100);
  if (error) {
    console.error("match_prediction read failed", error.message);
    return [];
  }
  return (data as Row[]).map(fromRow);
}


export async function settlePrediction(event: string, source: PredictionSource, winner: string | null, result: PredictionResult): Promise<void> {
  if (!enabled()) return;
  const { error } = await createServiceClient()
    .from("match_prediction")
    .update({ winner, result, settled_at: new Date().toISOString() })
    .eq("event", event)
    .eq("pick_source", source)
    .is("result", null);
  if (error) console.error("match_prediction settle failed", error.message);
}

/** The settled records of matches that started in this span (for the accuracy table). */
export async function settledBetween(fromMs: number, toMs: number): Promise<PredictionRecord[]> {
  if (!enabled()) return [];
  const { data, error } = await createServiceClient()
    .from("match_prediction")
    .select(COLUMNS)
    .not("result", "is", null)
    .gte("start_at", new Date(fromMs).toISOString())
    .lt("start_at", new Date(toMs).toISOString())
    .limit(5000);
  if (error) {
    console.error("match_prediction read failed", error.message);
    return [];
  }
  return (data as Row[]).map(fromRow);
}

/** Every record (settled or not) of matches that started in this span, for the match pages; they show a pick only once settled. */
export async function predictionsBetween(fromMs: number, toMs: number): Promise<PredictionRecord[]> {
  if (!enabled()) return [];
  const { data, error } = await createServiceClient()
    .from("match_prediction")
    .select(COLUMNS)
    .gte("start_at", new Date(fromMs).toISOString())
    .lt("start_at", new Date(toMs).toISOString())
    .limit(5000);
  if (error) {
    console.error("match_prediction read failed", error.message);
    return [];
  }
  return (data as Row[]).map(fromRow);
}
