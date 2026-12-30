"use client";

import { Fragment, useEffect, useMemo, useState, useTransition } from "react";
import { ChevronDown, ChevronRight, Clock, MoonStar, ShieldCheck, Swords, TrendingDown, Trophy } from "lucide-react";
import { readMatch, type AdminDetail, type MatchInput, type MatchReading } from "@/app/[lang]/nakshatra-dasha/actions";
import { ToolAccessBar, useToolAccess } from "./ToolAccess";
import { NAKSHATRA_NAMES, PLANET_NAMES } from "@/components/kp/names";
import { DASHA_YEARS, nakshatraDashaTree, type DashaLord, type DashaPeriod } from "@/lib/kp/lords";
import { MATCH_HOURS, type BatCall, type MatchHours } from "@/lib/kp/match-patterns";
import type { Side } from "@/lib/kp/match-verdict";
import { localToUtc } from "@/lib/kp/time";
import { useI18n } from "@/lib/i18n/client";

/** Times are entered and shown in Indian time, as the astrologer works in IST. */
const ZONE = "Asia/Kolkata";
/** Dasha → antar → pratyantar → sookshma (administrator's table). */
const LEVELS = 4;
const HOUR_MS = 3_600_000;

/** "2026-11-10" and "12:51:00" for a moment, in IST. */
function istParts(utcMs: number): { date: string; time: string } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(utcMs))
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:${p.second}` };
}

function istToUtc(date: string, time: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(time);
  if (!d || !t) return null;
  return localToUtc({ year: +d[1], month: +d[2], day: +d[3], hour: +t[1], minute: +t[2], second: +(t[3] ?? 0) }, ZONE).utcMs;
}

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

type FavouriteChoice = "auto" | Side;
type KindChoice = "auto" | "league" | "intl";

export function NakshatraDashaApp() {
  const { lang, t } = useI18n();
  const n = t.nakDasha;
  const r = n.read;
  const [team1, setTeam1] = useState("");
  const [team2, setTeam2] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [hours, setHours] = useState<MatchHours>(MATCH_HOURS[0]);
  const [batFirst, setBatFirst] = useState<Side>(1);
  const [favourite, setFavourite] = useState<FavouriteChoice>("auto");
  const [kind, setKind] = useState<KindChoice>("auto");
  const [reading, setReading] = useState<MatchReading | null>(null);
  const [admin, setAdmin] = useState<AdminDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [access, setAccess] = useToolAccess("nak");

  const run = (input: MatchInput) =>
    startTransition(async () => {
      setError(null);
      const res = await readMatch(input);
      if (res.access) setAccess(res.access);
      if (!res.ok) {
        if (res.locked) {
          // Out of free tries: clear the old match so it is not taken for this one, and say why.
          setReading(null);
          setAdmin(null);
          setError(n.lockedShow);
          window.scrollTo({ top: 0, behavior: "smooth" });
        } else setError(res.error);
        return;
      }
      setReading(res.reading);
      setAdmin(res.admin);
      setOpen(new Set());
      try {
        const parts = istParts(input.at);
        const url = new URL(window.location.href);
        url.search = "";
        url.searchParams.set("a", input.team1);
        url.searchParams.set("b", input.team2);
        url.searchParams.set("t", `${parts.date}T${parts.time}`);
        url.searchParams.set("len", String(input.hours));
        url.searchParams.set("bat", String(input.batFirst));
        window.history.replaceState(null, "", url);
      } catch {}
    });

  // A shared link (?a=…&b=…&t=2026-11-10T12:51:00&len=4&bat=1, IST) reads that match; otherwise
  // the form opens on the present moment.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const [d, tm] = q.get("t")?.split("T") ?? [];
    const len = Number(q.get("len"));
    const h = (MATCH_HOURS as readonly number[]).includes(len) ? (len as MatchHours) : MATCH_HOURS[0];
    const bat: Side = q.get("bat") === "2" ? 2 : 1;
    const a = q.get("a")?.trim() ?? "";
    const b = q.get("b")?.trim() ?? "";
    const at = (d && tm && istToUtc(d, tm)) || null;
    const parts = istParts(at ?? Date.now());
    startTransition(() => {
      setDate(parts.date);
      setTime(parts.time);
      setHours(h);
      setBatFirst(bat);
      setTeam1(a);
      setTeam2(b);
    });
    if (at && a && b) run({ at, hours: h, team1: a, team2: b, batFirst: bat, favourite: "auto", kind: "auto" });
    // Once, on opening the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const at = istToUtc(date, time || "00:00:00");
    if (at === null || !team1.trim() || !team2.trim()) return setError(n.badInput);
    run({ at, hours, team1: team1.trim(), team2: team2.trim(), batFirst, favourite, kind });
  };

  const fmt = useMemo(
    () => new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", { timeZone: ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }),
    [lang],
  );
  const when = (ms: number) => fmt.format(new Date(ms));
  const clock = (ms: number) => new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
  const planet = (k: string) => PLANET_NAMES[lang][k] ?? k;
  const callLabel = (c: BatCall) => n.pattern.calls[c];
  const teamName = (s: Side) => (reading ? reading.teams[s - 1] : s === 1 ? team1 || r.team1 : team2 || r.team2);

  return (
    <div className="space-y-8">
      <ToolAccessBar access={access} freeHint={t.toolAccess.nowFree} />

      <form onSubmit={submit} className="card space-y-5 p-5 sm:p-6" data-testid="nak-form">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold-soft"><Swords className="h-5 w-5" aria-hidden /></span>
          <div>
            <h2 className="text-xl font-semibold">{r.formTitle}</h2>
            <p className="text-sm text-muted">{r.formHint}</p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
          <div>
            <label htmlFor="nak-team1" className="label">{r.team1}</label>
            <input id="nak-team1" required maxLength={60} className="input" placeholder={r.team1Placeholder} value={team1} onChange={(e) => setTeam1(e.target.value)} />
          </div>
          <span className="hidden pb-3 text-sm font-semibold text-muted sm:block">{r.vs}</span>
          <div>
            <label htmlFor="nak-team2" className="label">{r.team2}</label>
            <input id="nak-team2" required maxLength={60} className="input" placeholder={r.team2Placeholder} value={team2} onChange={(e) => setTeam2(e.target.value)} />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="nak-date" className="label">{n.date}</label>
            <input id="nak-date" type="date" required className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label htmlFor="nak-time" className="label">{n.time}</label>
            <div className="flex gap-2">
              <input id="nak-time" type="time" step={1} className="input" value={time} onChange={(e) => setTime(e.target.value)} />
              <button
                type="button"
                className="btn-ghost shrink-0"
                title={n.now}
                onClick={() => {
                  const p = istParts(Date.now());
                  setDate(p.date);
                  setTime(p.time);
                }}
              >
                <Clock className="h-4 w-4" aria-hidden /> {n.now}
              </button>
            </div>
          </div>
          <div>
            <label htmlFor="nak-len" className="label">{n.matchLength}</label>
            <select id="nak-len" className="input" value={hours} onChange={(e) => setHours(Number(e.target.value) as MatchHours)}>
              {MATCH_HOURS.map((h) => (
                <option key={h} value={h}>{n.lengths[h]}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="nak-bat" className="label">{r.batFirst}</label>
            <select id="nak-bat" className="input" value={batFirst} onChange={(e) => setBatFirst(Number(e.target.value) as Side)}>
              <option value={1}>{team1 || r.team1}</option>
              <option value={2}>{team2 || r.team2}</option>
            </select>
          </div>
          <div>
            <label htmlFor="nak-fav" className="label">{r.favouriteLabel}</label>
            <select id="nak-fav" className="input" value={favourite} onChange={(e) => setFavourite(e.target.value === "auto" ? "auto" : (Number(e.target.value) as Side))}>
              <option value="auto">{r.favouriteAuto}</option>
              <option value={1}>{team1 || r.team1}</option>
              <option value={2}>{team2 || r.team2}</option>
            </select>
          </div>
          <div>
            <label htmlFor="nak-kind" className="label">{r.kindLabel}</label>
            <select id="nak-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value as KindChoice)}>
              <option value="auto">{r.kinds.auto}</option>
              <option value="league">{r.kinds.league}</option>
              <option value="intl">{r.kinds.intl}</option>
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn-gold" disabled={pending}>{pending ? r.reading : n.show}</button>
          <p className="text-xs text-muted">{n.timeHint}</p>
        </div>
      </form>

      {error && <p role="alert" data-testid="nak-error" className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm">{error}</p>}

      {reading && <ResultCard reading={reading} teamName={teamName} when={when} clock={clock} callLabel={callLabel} />}

      {reading && admin && (
        <AdminDasha reading={reading} admin={admin} open={open} setOpen={setOpen} when={when} planet={planet} callLabel={callLabel} />
      )}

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
  if (fav !== null && reading.favouriteFrom === "you") marketLine = r.youChose(teamName(fav));
  else if (market.status === "found" && market.prices && fav !== null)
    marketLine = r.marketFavourite(teamName(fav), market.prices[0].toFixed(2), market.prices[1].toFixed(2), market.books, clock(market.checkedAt));
  else if (market.status === "found" && reading.international) marketLine = r.foundAs(market.sportTitle, market.names[0], market.names[1]);
  else if (market.status === "found") marketLine = r.marketNoPrices;
  else marketLine = r.market[market.status];

  let ruleLine: string | null = null;
  if (reading.international === true) ruleLine = r.intlNoRule;
  else if (fav !== null && reading.international === false) ruleLine = r.favouriteRule(teamName(fav), teamName(fav === 1 ? 2 : 1));
  else if (fav !== null) ruleLine = r.kindUnknown;

  return (
    <section className="card overflow-hidden" aria-labelledby="nak-result" data-testid="nak-result" data-agreement={verdict.agreement}>
      <div className="space-y-3 border-b border-line bg-gold/5 p-5 sm:p-6">
        <h2 id="nak-result" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-lg font-semibold" data-testid="nak-teams">
          <span>{reading.teams[0]}</span>
          <span className="text-sm font-normal text-muted">{r.vs}</span>
          <span>{reading.teams[1]}</span>
        </h2>
        <p className="text-sm" data-testid="nak-match-span">
          <span className="text-muted">{n.matchTime}:</span> <span className="font-semibold tabular-nums text-gold-soft">{when(reading.at)} — {when(reading.at + reading.hours * HOUR_MS)}</span>
          <span className="text-muted"> · {r.batsFirst(teamName(reading.batFirst))}</span>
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
                <p>{r.patternSide(teamName(verdict.patternSide!))}</p>
              </>
            ) : (
              <p className="text-muted">{reading.call === "none" ? r.patternNone : r.noPattern}</p>
            )}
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
