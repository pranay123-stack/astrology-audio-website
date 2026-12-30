"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Loader2, MoonStar, Radio, RefreshCw, ShieldCheck, TrendingDown, Trophy } from "lucide-react";
import { listMatches, readMatch, type AdminDetail, type BrowserMatchInput, type ListResponse, type MatchReading, type MatchResponse } from "@/app/[lang]/nakshatra-dasha/actions";
import { espnDates, espnFixtures, ESPN_HEADER_URL, ESPN_SUMMARY_URL, matchCard, playableMatches, type MatchCard } from "@/lib/odds/espn-parse";
import { ToolAccessBar, useToolAccess } from "./ToolAccess";
import { NAKSHATRA_NAMES, PLANET_NAMES } from "@/components/kp/names";
import { DASHA_YEARS, nakshatraDashaTree, type DashaLord, type DashaPeriod } from "@/lib/kp/lords";
import type { BatCall } from "@/lib/kp/match-patterns";
import type { Side } from "@/lib/kp/match-verdict";
import { useI18n } from "@/lib/i18n/client";

/** Dasha → antar → pratyantar → sookshma (administrator's table). */
const LEVELS = 4;
const HOUR_MS = 3_600_000;

/** Grid of a period row: arrow, lords, times, length, match pattern (one column under 640px). */
const ROW_GRID = "grid-cols-[1rem_1fr] sm:grid-cols-[1rem_minmax(9rem,1fr)_2fr_auto_8.5rem]";

const CALL_STYLE: Record<BatCall, string> = {
  bat2Win: "border-emerald-400/50 bg-emerald-500/15 text-emerald-200",
  bat2: "border-emerald-400/30 bg-emerald-500/10 text-emerald-100",
  bat1: "border-sky-400/40 bg-sky-500/10 text-sky-100",
  none: "border-line bg-white/5 text-muted",
};

function PatternChip({ call, label }: { call: BatCall | null; label: (c: BatCall) => string }) {
  if (!call) return <span className="text-muted" aria-hidden>—</span>;
  return (
    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${CALL_STYLE[call]}`} data-testid="nak-pattern" data-call={call}>
      {label(call)}
    </span>
  );
}

/** Only the periods (at every level) that run during the match, cut to the match. */
function duringMatch(periods: DashaPeriod[], from: number, to: number): DashaPeriod[] {
  return periods
    .filter((p) => p.start < to && p.end > from)
    .map((p) => ({ ...p, start: Math.max(p.start, from), end: Math.min(p.end, to), children: p.children ? duringMatch(p.children, from, to) : undefined }));
}

/** "2026-12-30" for a moment in the visitor's own time zone. */
function localDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The start and end of a local day ("2026-12-30"), in UTC milliseconds. */
function dayRange(day: string): { from: number; to: number } {
  const [y, m, d] = day.split("-").map(Number);
  return { from: new Date(y, m - 1, d).getTime(), to: new Date(y, m - 1, d + 1).getTime() };
}

const keyOf = (m: Pick<MatchCard, "league" | "event">) => `${m.league}:${m.event}`;

async function getEspn(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * The day's matches read by the browser straight from ESPN, for when the server cannot reach it
 * (ESPN answers browsers from anywhere). The prediction itself is still worked out on the server.
 */
async function browserList(range: { from: number; to: number }): Promise<MatchCard[]> {
  const lists = await Promise.all(espnDates(range.from, range.to).map((d) => getEspn(ESPN_HEADER_URL(d)).catch(() => null)));
  if (lists.every((j) => j === null)) throw new Error("ESPN unavailable");
  return playableMatches(lists.flatMap((j) => (j ? espnFixtures(j) : [])), range.from, range.to, Date.now()).map(matchCard);
}

/** ESPN's toss note for a match, read by the browser (null before the toss). */
async function browserTossNote(m: MatchCard): Promise<string | null> {
  const json = (await getEspn(ESPN_SUMMARY_URL(m.league, m.event)).catch(() => null)) as { notes?: { type?: string; text?: string }[] } | null;
  return json?.notes?.find((x) => x.type === "toss")?.text ?? null;
}

type Phase = "live" | "soon" | "ended";
/** Live: from the toss to the end; soon: before the toss; ended: over. */
function phaseOf(m: MatchCard, now: number): Phase {
  if (m.state === "post" || now >= m.endsAt) return "ended";
  if (m.state === "in" || now >= m.startMs - 30 * 60_000) return "live";
  return "soon";
}

export function NakshatraDashaApp() {
  const { lang, t } = useI18n();
  const n = t.nakDasha;
  const r = n.read;
  const locale = lang === "hi" ? "hi-IN" : "en-IN";
  /** The visitor's time zone and day are known only in the browser (set after the first render). */
  const [zone, setZone] = useState<string | null>(null);
  const [day, setDay] = useState("");
  const [now, setNow] = useState(0);
  const [list, setList] = useState<ListResponse | null>(null);
  /** True when the list came from the browser because the server could not reach ESPN. */
  const [viaBrowser, setViaBrowser] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, { reading: MatchReading; admin: AdminDetail | null }>>({});
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [access, setAccess] = useToolAccess("nak");
  const detailRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async (d: string) => {
    setLoading(true);
    const range = dayRange(d);
    const res: ListResponse = await listMatches(range).catch(() => ({ ok: false, browser: true, error: "Today's matches could not be loaded. Please try again in a minute." }));
    if (!res.ok && res.browser) {
      const matches = await browserList(range).catch(() => null);
      if (matches) {
        if (res.detail) console.warn("Server could not reach ESPN:", res.detail);
        setViaBrowser(true);
        setList({ ok: true, matches, admin: !!res.admin, now: Date.now() });
        setLoading(false);
        return;
      }
    }
    setViaBrowser(false);
    setList(res);
    setLoading(false);
  }, []);

  useEffect(() => {
    const today = localDay(Date.now());
    // Browser-only values, read once after the first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    setDay(today);
    setNow(Date.now());
    void load(today);
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(tick);
  }, [load]);

  const clock = (ms: number) => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
  const when = useCallback(
    (ms: number) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(new Date(ms)),
    [locale],
  );
  const shortDay = (ms: number) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(new Date(ms));
  const dayTitle = (d: string) => (d ? new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" }).format(new Date(dayRange(d).from)) : "");
  const planet = (k: string) => PLANET_NAMES[lang][k] ?? k;
  const callLabel = (c: BatCall) => n.pattern.calls[c];

  const isAdmin = list?.ok ? list.admin : false;
  const matches = useMemo(() => {
    if (!list?.ok) return [];
    const order: Record<Phase, number> = { live: 0, soon: 1, ended: 2 };
    return [...list.matches].sort((a, b) => order[phaseOf(a, now)] - order[phaseOf(b, now)] || a.startMs - b.startMs);
  }, [list, now]);

  const show = async (m: MatchCard) => {
    const key = keyOf(m);
    setError(null);
    setSelected(key);
    if (results[key]) {
      requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      return;
    }
    setBusy(key);
    let browser: BrowserMatchInput | undefined;
    if (viaBrowser) {
      browser = {
        league: m.league,
        event: m.event,
        leagueName: m.leagueName,
        home: m.home,
        away: m.away,
        startMs: m.startMs,
        format: m.format,
        international: m.international,
        state: m.state,
        tossNote: await browserTossNote(m),
      };
    }
    const res: MatchResponse = await readMatch({ league: m.league, event: m.event, startMs: m.startMs, browser }).catch(() => ({ ok: false, error: r.failed }));
    setBusy(null);
    if (res.access) setAccess(res.access);
    if (!res.ok) {
      if (res.locked) {
        setError(n.lockedShow);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (res.closed) setError(res.closed === "early" && res.opensAt ? r.opensAt(clock(res.opensAt)) : r.ended);
      else setError(res.error);
      return;
    }
    setResults((prev) => ({ ...prev, [key]: { reading: res.reading, admin: res.admin } }));
    setOpen(new Set());
    requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const shiftDay = (by: number) => {
    const { from } = dayRange(day);
    const next = localDay(from + by * 24 * HOUR_MS + 2 * HOUR_MS);
    setDay(next);
    setSelected(null);
    void load(next);
  };

  const current = selected ? results[selected] : undefined;
  const teamName = (s: Side) => (current ? current.reading.teams[s - 1] : "");

  return (
    <div className="space-y-8">
      <ToolAccessBar access={access} />

      <section className="card space-y-5 p-5 sm:p-6" aria-labelledby="nak-matches-title" data-testid="nak-matches">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold-soft"><Radio className="h-5 w-5" aria-hidden /></span>
            <div>
              <h2 id="nak-matches-title" className="text-xl font-semibold">{r.listTitle}</h2>
              <p className="text-sm text-muted" data-testid="nak-day">
                {dayTitle(day)}
                {zone && <span> · {r.timesIn(zone)}</span>}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <>
                <button type="button" className="btn-ghost" onClick={() => shiftDay(-1)} aria-label={r.prevDay}><ChevronLeft className="h-4 w-4" aria-hidden /></button>
                <input
                  type="date"
                  className="input w-auto"
                  aria-label={r.pickDay}
                  value={day}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    setDay(e.target.value);
                    setSelected(null);
                    void load(e.target.value);
                  }}
                />
                <button type="button" className="btn-ghost" onClick={() => shiftDay(1)} aria-label={r.nextDay}><ChevronRight className="h-4 w-4" aria-hidden /></button>
              </>
            )}
            <button type="button" className="btn-ghost" disabled={loading || !day} onClick={() => day && load(day)} data-testid="nak-refresh">
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden /> {r.refresh}
            </button>
          </div>
        </div>
        <p className="text-xs text-muted">{r.window}</p>

        {!list && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {r.loadingList}</p>}
        {list && !list.ok && <p role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm">{list.error}</p>}
        {list?.ok && matches.length === 0 && <p className="text-sm text-muted" data-testid="nak-no-matches">{r.noMatches}</p>}

        {matches.length > 0 && (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {matches.map((m) => {
              const key = keyOf(m);
              const phase = phaseOf(m, now);
              const canShow = isAdmin || (phase !== "ended" && now >= m.opensAt);
              return (
                <li
                  key={key}
                  className={`flex flex-col gap-3 rounded-2xl border p-4 transition ${selected === key ? "border-gold bg-gold/10" : "border-line bg-white/5"} ${phase === "ended" ? "opacity-70" : ""}`}
                  data-testid="nak-match"
                  data-phase={phase}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-muted">{m.leagueName}</p>
                    <span
                      className={`chip shrink-0 ${phase === "live" ? "bg-emerald-500/20 text-emerald-200" : phase === "soon" ? "bg-sky-500/15 text-sky-100" : "bg-white/10 text-muted"}`}
                      data-testid="nak-match-phase"
                    >
                      {r.phases[phase]}
                    </span>
                  </div>
                  <p className="text-lg leading-snug font-semibold" data-testid="nak-match-teams">
                    {m.home} <span className="text-sm font-normal text-muted">{r.vs}</span> {m.away}
                  </p>
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold tabular-nums text-gold-soft" data-testid="nak-match-start">
                      {localDay(m.startMs) !== day && <span className="mr-1">{shortDay(m.startMs)},</span>}
                      {clock(m.startMs)}
                    </span>
                    <span className="chip bg-white/10">{m.format === "T20" ? "T20" : r.oneDay}</span>
                    <span className="chip bg-white/10">{m.international ? r.international : r.league}</span>
                  </p>
                  <div className="mt-auto">
                    {canShow ? (
                      <button type="button" className="btn-gold w-full justify-center" disabled={busy !== null} onClick={() => show(m)} data-testid="nak-show">
                        {busy === key ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} {n.show}
                      </button>
                    ) : (
                      <p className="rounded-xl border border-line px-3 py-2 text-center text-sm text-muted" data-testid="nak-closed">
                        {phase === "ended" || now >= m.endsAt ? r.endedShort : r.opensShort(clock(m.opensAt))}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {error && <p role="alert" data-testid="nak-error" className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm">{error}</p>}

      <div ref={detailRef} className="scroll-mt-24 space-y-8">
        {current && <ResultCard reading={current.reading} teamName={teamName} when={when} clock={clock} callLabel={callLabel} />}
        {current?.admin && (
          <AdminDasha reading={current.reading} admin={current.admin} open={open} setOpen={setOpen} when={when} planet={planet} callLabel={callLabel} />
        )}
      </div>

      <section className="card space-y-2 p-5 text-sm text-ink/85">
        <h2 className="text-xl font-semibold text-ink">{n.howTitle}</h2>
        {n.how.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </section>
    </div>
  );
}

/** What every visitor sees: the favoured team and the two readings behind it. */
function ResultCard({
  reading,
  teamName,
  when,
  clock,
  callLabel,
}: {
  reading: MatchReading;
  teamName: (s: Side) => string;
  when: (ms: number) => string;
  clock: (ms: number) => string;
  callLabel: (c: BatCall) => string;
}) {
  const { t } = useI18n();
  const n = t.nakDasha;
  const r = n.read;
  const { verdict, market } = reading;
  const fav = reading.favourite;
  const headline =
    verdict.side !== null ? (
      <p className="text-3xl font-semibold text-gold-soft sm:text-4xl" data-testid="nak-favoured" data-side={verdict.side}>{teamName(verdict.side)}</p>
    ) : (
      <p className="text-2xl font-semibold" data-testid="nak-favoured" data-side="">{verdict.agreement === "split" ? r.splitTitle : r.noCall}</p>
    );
  const agreementText =
    verdict.agreement === "both"
      ? r.agreement.both
      : verdict.agreement === "pattern"
        ? r.agreement.pattern
        : verdict.agreement === "rule"
          ? r.agreement.rule
          : verdict.agreement === "split"
            ? r.agreement.split(teamName(verdict.patternSide!), teamName(verdict.ruleSide!))
            : r.agreement.none;

  let marketLine: string;
  if (market.status === "found" && market.prices && fav !== null)
    marketLine = r.marketFavourite(teamName(fav), market.prices[0].toFixed(2), market.prices[1].toFixed(2), market.books, clock(market.checkedAt));
  else if (market.status === "found" && reading.international) marketLine = r.foundAs(market.sportTitle, market.names[0], market.names[1]);
  else if (market.status === "found") marketLine = r.marketNoPrices;
  else marketLine = r.market[market.status];

  let ruleLine: string | null = null;
  if (reading.international === true) ruleLine = r.intlNoRule;
  else if (fav !== null && reading.international === false) ruleLine = r.favouriteRule(teamName(fav), teamName(fav === 1 ? 2 : 1));

  return (
    <section className="card overflow-hidden" aria-labelledby="nak-result" data-testid="nak-result" data-agreement={verdict.agreement}>
      <div className="space-y-3 border-b border-line bg-gold/5 p-5 sm:p-6">
        <p className="text-xs text-muted">{reading.leagueName} · {reading.format === "T20" ? "T20" : r.oneDay}</p>
        <h2 id="nak-result" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-lg font-semibold" data-testid="nak-teams">
          <span>{reading.teams[0]}</span>
          <span className="text-sm font-normal text-muted">{r.vs}</span>
          <span>{reading.teams[1]}</span>
        </h2>
        <p className="text-sm" data-testid="nak-match-span">
          <span className="text-muted">{n.matchTime}:</span> <span className="font-semibold tabular-nums text-gold-soft">{when(reading.at)} — {when(reading.at + reading.hours * HOUR_MS)}</span>
          <span className="text-muted" data-testid="nak-bat-first"> · {reading.batFirst !== null ? r.batsFirst(teamName(reading.batFirst)) : r.tossPending}</span>
        </p>
        <div className="flex items-center gap-4 pt-1">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gold/15 text-gold-soft"><Trophy className="h-7 w-7" aria-hidden /></span>
          <div className="min-w-0">
            <p className="text-xs tracking-wide text-muted uppercase">{r.favoured}</p>
            {headline}
          </div>
        </div>
        <p className="text-sm text-ink/85" data-testid="nak-agreement">{agreementText}</p>
      </div>
      <dl className="grid gap-px bg-line sm:grid-cols-2">
        <div className="space-y-2 bg-navy p-5" data-testid="nak-signal-pattern">
          <dt className="flex items-center gap-2 text-sm font-semibold"><MoonStar className="h-4 w-4 text-gold-soft" aria-hidden /> {r.patternTitle}</dt>
          <dd className="space-y-2 text-sm">
            {reading.call && reading.call !== "none" ? (
              <>
                <PatternChip call={reading.call} label={callLabel} />
                <p>{verdict.patternSide !== null ? r.patternSide(teamName(verdict.patternSide)) : r.patternNeedsToss}</p>
              </>
            ) : (
              <p className="text-muted">{reading.call === "none" ? r.patternNone : r.noPattern}</p>
            )}
            <p className="text-xs text-muted" data-testid="nak-toss-line">
              {reading.toss.status === "found" ? (reading.toss.text ? r.toss.found(reading.toss.text) : r.toss.notYet) : r.toss.error}
            </p>
          </dd>
        </div>
        <div className="space-y-2 bg-navy p-5" data-testid="nak-signal-market">
          <dt className="flex items-center gap-2 text-sm font-semibold"><TrendingDown className="h-4 w-4 text-gold-soft" aria-hidden /> {r.marketTitle}</dt>
          <dd className="space-y-2 text-sm">
            <p data-testid="nak-market-line">{marketLine}</p>
            {ruleLine && <p className="text-ink/85" data-testid="nak-rule-line">{ruleLine}</p>}
          </dd>
        </div>
      </dl>
      <p className="border-t border-line px-5 py-3 text-xs text-muted">{r.disclaimer}</p>
    </section>
  );
}

/** The administrator's full view: the nakshatra(s) of the match and every period during it. */
function AdminDasha({
  reading,
  admin,
  open,
  setOpen,
  when,
  planet,
  callLabel,
}: {
  reading: MatchReading;
  admin: AdminDetail;
  open: Set<string>;
  setOpen: React.Dispatch<React.SetStateAction<Set<string>>>;
  when: (ms: number) => string;
  planet: (k: string) => string;
  callLabel: (c: BatCall) => string;
}) {
  const { lang, t } = useI18n();
  const n = t.nakDasha;
  const at = reading.at;
  const matchEnd = at + reading.hours * HOUR_MS;
  const sections = useMemo(
    () =>
      admin.windows.map((w) => {
        const full = nakshatraDashaTree(w.lord, w.start, w.end, LEVELS);
        return { w, full, shown: duringMatch(full, at, matchEnd) };
      }),
    [admin, at, matchEnd],
  );
  const win = admin.windows[0];
  const runningMain = sections[0]?.full.find((p) => p.start <= at && at < p.end);
  const slotOf = (path: string[], tree: DashaPeriod[]) => {
    if (path.length !== 2) return null;
    const g = tree.findIndex((p) => p.lord === path[0]);
    const c = tree[g]?.children?.findIndex((p) => p.lord === path[1]) ?? -1;
    return g < 0 || c < 0 ? null : g * 9 + c + 1;
  };
  const duration = (ms: number) => {
    const s = Math.round(ms / 1000);
    return n.duration(Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60);
  };
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const row = (p: DashaPeriod, id: string, path: string[], depth: number, full: DashaPeriod[], nak: DashaLord) => {
    const call = depth === 0 ? (admin.calls[`${nak}-${p.lord}`] ?? null) : null;
    const expandable = !!p.children?.length;
    const expanded = open.has(id);
    const running = p.start <= at && at < p.end;
    return (
      <Fragment key={id}>
        <li>
          <button
            type="button"
            onClick={() => expandable && toggle(id)}
            className={`grid w-full ${ROW_GRID} items-start gap-2 rounded-lg px-3 py-2 text-left text-sm sm:items-center ${running ? "bg-gold/15 text-gold-soft" : "hover:bg-white/5"}`}
            style={{ paddingLeft: `${0.75 + depth * 1.25}rem` }}
            aria-expanded={expandable ? expanded : undefined}
            data-testid="nak-row"
            data-path={path.join("-")}
          >
            {expandable ? (expanded ? <ChevronDown className="mt-0.5 h-4 w-4 sm:mt-0" aria-hidden /> : <ChevronRight className="mt-0.5 h-4 w-4 sm:mt-0" aria-hidden />) : <span />}
            <span className="font-semibold">
              {slotOf(path, full) !== null && <span className="mr-2 inline-block w-6 text-right text-xs font-normal tabular-nums text-muted">{slotOf(path, full)}.</span>}
              {[nak, ...path].map(planet).join(" - ")}
              {depth === 0 && <span className="ml-2 text-xs font-normal text-muted">({n.years(DASHA_YEARS[p.lord])})</span>}
            </span>
            <span className="col-start-2 text-xs tabular-nums text-ink/85 sm:col-start-auto sm:text-sm">{when(p.start)} — {when(p.end)}</span>
            <span className="col-start-2 flex items-center gap-2 text-xs tabular-nums text-muted sm:col-start-auto sm:justify-end">
              {duration(p.end - p.start)}
              {running && <span className="chip bg-gold/20 text-gold-soft">{n.running}</span>}
            </span>
            {call ? (
              <span className="col-start-2 sm:col-start-auto"><PatternChip call={call} label={callLabel} /></span>
            ) : (
              <span className="hidden text-muted sm:block" aria-hidden>{depth === 0 ? "—" : ""}</span>
            )}
          </button>
        </li>
        {expandable && expanded && p.children!.map((c) => row(c, `${id}-${c.lord}`, [...path, c.lord], depth + 1, full, nak))}
      </Fragment>
    );
  };

  return (
    <section className="card space-y-4 p-5" aria-labelledby="nak-dasha" data-testid="nak-admin">
      <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-gold-soft uppercase"><ShieldCheck className="h-4 w-4" aria-hidden /> {n.read.adminOnly}</p>
      <div className="flex flex-wrap items-center gap-3" data-testid="nak-window">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold-soft"><MoonStar className="h-6 w-6" aria-hidden /></span>
        <div className="min-w-0">
          <p className="text-xs text-muted">{n.moonIn}</p>
          <h2 id="nak-dasha" className="text-2xl font-semibold" data-testid="nak-name">
            {NAKSHATRA_NAMES[lang][win.index]} <span className="text-gold-soft">· {planet(win.lord)}</span>
          </h2>
        </div>
      </div>
      {runningMain && (
        <p className="flex flex-wrap items-center gap-2 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm" data-testid="nak-running-pattern">
          <span className="text-muted">{n.pattern.atTime}:</span>
          <span className="font-semibold">{planet(win.lord)} - {planet(runningMain.lord)}</span>
          <PatternChip call={reading.call} label={callLabel} />
        </p>
      )}
      {admin.windows[1] && (
        <p className="rounded-xl border border-sky-400/30 bg-sky-500/10 px-4 py-3 text-sm" data-testid="nak-change">
          {n.changes(NAKSHATRA_NAMES[lang][admin.windows[1].index], planet(admin.windows[1].lord), when(admin.windows[1].start))}
        </p>
      )}
      <div data-testid="nak-dasha">
        <h3 className="text-xl font-semibold">{n.breakdown}</h3>
        <p className="mt-1 mb-3 text-sm text-muted">{n.breakdownHint}</p>
        <div className={`hidden ${ROW_GRID} gap-2 border-b border-line px-3 pb-2 text-xs font-semibold tracking-wide text-muted uppercase sm:grid`} aria-hidden>
          <span />
          <span>{n.pattern.period}</span>
          <span>{n.pattern.time}</span>
          <span className="text-right">{n.pattern.length}</span>
          <span>{n.pattern.column}</span>
        </div>
        {sections.map(({ w, full, shown }, wi) => (
          <div key={w.start} data-testid="nak-section">
            {sections.length > 1 && (
              <h4 className="mt-4 mb-1 px-3 text-sm font-semibold text-gold-soft">{n.moonIn} {NAKSHATRA_NAMES[lang][w.index]} · {planet(w.lord)}</h4>
            )}
            <ul className="space-y-0.5">{shown.map((p) => row(p, `${wi}:${p.lord}`, [p.lord], 0, full, w.lord))}</ul>
          </div>
        ))}
      </div>
    </section>
  );
}
