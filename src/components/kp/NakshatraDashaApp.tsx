"use client";

import { Fragment, useEffect, useMemo, useState, useTransition } from "react";
import { ChevronDown, ChevronRight, Clock, MoonStar } from "lucide-react";
import { getNakshatraWindow } from "@/app/[lang]/nakshatra-dasha/actions";
import { ToolAccessBar, useToolAccess } from "./ToolAccess";
import { NAKSHATRA_NAMES, PLANET_NAMES } from "@/components/kp/names";
import type { NakshatraWindow } from "@/lib/kp/engine";
import { DASHA_YEARS, nakshatraDashaTree, type DashaLord, type DashaPeriod } from "@/lib/kp/lords";
import { MATCH_HOURS, matchPattern, type BatCall, type MatchHours } from "@/lib/kp/match-patterns";
import { localToUtc } from "@/lib/kp/time";
import { useI18n } from "@/lib/i18n/client";

/** Times are entered and shown in Indian time, as the astrologer works in IST. */
const ZONE = "Asia/Kolkata";
/** Dasha → antar → pratyantar → sookshma. */
const LEVELS = 4;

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
  return localToUtc(
    { year: +d[1], month: +d[2], day: +d[3], hour: +t[1], minute: +t[2], second: +(t[3] ?? 0) },
    ZONE,
  ).utcMs;
}

/** Grid of a period row: arrow, lords, times, length, match pattern (one column under 640px). */
const ROW_GRID = "grid-cols-[1rem_1fr] sm:grid-cols-[1rem_minmax(9rem,1fr)_2fr_auto_8.5rem]";

const CALL_STYLE: Record<BatCall, string> = {
  bat2Win: "border-emerald-400/50 bg-emerald-500/15 text-emerald-200",
  bat2: "border-emerald-400/30 bg-emerald-500/10 text-emerald-100",
  bat1: "border-sky-400/40 bg-sky-500/10 text-sky-100",
  none: "border-line bg-white/5 text-muted",
};

/** The astrologer's call for a period, or a dash where he has not given one yet. */
function PatternChip({ call, label }: { call: BatCall | null; label: (c: BatCall) => string }) {
  if (!call) return <span className="text-muted" aria-hidden>—</span>;
  return (
    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${CALL_STYLE[call]}`} data-testid="nak-pattern" data-call={call}>
      {label(call)}
    </span>
  );
}

/**
 * Only the periods (at every level) that run during the match, cut to the match: a period that
 * began before the match start is shown from the match start, one that ends after the match from
 * its start to the match end.
 */
function duringMatch(periods: DashaPeriod[], from: number, to: number): DashaPeriod[] {
  return periods
    .filter((p) => p.start < to && p.end > from)
    .map((p) => ({
      ...p,
      start: Math.max(p.start, from),
      end: Math.min(p.end, to),
      children: p.children ? duringMatch(p.children, from, to) : undefined,
    }));
}

const HOUR_MS = 3_600_000;

export function NakshatraDashaApp() {
  const { lang, t } = useI18n();
  const n = t.nakDasha;
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  /** The moment asked about; its periods are highlighted. */
  const [at, setAt] = useState<number | null>(null);
  /** The nakshatra the match starts in, then the next one if the Moon moves on during the match. */
  const [wins, setWins] = useState<NakshatraWindow[]>([]);
  const win = wins[0] ?? null;
  const [hours, setHours] = useState<MatchHours>(MATCH_HOURS[0]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [access, setAccess] = useToolAccess("nak");

  const show = (moment: number, h: MatchHours = hours) =>
    startTransition(async () => {
      setError(null);
      const res = await getNakshatraWindow(moment, h);
      if (res.access) setAccess(res.access);
      if (!res.ok) {
        // Out of free tries: the access bar turns into the member sign-in.
        if (!res.locked) setError(res.error);
        return;
      }
      const parts = istParts(moment);
      setDate(parts.date);
      setTime(parts.time);
      setAt(moment);
      setHours(h);
      setWins(res.windows);
      // The match's main periods (with their patterns) first; each splits further on a tap.
      setOpen(new Set());
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("t", `${parts.date}T${parts.time}`);
        url.searchParams.set("len", String(h));
        window.history.replaceState(null, "", url);
      } catch {}
    });

  // A shared link (?t=2026-11-10T12:51:00&len=4, IST) opens that match; otherwise the current moment.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const [d, tm] = params.get("t")?.split("T") ?? [];
    const len = Number(params.get("len"));
    const h = (MATCH_HOURS as readonly number[]).includes(len) ? (len as MatchHours) : MATCH_HOURS[0];
    show((d && tm && istToUtc(d, tm)) || Date.now(), h);
  }, []);

  const matchEnd = at === null ? null : at + hours * HOUR_MS;
  /** Each nakshatra of the match: its full tree (for the 1–81 slot numbers) and the match's part of it. */
  const sections = useMemo(
    () =>
      wins.map((w) => {
        const full = nakshatraDashaTree(w.lord, w.start, w.end, LEVELS);
        return { w, full, shown: at === null || matchEnd === null ? [] : duringMatch(full, at, matchEnd) };
      }),
    [wins, at, matchEnd],
  );
  const tree = useMemo(() => sections[0]?.full ?? [], [sections]);
  /** Slot numbers 1–81 of the second-level periods, as on the astrologer's sheet. */
  const slotOf = (path: string[], tree: DashaPeriod[]) => {
    if (path.length !== 2) return null;
    const g = tree.findIndex((p) => p.lord === path[0]);
    const c = tree[g]?.children?.findIndex((p) => p.lord === path[1]) ?? -1;
    return g < 0 || c < 0 ? null : g * 9 + c + 1;
  };

  const planet = (k: string) => PLANET_NAMES[lang][k] ?? k;
  const callLabel = (c: BatCall) => n.pattern.calls[c];
  /**
   * The period running at the match start, named as the astrologer does: the nakshatra lord is the
   * mahadasha and each of the nine main periods its antar (Magha's Mercury period is "Ketu - Mercury").
   */
  const runningPair = useMemo(() => {
    if (at === null || !win) return null;
    const a = tree.find((p) => p.start <= at && at < p.end);
    return a ? { dasha: win.lord, antar: a.lord, call: matchPattern(win.lord, a.lord) } : null;
  }, [tree, at, win]);
  const fmt = useMemo(
    () =>
      new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", {
        timeZone: ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
      }),
    [lang],
  );
  const when = (ms: number) => fmt.format(new Date(ms));
  const duration = (ms: number) => {
    const s = Math.round(ms / 1000);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return n.duration(h, m, sec);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const ms = istToUtc(date, time || "00:00:00");
    if (ms === null) setError(n.badInput);
    else show(ms);
  };

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const row = (p: DashaPeriod, id: string, path: string[], depth: number, full: DashaPeriod[], nak: DashaLord) => {
    const call = depth === 0 ? matchPattern(nak, p.lord) : null;
    const expandable = !!p.children?.length;
    const expanded = open.has(id);
    const running = at !== null && p.start <= at && at < p.end;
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
            <span className="col-start-2 text-xs tabular-nums text-ink/85 sm:col-start-auto sm:text-sm">
              {when(p.start)} — {when(p.end)}
            </span>
            <span className="col-start-2 flex items-center gap-2 text-xs tabular-nums text-muted sm:col-start-auto sm:justify-end">
              {duration(p.end - p.start)}
              {running && <span className="chip bg-gold/20 text-gold-soft">{n.running}</span>}
            </span>
            {/* The match pattern belongs to the nine main periods (nakshatra lord - period lord). */}
            {call ? (
              <span className="col-start-2 sm:col-start-auto">
                <PatternChip call={call} label={callLabel} />
              </span>
            ) : (
              // No pattern: a dash in the column on wider screens, nothing on a phone.
              <span className="hidden text-muted sm:block" aria-hidden>{depth === 0 ? "—" : ""}</span>
            )}
          </button>
        </li>
        {expandable && expanded && p.children!.map((c) => row(c, `${id}-${c.lord}`, [...path, c.lord], depth + 1, full, nak))}
      </Fragment>
    );
  };

  return (
    <div className="space-y-8">
      <ToolAccessBar access={access} freeHint={t.toolAccess.nowFree} />
      <form onSubmit={submit} className="card grid gap-4 p-5 sm:grid-cols-[1fr_1fr_1fr_auto_auto] sm:items-end" data-testid="nak-form">
        <div>
          <label htmlFor="nak-date" className="label">{n.date}</label>
          <input id="nak-date" type="date" required className="input" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label htmlFor="nak-time" className="label">{n.time}</label>
          <input id="nak-time" type="time" step={1} className="input" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
        <div>
          <label htmlFor="nak-len" className="label">{n.matchLength}</label>
          <select id="nak-len" className="input" value={hours} onChange={(e) => setHours(Number(e.target.value) as MatchHours)}>
            {MATCH_HOURS.map((h) => (
              <option key={h} value={h}>{n.lengths[h]}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn-gold" disabled={pending}>{n.show}</button>
        <button type="button" className="btn-ghost" disabled={pending} onClick={() => show(Date.now())}>
          <Clock className="h-4 w-4" aria-hidden /> {n.now}
        </button>
        <p className="text-xs text-muted sm:col-span-5">{n.timeHint}</p>
      </form>

      {error && <p role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm">{error}</p>}

      {win && (
        <section className="card space-y-4 p-5" aria-labelledby="nak-window" data-testid="nak-window">
          <div className="flex flex-wrap items-center gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold-soft">
              <MoonStar className="h-6 w-6" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted">{n.moonIn}</p>
              <h2 id="nak-window" className="text-3xl font-semibold" data-testid="nak-name">
                {NAKSHATRA_NAMES[lang][win.index]} <span className="text-gold-soft">· {planet(win.lord)}</span>
              </h2>
            </div>
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted">{n.entered}</dt>
              <dd className="font-semibold tabular-nums" data-testid="nak-start">{when(win.start)}</dd>
            </div>
            <div>
              <dt className="text-muted">{n.leaves}</dt>
              <dd className="font-semibold tabular-nums" data-testid="nak-end">{when(win.end)}</dd>
            </div>
            <div>
              <dt className="text-muted">{n.length}</dt>
              <dd className="font-semibold tabular-nums">{duration(win.end - win.start)}</dd>
            </div>
          </dl>
          {runningPair && (
            <p className="flex flex-wrap items-center gap-2 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm" data-testid="nak-running-pattern">
              <span className="text-muted">{n.pattern.atTime}:</span>
              <span className="font-semibold">{planet(runningPair.dasha)} - {planet(runningPair.antar)}</span>
              <PatternChip call={runningPair.call} label={callLabel} />
            </p>
          )}
          {at !== null && matchEnd !== null && (
            <p className="text-sm" data-testid="nak-match-span">
              <span className="text-muted">{n.matchTime}:</span> <span className="font-semibold tabular-nums">{when(at)} — {when(matchEnd)}</span>
            </p>
          )}
          {wins[1] && (
            <p className="rounded-xl border border-sky-400/30 bg-sky-500/10 px-4 py-3 text-sm" data-testid="nak-change">
              {n.changes(NAKSHATRA_NAMES[lang][wins[1].index], planet(wins[1].lord), when(wins[1].start))}
            </p>
          )}
        </section>
      )}

      {win && (
        <section className="card p-5" aria-labelledby="nak-dasha" data-testid="nak-dasha">
          <h2 id="nak-dasha" className="text-2xl font-semibold">{n.breakdown}</h2>
          <p className="mt-1 text-sm text-muted">{n.breakdownHint}</p>
<div className="mt-3" />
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
                <h3 className="mt-4 mb-1 px-3 text-sm font-semibold text-gold-soft">
                  {n.moonIn} {NAKSHATRA_NAMES[lang][w.index]} · {planet(w.lord)}
                </h3>
              )}
              <ul className="space-y-0.5">{shown.map((p) => row(p, `${wi}:${p.lord}`, [p.lord], 0, full, w.lord))}</ul>
            </div>
          ))}
        </section>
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
