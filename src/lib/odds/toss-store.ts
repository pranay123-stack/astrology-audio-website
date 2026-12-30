import "server-only";
import { getDataBackend } from "../config";
import { createServiceClient } from "../data/supabase-clients";

/** A toss as the database first saw it on ESPN (supabase/migrations/20261230000000_match_toss.sql). */
export interface TossRecord {
  event: string;
  text: string;
  firstSeen: number;
}

/**
 * The recorded tosses of these ESPN events, by event id. `null` when there is no record to go by
 * (local data mode, or the database could not be read): callers then fall back to the usual toss
 * time, 30 minutes before the start.
 */
export async function recordedTosses(events: string[]): Promise<Map<string, TossRecord> | null> {
  if (getDataBackend() !== "supabase") return null;
  if (events.length === 0) return new Map();
  try {
    const { data, error } = await createServiceClient().from("match_toss").select("event, toss_text, first_seen").in("event", events.slice(0, 200));
    if (error) throw new Error(error.message);
    return new Map((data ?? []).map((r) => [String(r.event), { event: String(r.event), text: String(r.toss_text), firstSeen: Date.parse(r.first_seen) }]));
  } catch (err) {
    console.error("match_toss read failed", err instanceof Error ? err.message : err);
    return null;
  }
}

/** The tosses of matches that started in this span (for the page when it loads ESPN itself). */
export async function recordedTossesBetween(fromMs: number, toMs: number): Promise<Map<string, TossRecord> | null> {
  if (getDataBackend() !== "supabase") return null;
  try {
    const { data, error } = await createServiceClient()
      .from("match_toss")
      .select("event, toss_text, first_seen")
      .gte("start_at", new Date(fromMs).toISOString())
      .lte("start_at", new Date(toMs).toISOString())
      .limit(500);
    if (error) throw new Error(error.message);
    return new Map((data ?? []).map((r) => [String(r.event), { event: String(r.event), text: String(r.toss_text), firstSeen: Date.parse(r.first_seen) }]));
  } catch (err) {
    console.error("match_toss read failed", err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * The favourite locked for this match when its prediction opened. With `liveTeam` (the current odds
 * favourite) and no lock yet, that team is locked now; the first lock always wins. `undefined` when
 * there is no store to go by (local data mode or a read error): callers then follow the live odds.
 */
export async function favouriteLock(event: string, liveTeam: string | null): Promise<{ team: string; at: number } | null | undefined> {
  if (getDataBackend() !== "supabase") return undefined;
  try {
    const db = createServiceClient();
    const read = async () => {
      const { data, error } = await db.from("match_lock").select("favourite, locked_at").eq("event", event).maybeSingle();
      if (error) throw new Error(error.message);
      return data ? { team: String(data.favourite), at: Date.parse(data.locked_at) } : null;
    };
    const lock = await read();
    if (lock || !liveTeam) return lock;
    const { error } = await db.from("match_lock").upsert({ event, favourite: liveTeam }, { onConflict: "event", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    return await read();
  } catch (err) {
    console.error("match_lock failed", err instanceof Error ? err.message : err);
    return undefined;
  }
}

/**
 * ESPN's scoreboard of one UTC day (YYYYMMDD) as the database's poll last saved it, and when.
 * Kept for yesterday, today and tomorrow; null without a store or a saved copy.
 */
export async function storedHeader(day: string): Promise<{ body: unknown; fetchedAt: number } | null> {
  if (getDataBackend() !== "supabase") return null;
  try {
    const { data, error } = await createServiceClient().from("espn_header").select("body, fetched_at").eq("day", day).maybeSingle();
    if (error) throw new Error(error.message);
    return data ? { body: data.body, fetchedAt: Date.parse(data.fetched_at) } : null;
  } catch (err) {
    console.error("espn_header read failed", err instanceof Error ? err.message : err);
    return null;
  }
}
