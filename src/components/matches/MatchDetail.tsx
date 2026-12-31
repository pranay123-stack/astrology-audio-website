import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, CalendarClock, ChevronLeft, ClipboardList, Compass, Headphones, MapPin, MoonStar, Video } from "lucide-react";
import { EpisodePlayer } from "@/components/audio/EpisodePlayer";
import { DriveAudio } from "@/components/episodes/DriveAudio";
import { EpisodeCard } from "@/components/episodes/EpisodeCard";
import { TeamBadge } from "@/components/episodes/TeamBadge";
import { VideoBlock } from "@/components/episodes/VideoBlock";
import { ResultChip } from "@/components/topics/NakshatraRecord";
import { CricketDisclaimer } from "@/components/ui/Disclaimer";
import { formatDateTime } from "@/lib/dates";
import { episodeHref, hasAudio, hasDriveAudio, hasVideo, isLockedForVisitors, toTrack } from "@/lib/episodes";
import { getDict, localePath, localizeEpisode } from "@/lib/i18n";
import {
  hasAudioMedia,
  hasVideoMedia,
  isKundliPost,
  isPredictionPost,
  isUpcomingOrLive,
  kundliHref,
  settledRecords,
  type HubMatch,
  type LeagueSlug,
} from "@/lib/match-hub";
import { leagueMatches } from "@/lib/match-hub-data";
import type { EpisodeListing, Locale } from "@/lib/types";
import { leagueName } from "./LeagueMatches";

function Section({ id, icon: Icon, title, children }: { id: string; icon: typeof Video; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-24 space-y-4" data-testid={`match-${id}`}>
      <h2 id={`${id}-heading`} className="flex items-center gap-2 border-b border-line pb-3 font-display text-3xl text-gold-soft">
        <Icon className="h-6 w-6" aria-hidden /> {title}
      </h2>
      {children}
    </section>
  );
}

function Cards({ posts, lang }: { posts: EpisodeListing[]; lang: Locale }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {posts.map((p) => (
        <EpisodeCard key={p.id} episode={p} lang={lang} />
      ))}
    </div>
  );
}

/** A post's media with its title above, linking to the post itself. */
function MediaItem({ post, lang, children }: { post: EpisodeListing; lang: Locale; children: React.ReactNode }) {
  const e = localizeEpisode(post, lang);
  return (
    <div className="space-y-2">
      <h3 className="text-lg font-semibold" lang={e.text_lang}>
        <Link href={episodeHref(post, lang)} className="hover:text-gold-soft">{e.title}</Link>
      </h3>
      {children}
    </div>
  );
}

function Prediction({ match, lang }: { match: HubMatch; lang: Locale }) {
  const d = getDict(lang);
  const t = d.topics.latestMatches;
  const r = d.nakDasha.read;
  const p = d.topics.predictionRecords;
  const settled = settledRecords(match.records);
  const pending = !settled.length && (isUpcomingOrLive(match) || Object.keys(match.records).length > 0);
  const posts = match.posts.filter(isPredictionPost);
  return (
    <Section id="prediction" icon={ClipboardList} title={t.prediction}>
      {settled.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2" data-testid="match-records">
          {settled.map((rec) => (
            <li key={rec.source} className="card space-y-2 p-4 text-sm" data-testid="match-record" data-way={rec.source}>
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold tracking-wide text-gold uppercase">{d.nakDasha.ways[rec.source]}</span>
                <ResultChip result={rec.result} labels={{ pass: r.pass, fail: r.fail, none: r.noResult }} />
              </div>
              <dl className="grid grid-cols-2 gap-2">
                <div>
                  <dt className="text-xs text-muted">{p.nakPick}</dt>
                  <dd className="font-semibold">{rec.pickTeam}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">{p.nakWinner}</dt>
                  <dd>{rec.winner ?? "—"}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
      {pending &&
        (match.espn && isUpcomingOrLive(match) ? (
          <div className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center" data-testid="match-practice">
            <MoonStar className="h-8 w-8 shrink-0 text-gold-soft" aria-hidden />
            <div className="flex-1 space-y-1">
              <p className="font-semibold">{t.practiceTitle}</p>
              <p className="text-sm text-muted">{t.practiceBody}</p>
            </div>
            <Link href={localePath(lang, "/nakshatra-dasha")} className="btn-gold">{t.practiceOpen}</Link>
          </div>
        ) : (
          <p className="text-sm text-muted" data-testid="match-prediction-later">{t.practiceLater}</p>
        ))}
      {!settled.length && !pending && !posts.length && <p className="text-sm text-muted" data-testid="match-no-prediction">{t.noPrediction}</p>}
      {posts.length > 0 && (
        <>
          <h3 className="pt-2 text-xl font-semibold">{t.predictionPosts}</h3>
          <Cards posts={posts} lang={lang} />
        </>
      )}
    </Section>
  );
}

/** One match's page: its details, the prediction, the kundli, video, audio and articles, all in one place. */
export async function MatchDetail({ league, slug, lang }: { league: LeagueSlug; slug: string; lang: Locale }) {
  const match = (await leagueMatches(league)).find((m) => m.slug === slug);
  if (!match) notFound();
  const d = getDict(lang);
  const t = d.topics.latestMatches;
  const iso = new Date(match.startMs).toISOString();
  const name = leagueName(lang, league);

  const kundliPosts = match.posts.filter(isKundliPost);
  const videos = match.posts.filter(hasVideoMedia);
  const audios = match.posts.filter(hasAudioMedia);
  const reads = match.posts.filter((p) => (p.has_article || p.has_article_alt) && !isKundliPost(p) && !isPredictionPost(p));
  const shown = new Set([...kundliPosts, ...videos, ...audios, ...reads, ...match.posts.filter(isPredictionPost)].map((p) => p.id));
  const others = match.posts.filter((p) => !shown.has(p.id));

  return (
    <article className="container-page space-y-12 py-10" data-testid="match-detail" data-match={match.slug}>
      <Link href={localePath(lang, `/matches/${league}`)} className="inline-flex items-center gap-1 text-sm text-muted hover:text-gold-soft" data-testid="match-back">
        <ChevronLeft className="h-4 w-4" aria-hidden /> {t.back(name)}
      </Link>

      <header className="card space-y-6 p-6 sm:p-8" data-testid="match-header">
        <p className="eyebrow">{name}</p>
        <div className="flex items-center justify-around gap-4">
          <div className="flex flex-1 flex-col items-center gap-2 text-center">
            <TeamBadge team={match.teamA} size={80} />
            <span className="text-lg font-semibold sm:text-xl">{match.teamA.name}</span>
          </div>
          <span className="font-display text-4xl text-gold-soft italic" aria-hidden>{d.common.vs}</span>
          <div className="flex flex-1 flex-col items-center gap-2 text-center">
            <TeamBadge team={match.teamB} size={80} />
            <span className="text-lg font-semibold sm:text-xl">{match.teamB.name}</span>
          </div>
        </div>
        <h1 className="sr-only">{t.matchTitle(match.teamA.name, match.teamB.name, formatDateTime(iso, lang))}</h1>
        <dl className="grid gap-3 border-t border-line pt-5 text-sm sm:grid-cols-3" aria-label={t.details}>
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-gold-soft" aria-hidden />
            <dt className="sr-only">{d.episode.startTime}</dt>
            <dd><time dateTime={iso}>{formatDateTime(iso, lang)}</time></dd>
          </div>
          <div className="flex items-center gap-2">
            <dt className="sr-only">{t.details}</dt>
            <dd data-testid="match-status">{d.cricket.status[match.status]}</dd>
          </div>
          {match.venue && (
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-gold-soft" aria-hidden />
              <dt className="sr-only">{d.episode.venue}</dt>
              <dd>{match.venue}</dd>
            </div>
          )}
        </dl>
        <nav className="flex flex-wrap gap-2 border-t border-line pt-5" aria-label={t.allAbout}>
          {[
            ["prediction", t.prediction],
            ["kundli", t.kundli],
            ...(videos.length ? [["video", t.video]] : []),
            ...(audios.length ? [["audio", t.audio]] : []),
            ...(reads.length ? [["read", t.read]] : []),
          ].map(([id, label]) => (
            <a key={id} href={`#${id}`} className="chip border border-line bg-white/5 py-1 text-ink/85 normal-case hover:border-gold/50 hover:text-gold-soft">
              {label}
            </a>
          ))}
        </nav>
      </header>

      <Prediction match={match} lang={lang} />

      <Section id="kundli" icon={Compass} title={t.kundli}>
        <div className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <p className="flex-1 text-sm text-ink/85">{t.kundliBody}</p>
          <Link href={localePath(lang, kundliHref(match))} className="btn-gold" data-testid="match-kundli-link">
            <Compass className="h-4 w-4" aria-hidden /> {t.createKundli}
          </Link>
        </div>
        {kundliPosts.length > 0 && (
          <>
            <h3 className="pt-2 text-xl font-semibold">{t.kundliPosts}</h3>
            <Cards posts={kundliPosts} lang={lang} />
          </>
        )}
      </Section>

      {videos.length > 0 && (
        <Section id="video" icon={Video} title={t.video}>
          <div className="grid gap-8 lg:grid-cols-2">
            {videos.map((p) => (
              <MediaItem key={p.id} post={p} lang={lang}>
                {hasVideo(p) && <VideoBlock episode={p} locked={isLockedForVisitors(p)} lang={lang} />}
              </MediaItem>
            ))}
          </div>
        </Section>
      )}

      {audios.length > 0 && (
        <Section id="audio" icon={Headphones} title={t.audio}>
          <div className="space-y-8">
            {audios.map((p) => (
              <MediaItem key={p.id} post={p} lang={lang}>
                {hasAudio(p) && <EpisodePlayer track={toTrack(p, lang)} locked={isLockedForVisitors(p)} />}
                {hasDriveAudio(p) && !isLockedForVisitors(p) && <DriveAudio episode={p} lang={lang} />}
              </MediaItem>
            ))}
          </div>
        </Section>
      )}

      {reads.length > 0 && (
        <Section id="read" icon={BookOpen} title={t.read}>
          <Cards posts={reads} lang={lang} />
        </Section>
      )}

      {others.length > 0 && (
        <Section id="more" icon={BookOpen} title={t.allAbout}>
          <Cards posts={others} lang={lang} />
        </Section>
      )}

      {match.posts.length === 0 && <p className="text-sm text-muted" data-testid="match-nothing">{t.nothing}</p>}

      <CricketDisclaimer lang={lang} />
    </article>
  );
}
