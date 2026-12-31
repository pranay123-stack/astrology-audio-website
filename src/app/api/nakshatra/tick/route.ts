import { connection } from "next/server";
import { hasPattern, predictMatch } from "@/lib/kp/match-predict";
import { espnMatches } from "@/lib/odds/espn";
import { cardWindow, matchCard, patternOpen, withToss } from "@/lib/odds/espn-parse";
import { predictionsFor, resultOf, settlePrediction, unsettledPredictions } from "@/lib/odds/predictions";
import { recordedTosses } from "@/lib/odds/toss-store";
import { rateLimit } from "@/lib/rate-limit";

const HOUR_MS = 3_600_000;

/**
 * Called by the database every 5 minutes (pg_cron, see supabase/migrations/20261231000000_*).
 * 1. Records both prediction ways of every open league T20 match that lacks one, so a match nobody
 *    opened still gets them, made as they opened (the default rule 10 minutes after the toss, the
 *    pattern 15 minutes after it, when the match has a pattern).
 * 2. Settles finished matches, each way on its own: pass when its team won, fail when it lost.
 * It reads only public match data and writes only these records, so it needs no secret; a rate
 * limit keeps it cheap (odds are cached per match and a recorded match is not looked at again).
 */
export async function POST(request: Request) {
  await connection();
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!rateLimit(`naktick:${ip}`, 30, 10 * 60 * 1000).ok) return Response.json({ ok: false, error: "rate limited" }, { status: 429 });
  const now = Date.now();
  let recorded = 0;
  let settled = 0;
  try {
    const matches = (await espnMatches(now - 12 * HOUR_MS, now + 2 * HOUR_MS)).filter((m) => !m.international && m.format === "T20");
    const events = matches.map((m) => m.event);
    const [tosses, existing] = await Promise.all([recordedTosses(events), predictionsFor(events)]);
    for (const m of matches) {
      const have = existing[m.event] ?? {};
      const toss = tosses?.get(m.event) ?? null;
      const c = tosses ? withToss(matchCard(m), toss?.firstSeen ?? null) : matchCard(m);
      if (cardWindow(c, now) !== "open") continue;
      // Done when the default rule is recorded and the pattern way is recorded, not open yet, or has
      // no pattern for this match (it is looked at again until the toss turns it into a team).
      if (have.odds && (have.pattern || !patternOpen(c, now) || !hasPattern(m.startMs))) continue;
      // The toss comes from the record only: the web host cannot reach ESPN.
      const res = await predictMatch(m, c, toss, { fromBrowser: true, browserTossNote: null });
      if (!res.ok) continue;
      if (!have.odds && res.reading.rule.status === "pick") recorded++;
      if (!have.pattern && res.reading.pattern.status === "pick") recorded++;
    }
    for (const p of await unsettledPredictions()) {
      const list = await espnMatches(p.startMs - HOUR_MS, p.startMs + HOUR_MS).catch(() => []);
      const m = list.find((x) => x.event === p.event);
      if (!m || m.state !== "post") continue;
      await settlePrediction(p.event, p.source, m.winner ?? null, resultOf(p.pickTeam, m.winner ?? null));
      settled++;
    }
  } catch (err) {
    console.error("nakshatra tick failed", err instanceof Error ? err.message : err);
    return Response.json({ ok: false, recorded, settled }, { status: 500, headers: { "cache-control": "no-store" } });
  }
  return Response.json({ ok: true, recorded, settled }, { headers: { "cache-control": "no-store" } });
}
