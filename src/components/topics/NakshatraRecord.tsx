import Link from "next/link";
import { connection } from "next/server";
import { CheckCircle2, MinusCircle, MoonStar, XCircle } from "lucide-react";
import { accuracyByWay, MIN_ACCURACY_SAMPLE } from "@/lib/kp/accuracy";
import type { PredictionSource } from "@/lib/kp/match-verdict";
import { settledBetween, type PredictionRecord } from "@/lib/odds/predictions";
import { formatDate } from "@/lib/dates";
import { getDict, localePath } from "@/lib/i18n";
import type { Locale } from "@/lib/types";

const SHOWN = 30;
const WAYS: readonly PredictionSource[] = ["odds", "pattern"];

/**
 * The Nakshatra Dasha record on the Prediction Records page: each prediction way's accuracy (the
 * default rule and the pattern, never mixed) overall and by league, and the latest settled
 * predictions (way, team predicted, winner, pass / fail). Never the dasha or the pattern itself.
 */
export async function NakshatraRecord({ lang }: { lang: Locale }) {
  const d = getDict(lang);
  const t = d.topics.predictionRecords;
  const r = d.nakDasha.read;
  // Read on every visit (never baked into the static page): results settle as matches finish.
  await connection();
  const records = (await settledBetween(Date.UTC(2026, 0, 1), Date.UTC(2100, 0, 1))).sort((a, b) => b.startMs - a.startMs);
  const byWay = accuracyByWay(records);
  // A way's percentages only once it has enough results to mean something; the rows are always shown.
  const ways = WAYS.filter((w) => byWay[w].overall.pass + byWay[w].overall.fail >= MIN_ACCURACY_SAMPLE);
  const enough = ways.length > 0;

  return (
    <section className="container-page py-10" aria-labelledby="nak-record-heading" data-testid="nak-record-section">
      <div className="card space-y-6 p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <p className="eyebrow flex items-center gap-2">
              <MoonStar className="h-4 w-4" aria-hidden /> {t.nakEyebrow}
            </p>
            <h2 id="nak-record-heading" className="text-3xl font-semibold">{t.nakTitle}</h2>
            <p className="text-ink/80">{t.nakIntro}</p>
          </div>
          {enough && (
            <div className="flex flex-wrap gap-3">
              {ways.map((w) => {
                const o = byWay[w].overall;
                return (
                  <div key={w} className="rounded-2xl border border-gold/40 bg-black/30 px-6 py-4 text-center" data-testid="nak-record-overall" data-way={w}>
                    <span className="block text-[11px] font-semibold tracking-wide text-ink/70 uppercase">{d.nakDasha.ways[w]}</span>
                    <span className="block font-mono text-4xl font-bold text-gold-soft tabular-nums">{o.percent}%</span>
                    <span className="block text-xs text-muted">{d.home.proRecord(o.pass, o.pass + o.fail)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {records.length === 0 ? (
          <p className="text-sm text-muted" data-testid="nak-record-none">{t.nakNone}</p>
        ) : (
          <>
            {!enough && (
              <p className="text-sm text-muted" data-testid="nak-record-recording">
                {d.home.proRecording}
              </p>
            )}
            {ways.map((w) => (
              <ul key={w} className="flex flex-wrap gap-2" aria-label={`${d.nakDasha.ways[w]} · ${r.leagueCol}`}>
                {byWay[w].leagues.map((l) => (
                  <li key={l.league} className="chip border border-line bg-white/5 py-1 text-ink/85 normal-case">
                    {d.nakDasha.waysShort[w]} · {l.league}: <strong className="ml-1 text-gold-soft">{l.percent}%</strong>
                    <span className="ml-1 text-muted">({l.pass}/{l.pass + l.fail})</span>
                  </li>
                ))}
              </ul>
            ))}
            <div>
              <h3 className="mb-3 text-lg font-semibold">{t.nakRecent}</h3>
              {/* Phones: one card per prediction. */}
              <ul className="space-y-3 sm:hidden" data-testid="nak-record-list">
                {records.slice(0, SHOWN).map((p) => (
                  <li key={`${p.event}:${p.source}`} className="rounded-xl border border-line bg-white/5 p-3 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block text-[11px] font-semibold tracking-wider text-gold uppercase">
                          {p.leagueName} · {formatDate(new Date(p.startMs).toISOString(), lang)} · {d.nakDasha.waysShort[p.source]}
                        </span>
                        <span className="font-semibold">
                          {p.home} <span className="font-display text-gold-soft italic">{d.common.vs}</span> {p.away}
                        </span>
                      </span>
                      <ResultChip result={p.result} labels={{ pass: r.pass, fail: r.fail, none: r.noResult }} />
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <dt className="text-muted">{t.nakPick}</dt>
                        <dd className="font-semibold">{p.pickTeam}</dd>
                      </div>
                      <div>
                        <dt className="text-muted">{t.nakWinner}</dt>
                        <dd>{p.winner ?? "—"}</dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full min-w-[40rem] text-left text-sm" data-testid="nak-record-table">
                  <thead className="text-xs tracking-wide text-muted uppercase">
                    <tr className="border-b border-line">
                      <th className="py-2 pr-3 font-semibold">{t.nakDate}</th>
                      <th className="py-2 pr-3 font-semibold">{t.nakMatch}</th>
                      <th className="py-2 pr-3 font-semibold">{t.nakWay}</th>
                      <th className="py-2 pr-3 font-semibold">{t.nakPick}</th>
                      <th className="py-2 pr-3 font-semibold">{t.nakWinner}</th>
                      <th className="py-2 font-semibold">{t.nakResult}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {records.slice(0, SHOWN).map((p) => (
                      <tr key={`${p.event}:${p.source}`} data-testid="nak-record-row" data-way={p.source}>
                        <td className="py-2.5 pr-3 whitespace-nowrap text-muted">{formatDate(new Date(p.startMs).toISOString(), lang)}</td>
                        <td className="py-2.5 pr-3">
                          <span className="block text-[11px] font-semibold tracking-wider text-gold uppercase">{p.leagueName}</span>
                          <span className="font-semibold">
                            {p.home} <span className="font-display text-gold-soft italic">{d.common.vs}</span> {p.away}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">{d.nakDasha.ways[p.source]}</td>
                        <td className="py-2.5 pr-3 font-semibold">{p.pickTeam}</td>
                        <td className="py-2.5 pr-3">{p.winner ?? "—"}</td>
                        <td className="py-2.5">
                          <ResultChip result={p.result} labels={{ pass: r.pass, fail: r.fail, none: r.noResult }} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
        <Link href={localePath(lang, "/nakshatra-dasha")} className="btn-gold self-start" data-testid="nak-record-cta">
          <MoonStar className="h-4 w-4" aria-hidden /> {t.nakCta}
        </Link>
      </div>
    </section>
  );
}

export function ResultChip({ result, labels }: { result: PredictionRecord["result"]; labels: { pass: string; fail: string; none: string } }) {
  const chip = "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap";
  if (result === "pass")
    return (
      <span className={`${chip} border-emerald-400/50 bg-emerald-500/15 text-emerald-200`}>
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> {labels.pass}
      </span>
    );
  if (result === "fail")
    return (
      <span className={`${chip} border-red-400/50 bg-red-500/15 text-red-200`}>
        <XCircle className="h-3.5 w-3.5" aria-hidden /> {labels.fail}
      </span>
    );
  return (
    <span className={`${chip} border-line bg-white/5 text-muted`}>
      <MinusCircle className="h-3.5 w-3.5" aria-hidden /> {labels.none}
    </span>
  );
}
