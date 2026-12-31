import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, GraduationCap, Radio, Trophy } from "lucide-react";
import { ListingSkeleton } from "@/components/episodes/ListingSkeleton";
import { leagueName } from "@/components/matches/LeagueMatches";
import { TopicHero, TopicPosts } from "@/components/topics/Topic";
import { formatDate } from "@/lib/dates";
import { getDict, localePath } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { LEAGUE_SLUGS, MATCH_GROUPS, matchHref } from "@/lib/match-hub";
import { allLeagueMatches } from "@/lib/match-hub-data";
import { alternatesFor } from "@/lib/seo";
import { TOPICS } from "@/lib/topics";
import type { Locale } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  const l = await getLang();
  const t = getDict(l).topics.latestMatches;
  return { title: t.title, description: t.intro, alternates: alternatesFor(l, "/matches"), openGraph: { title: t.title, url: localePath(l, "/matches") } };
}

/** Each league's tile: how many matches and the newest one. */
async function LeagueTiles({ lang }: { lang: Locale }) {
  const d = getDict(lang);
  const t = d.topics.latestMatches;
  const all = await allLeagueMatches(LEAGUE_SLUGS);
  return (
    <div className="space-y-14">
      {MATCH_GROUPS.map((g) => (
        <section key={g.id} id={g.id} aria-labelledby={`${g.id}-heading`} className="scroll-mt-24 space-y-5" data-testid={`matches-group-${g.id}`}>
          <div className="space-y-1 border-b border-line pb-3">
            <h2 id={`${g.id}-heading`} className="flex items-center gap-3 text-4xl font-semibold">
              <Trophy className="h-7 w-7 text-gold-soft" aria-hidden /> {d.menu[g.key]}
            </h2>
            <p className="text-muted">{t.groupIntro[g.id]}</p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {g.leagues.map((l) => {
              const matches = all[l] ?? [];
              const latest = matches[0];
              return (
                <article key={l} className="card relative flex flex-col gap-3 p-5 transition hover:shadow-[var(--shadow-glow)]" data-testid={`matches-league-${l}`}>
                  <h3 className="text-2xl font-semibold">
                    <Link href={localePath(lang, `/matches/${l}`)} className="after:absolute after:inset-0 hover:text-gold-soft">
                      {leagueName(lang, l)}
                    </Link>
                  </h3>
                  <p className="text-sm text-muted" data-testid="matches-league-count">{t.matchCount(matches.length)}</p>
                  {latest && (
                    <p className="text-sm">
                      <span className="text-xs font-semibold tracking-wide text-gold uppercase">{t.latestMatch}: </span>
                      <Link href={localePath(lang, matchHref(latest))} className="relative z-10 hover:text-gold-soft">
                        {latest.teamA.short_name} {d.common.vs} {latest.teamB.short_name} · {formatDate(new Date(latest.startMs).toISOString(), lang)}
                      </Link>
                    </p>
                  )}
                  <ArrowRight className="mt-auto h-4 w-4 text-gold-soft" aria-hidden />
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

/**
 * Matches (in the Course menu): T20 League (IPL, BBL, WPL, WBBL), T20 International and ODI, each
 * league with its own page of matches and each match with everything about it on one page; and
 * Course Teaching, the lessons in course order.
 */
export default async function MatchesPage() {
  const lang = await getLang();
  const d = getDict(lang);
  const t = d.topics.latestMatches;
  return (
    <>
      <TopicHero icon={Radio} eyebrow={t.eyebrow} title={t.title} intro={t.intro} />
      <div className="container-page py-10">
        <Suspense fallback={<ListingSkeleton lang={lang} count={4} />}>
          <LeagueTiles lang={lang} />
        </Suspense>
      </div>
      <section id="course-teaching" aria-labelledby="course-teaching-heading" className="container-page scroll-mt-24 space-y-4 pb-14" data-testid="latest-course-teaching">
        <h2 id="course-teaching-heading" className="flex items-center gap-3 border-b border-line pb-3 text-4xl font-semibold">
          <GraduationCap className="h-7 w-7 text-gold-soft" aria-hidden /> {d.menu.courseTeaching}
        </h2>
        <p className="max-w-3xl text-muted">{t.teachingIntro}</p>
        <Suspense fallback={<ListingSkeleton lang={lang} count={3} />}>
          <TopicPosts query={TOPICS.courseTeaching} lang={lang} limit={120} />
        </Suspense>
      </section>
    </>
  );
}
