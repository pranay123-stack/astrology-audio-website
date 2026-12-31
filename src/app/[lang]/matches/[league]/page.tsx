import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Radio } from "lucide-react";
import { ListingSkeleton } from "@/components/episodes/ListingSkeleton";
import { LeagueMatches, LeagueNav, leagueName } from "@/components/matches/LeagueMatches";
import { TopicHero } from "@/components/topics/Topic";
import { getDict, localePath } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { groupOf, isLeague, LEAGUE_SLUGS } from "@/lib/match-hub";
import { alternatesFor } from "@/lib/seo";

export const generateStaticParams = () => LEAGUE_SLUGS.map((league) => ({ league }));

export async function generateMetadata({ params }: PageProps<"/[lang]/matches/[league]">): Promise<Metadata> {
  const { league } = await params;
  if (!isLeague(league)) return {};
  const lang = await getLang();
  const t = getDict(lang).topics.latestMatches;
  const title = t.leagueTitle(leagueName(lang, league));
  const path = `/matches/${league}`;
  return { title, description: t.intro, alternates: alternatesFor(lang, path), openGraph: { title, url: localePath(lang, path) } };
}

/** One league's (or side's) matches, e.g. /matches/ipl or /matches/wt20i: today's and coming ones, then the played ones. */
export default async function LeaguePage({ params }: PageProps<"/[lang]/matches/[league]">) {
  const { league } = await params;
  if (!isLeague(league)) notFound();
  const lang = await getLang();
  const d = getDict(lang);
  const t = d.topics.latestMatches;
  return (
    <>
      <TopicHero icon={Radio} eyebrow={`${t.title} · ${d.menu[groupOf(league).key]}`} title={t.leagueTitle(leagueName(lang, league))} intro={t.intro} />
      <div className="container-page space-y-10 py-10">
        <LeagueNav current={league} lang={lang} />
        <Suspense fallback={<ListingSkeleton lang={lang} count={6} />}>
          <LeagueMatches league={league} lang={lang} />
        </Suspense>
      </div>
    </>
  );
}
