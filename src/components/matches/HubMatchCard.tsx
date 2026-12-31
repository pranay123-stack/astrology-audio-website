import Link from "next/link";
import { BookOpen, CalendarClock, ClipboardList, Compass, Headphones, MapPin, Video } from "lucide-react";
import { TeamBadge } from "@/components/episodes/TeamBadge";
import { formatDateTime } from "@/lib/dates";
import { getDict, localePath } from "@/lib/i18n";
import { matchContents, matchHref, type HubMatch, type MatchContents } from "@/lib/match-hub";
import type { Locale } from "@/lib/types";

const CONTENT_ICONS: Record<keyof MatchContents, typeof Video> = {
  prediction: ClipboardList,
  kundli: Compass,
  video: Video,
  audio: Headphones,
  read: BookOpen,
};

/** One match in a league's list: the teams, when and where, and what its page holds. */
export function HubMatchCard({ match, lang }: { match: HubMatch; lang: Locale }) {
  const d = getDict(lang);
  const t = d.topics.latestMatches;
  const href = localePath(lang, matchHref(match));
  const contents = matchContents(match);
  const iso = new Date(match.startMs).toISOString();
  return (
    <article className="card relative flex flex-col gap-4 p-5 transition hover:shadow-[var(--shadow-glow)]" data-testid="hub-match-card" data-match={match.slug}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
          <TeamBadge team={match.teamA} size={52} />
          <span className="text-sm font-semibold">{match.teamA.name}</span>
        </div>
        <span className="font-display text-2xl text-gold-soft italic" aria-hidden>{d.common.vs}</span>
        <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
          <TeamBadge team={match.teamB} size={52} />
          <span className="text-sm font-semibold">{match.teamB.name}</span>
        </div>
      </div>
      <div className="space-y-1.5 text-xs text-muted">
        <p className="flex items-center gap-1.5">
          <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <time dateTime={iso}>{formatDateTime(iso, lang)}</time>
          <span className="text-ink/60">· {d.cricket.status[match.status]}</span>
        </p>
        {match.venue && (
          <p className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden /> {match.venue}
          </p>
        )}
      </div>
      <ul className="flex flex-wrap gap-1.5" aria-label={t.allAbout}>
        {(Object.keys(CONTENT_ICONS) as (keyof MatchContents)[]).map((k) => {
          const Icon = CONTENT_ICONS[k];
          // The kundli is always there: the page makes the match's KP chart.
          const has = k === "kundli" || contents[k] > 0;
          if (!has) return null;
          return (
            <li key={k} className="chip border border-line bg-white/5 py-0.5 text-[11px] text-ink/85 normal-case" data-content={k}>
              <Icon className="h-3 w-3 text-gold-soft" aria-hidden /> {t.contents[k]}
              {contents[k] > 1 && <span className="text-muted">×{contents[k]}</span>}
            </li>
          );
        })}
      </ul>
      <Link href={href} className="btn-ghost mt-auto justify-center px-4 py-2 text-xs after:absolute after:inset-0" data-testid="hub-match-open">
        {t.openMatch}
      </Link>
    </article>
  );
}
