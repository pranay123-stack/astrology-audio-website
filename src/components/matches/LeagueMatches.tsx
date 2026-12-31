import Link from "next/link";
import { Trophy } from "lucide-react";
import { EmptyState } from "@/components/ui/SectionHeading";
import { getDict, localePath } from "@/lib/i18n";
import { groupOf, isUpcomingOrLive, LEAGUES, MATCH_GROUPS, type HubMatch, type LeagueSlug } from "@/lib/match-hub";
import { leagueMatches } from "@/lib/match-hub-data";
import type { Locale } from "@/lib/types";
import { HubMatchCard } from "./HubMatchCard";

/** A league page's name: "IPL", or "T20 International · Women". */
export function leagueName(lang: Locale, league: LeagueSlug): string {
  const m = getDict(lang).menu;
  const g = groupOf(league);
  return g.id === "t20-league" ? m[LEAGUES[league].key] : `${m[g.key]} · ${m[LEAGUES[league].key]}`;
}

/** Chips to every league page, grouped as in the menu. */
export function LeagueNav({ current, lang }: { current?: LeagueSlug; lang: Locale }) {
  const d = getDict(lang);
  const chip = (active: boolean) =>
    `chip border py-1.5 normal-case ${active ? "border-gold bg-gold text-night" : "border-line bg-white/5 text-ink/85 hover:border-gold/50 hover:text-gold-soft"}`;
  return (
    <nav aria-label={d.topics.latestMatches.series} className="flex flex-wrap items-center gap-x-5 gap-y-3" data-testid="league-nav">
      {MATCH_GROUPS.map((g) => (
        <div key={g.id} className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold tracking-wide text-muted uppercase">{d.menu[g.key]}</span>
          {g.leagues.map((l) => (
            <Link key={l} href={localePath(lang, `/matches/${l}`)} className={chip(l === current)} aria-current={l === current ? "page" : undefined} data-testid={`league-${l}`}>
              <Trophy className="h-3.5 w-3.5" aria-hidden /> {d.menu[LEAGUES[l].key]}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

function Grid({ matches, lang }: { matches: HubMatch[]; lang: Locale }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {matches.map((m) => (
        <HubMatchCard key={m.slug} match={m} lang={lang} />
      ))}
    </div>
  );
}

/** A league's matches: today's and coming ones first (soonest first), then the played ones (newest first). */
export async function LeagueMatches({ league, lang }: { league: LeagueSlug; lang: Locale }) {
  const t = getDict(lang).topics.latestMatches;
  const all = await leagueMatches(league);
  if (!all.length) return <EmptyState title={t.noMatches} />;
  const coming = all.filter(isUpcomingOrLive).reverse();
  const played = all.filter((m) => !isUpcomingOrLive(m));
  return (
    <div className="space-y-12" data-testid="league-matches">
      {coming.length > 0 && (
        <section aria-labelledby="coming-heading" className="space-y-5" data-testid="league-coming">
          <h2 id="coming-heading" className="text-3xl font-semibold">{t.upcoming}</h2>
          <Grid matches={coming} lang={lang} />
        </section>
      )}
      {played.length > 0 && (
        <section aria-labelledby="played-heading" className="space-y-5" data-testid="league-played">
          <h2 id="played-heading" className="text-3xl font-semibold">{t.played}</h2>
          <Grid matches={played} lang={lang} />
        </section>
      )}
    </div>
  );
}
