import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ListingSkeleton } from "@/components/episodes/ListingSkeleton";
import { leagueName } from "@/components/matches/LeagueMatches";
import { MatchDetail } from "@/components/matches/MatchDetail";
import { getDict, localePath } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { isLeague, slugDate } from "@/lib/match-hub";
import { alternatesFor } from "@/lib/seo";

/** "adelaide-strikers" → "Adelaide Strikers" (the title is made from the address alone, no data needed). */
const titleCase = (s: string) => s.split("-").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

export async function generateMetadata({ params }: PageProps<"/[lang]/matches/[league]/[match]">): Promise<Metadata> {
  const { league, match } = await params;
  const date = slugDate(match);
  const teams = date ? match.slice(0, -(date.length + 1)).split("-vs-") : [];
  if (!isLeague(league) || !date || teams.length !== 2) return {};
  const lang = await getLang();
  const t = getDict(lang).topics.latestMatches;
  const [a, b] = teams.map(titleCase);
  const title = t.matchTitle(a, b, date);
  const path = `/matches/${league}/${match}`;
  return { title, description: t.matchIntro(a, b, leagueName(lang, league)), alternates: alternatesFor(lang, path), openGraph: { title, url: localePath(lang, path) } };
}

export default function MatchPage({ params }: PageProps<"/[lang]/matches/[league]/[match]">) {
  return (
    <Suspense fallback={<div className="container-page py-10"><ListingSkeleton count={3} /></div>}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: Pick<PageProps<"/[lang]/matches/[league]/[match]">, "params">) {
  const { league, match } = await params;
  if (!isLeague(league)) notFound();
  return <MatchDetail league={league} slug={match} lang={await getLang()} />;
}
