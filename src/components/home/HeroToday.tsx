"use client";

import { useEffect, useState } from "react";
import { Loader2, MoonStar } from "lucide-react";
import { listMatches } from "@/app/[lang]/nakshatra-dasha/actions";
import { browserList, dayRange, heroMatch, localDay, phaseOf, teamFor } from "@/components/kp/match-list";
import type { MatchCard } from "@/lib/odds/espn-parse";
import { localePath } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import type { TeamSummary } from "@/lib/types";
import { MatchWheel } from "./MatchWheel";

/**
 * The hero's wheel with today's league T20 match in the centre (the visitor's own day), linking to
 * Nakshatra Dasha. Before the list loads, or on a day without matches, the centre invites to it.
 */
export function HeroToday({ teams }: { teams: TeamSummary[] }) {
  const { lang, t } = useI18n();
  const h = t.home;
  const [state, setState] = useState<{ match: MatchCard | null; now: number } | null>(null);

  useEffect(() => {
    let alive = true;
    const range = dayRange(localDay(Date.now()));
    (async () => {
      const res = await listMatches(range).catch(() => null);
      let cards: MatchCard[] = [];
      if (res?.ok) cards = res.matches;
      else if (res?.browser) cards = (await browserList(range).catch(() => null)) ?? [];
      const now = Date.now();
      if (alive) setState({ match: heroMatch(cards, now), now });
    })();
    return () => {
      alive = false;
    };
  }, []);

  const m = state?.match ?? null;
  const live = !!m && state !== null && phaseOf(m, state.now) === "live";
  const clock = (ms: number) => new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
  const href = localePath(lang, "/nakshatra-dasha");

  return (
    <MatchWheel
      href={href}
      vs={t.common.vs}
      testId="hero-today"
      ariaLabel={m ? `${h.heroToday}: ${m.home} ${t.common.vs} ${m.away}` : h.heroOpen}
      label={m ? (live ? h.heroLive : h.heroToday) : h.heroToday}
      live={live}
      teams={m ? [teamFor(m.home, teams), teamFor(m.away, teams)] : null}
      caption={m ? (live ? m.leagueName : `${m.leagueName} · ${clock(m.startMs)}`) : undefined}
      empty={
        <span className="flex flex-col items-center gap-2 py-2 text-center">
          {state === null ? (
            <Loader2 className="h-8 w-8 animate-spin text-gold-soft" aria-hidden />
          ) : (
            <MoonStar className="h-10 w-10 text-gold-soft" aria-hidden />
          )}
          {state !== null && <span className="text-sm font-semibold text-ink/80 sm:text-base">{h.heroNoMatch}</span>}
          <span className="text-xs font-semibold text-gold-soft sm:text-sm">{h.heroOpen} →</span>
        </span>
      }
    />
  );
}
