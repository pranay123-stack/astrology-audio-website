"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Loader2, MoonStar, Radio, XCircle } from "lucide-react";
import { listMatches, matchResults, predictionAccuracy, type AccuracyByWay, type MatchRecords, type PredictionRecord } from "@/app/[lang]/nakshatra-dasha/actions";
import { browserList, dayRange, localDay, phaseOf, type Phase } from "@/components/kp/match-list";
import { withToss, type MatchCard } from "@/lib/odds/espn-parse";
import { MIN_ACCURACY_SAMPLE, periodRange } from "@/lib/kp/accuracy";
import { localePath } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";

const SHOWN = 6;
const WAYS = ["odds", "pattern"] as const;
const PHASE_ORDER: Record<Phase, number> = { live: 0, soon: 1, ended: 2 };

/**
 * The course's live match practice on the home page: today's league T20 matches (the visitor's own day) with their state and,
 * once over, whether each recorded prediction way (default rule, pattern) passed, plus each way's
 * recorded accuracy so far.
 * Never the prediction itself: that stays inside Nakshatra Dasha.
 */
export function AstroProLive() {
  const { lang, t } = useI18n();
  const h = t.home;
  const r = t.nakDasha.read;
  const locale = lang === "hi" ? "hi-IN" : "en-IN";
  const [matches, setMatches] = useState<MatchCard[] | null>(null);
  const [records, setRecords] = useState<Record<string, MatchRecords>>({});
  const [all, setAll] = useState<AccuracyByWay | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    let alive = true;
    const at = Date.now();
    const range = dayRange(localDay(at));
    (async () => {
      const res = await listMatches(range).catch(() => null);
      let cards: MatchCard[] = [];
      if (res?.ok) cards = res.matches;
      else if (res?.browser) {
        const fromBrowser = await browserList(range).catch(() => null);
        const tosses = res.tosses;
        if (fromBrowser) cards = tosses ? fromBrowser.map((m) => withToss(m, tosses[m.event] ?? null)) : fromBrowser;
      }
      if (!alive) return;
      setNow(Date.now());
      setMatches(cards);
      if (cards.length) setRecords(await matchResults(cards.map((m) => m.event)).catch(() => ({})));
    })();
    void predictionAccuracy(periodRange("all", new Date(at))).then((a) => alive && setAll(a)).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const shown = useMemo(
    () => (matches ? [...matches].sort((a, b) => PHASE_ORDER[phaseOf(a, now)] - PHASE_ORDER[phaseOf(b, now)] || a.startMs - b.startMs).slice(0, SHOWN) : []),
    [matches, now],
  );
  const clock = (ms: number) => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
  // Each way's record on its own. A percentage of a handful of results says nothing: a way shows one
  // only with enough results; until then, say they are being recorded.
  const stats = WAYS.map((w) => ({ way: w, o: all?.[w].overall })).filter(({ o }) => o && o.pass + o.fail >= MIN_ACCURACY_SAMPLE);
  const enough = stats.length > 0;
  const href = localePath(lang, "/nakshatra-dasha");
  const labels = { live: h.proLive, starts: h.proStarts, ended: h.proEnded, pass: r.pass, fail: r.fail };

  return (
    <section className="relative isolate overflow-hidden border-y border-gold/25 bg-gradient-to-b from-plum/50 via-night to-night py-12" aria-labelledby="astro-pro-heading" data-testid="home-astro-pro">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgb(252_196_25/0.12),transparent_60%)]" aria-hidden />
      <div className="container-page grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:items-center">
        <div className="min-w-0 space-y-4">
          <p className="eyebrow flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5" aria-hidden>
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
            </span>
            {h.proEyebrow}
          </p>
          <h2 id="astro-pro-heading" className="text-3xl font-semibold sm:text-4xl">{h.proTitle}</h2>
          <p className="text-ink/80">{h.proBody}</p>
          {all && !enough && (
            <p className="rounded-xl border border-gold/30 bg-black/30 px-4 py-2.5 text-sm text-ink/80" data-testid="home-astro-recording">
              {h.proRecording}
            </p>
          )}
          {enough && stats.length > 0 && (
            <ul className="flex flex-wrap gap-3" data-testid="home-astro-accuracy">
              {stats.map(({ way, o: ov }) => {
                const o = ov!;
                return (
                  <li key={way} className="rounded-xl border border-gold/30 bg-black/30 px-4 py-2.5" data-way={way}>
                    <span className="block text-[11px] font-semibold tracking-wide text-ink/70 uppercase">{t.nakDasha.ways[way]} · {h.proAll}</span>
                    <span className="block font-mono text-2xl font-bold text-gold-soft tabular-nums">{o.percent}%</span>
                    <span className="block text-xs text-muted">{h.proRecord(o.pass, o.pass + o.fail)}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <Link href={href} className="btn-gold px-6 py-3 text-base" data-testid="home-astro-cta">
            <MoonStar className="h-5 w-5" aria-hidden /> {h.proCta}
          </Link>
        </div>

        <div className="card min-w-0 p-4 sm:p-5">
          {matches === null ? (
            <p className="flex items-center gap-2 py-6 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {h.proLoading}
            </p>
          ) : shown.length === 0 ? (
            <p className="py-6 text-sm text-muted" data-testid="home-astro-none">{h.proNone}</p>
          ) : (
            <ul className="divide-y divide-line" data-testid="home-astro-matches">
              {shown.map((m) => {
                const phase = phaseOf(m, now);
                const rec = records[m.event];
                return (
                  <li key={m.event}>
                    <Link href={href} className="group flex items-center gap-3 py-3">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[11px] font-semibold tracking-wider text-gold uppercase">{m.leagueName}</span>
                        <span className="block truncate font-semibold group-hover:text-gold-soft">
                          {m.home} <span className="font-display text-gold-soft italic">{t.common.vs}</span> {m.away}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        {phase === "ended" && WAYS.some((w) => rec?.[w]?.result === "pass" || rec?.[w]?.result === "fail") ? (
                          WAYS.filter((w) => rec?.[w]?.result === "pass" || rec?.[w]?.result === "fail").map((w) => (
                            <Status key={w} way={t.nakDasha.waysShort[w]} phase={phase} result={rec![w]!.result} startsAt={clock(m.startMs)} labels={labels} />
                          ))
                        ) : (
                          <Status phase={phase} result={null} startsAt={clock(m.startMs)} labels={labels} />
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <Link href={href} className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-gold-soft hover:underline">
            {h.proCta} <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}

function Status({
  way,
  phase,
  result,
  startsAt,
  labels,
}: {
  /** Which prediction way the pass / fail is for. */
  way?: string;
  phase: Phase;
  result: PredictionRecord["result"];
  startsAt: string;
  labels: { live: string; starts: (time: string) => string; ended: string; pass: string; fail: string };
}) {
  const chip = "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap";
  if (phase === "ended" && result === "pass")
    return (
      <span className={`${chip} border-emerald-400/50 bg-emerald-500/15 text-emerald-200`} data-testid="home-astro-status" data-status="pass">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> {way ? `${way}: ` : ""}{labels.pass}
      </span>
    );
  if (phase === "ended" && result === "fail")
    return (
      <span className={`${chip} border-red-400/50 bg-red-500/15 text-red-200`} data-testid="home-astro-status" data-status="fail">
        <XCircle className="h-3.5 w-3.5" aria-hidden /> {way ? `${way}: ` : ""}{labels.fail}
      </span>
    );
  if (phase === "ended")
    return (
      <span className={`${chip} border-line bg-white/5 text-muted`} data-testid="home-astro-status" data-status="ended">
        {labels.ended}
      </span>
    );
  if (phase === "live")
    return (
      <span className={`${chip} border-emerald-400/50 bg-emerald-500/15 text-emerald-200`} data-testid="home-astro-status" data-status="live">
        <Radio className="h-3.5 w-3.5" aria-hidden /> {labels.live}
      </span>
    );
  return (
    <span className={`${chip} border-gold/30 bg-gold/10 text-gold-soft`} data-testid="home-astro-status" data-status="soon">
      {labels.starts(startsAt)}
    </span>
  );
}
