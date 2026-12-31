/**
 * Matches: one page per cricket match with everything about it in one place (details, the
 * prediction record, the match kundli, audio, video, articles), and one page per league or
 * format listing its matches. Pure code, unit tested on real data; the pages read through
 * match-hub-data.ts.
 *
 * A match is not a row of its own: posts each carry their own match details, the prediction
 * records carry ESPN's names, and today's matches come from ESPN. They are the same match when
 * they have the same competition, the same two teams and the same date (India time).
 */
import type { MatchRecords, PredictionRecord } from "./odds/predictions";
import type { EpisodeListing, MatchStatus, TeamSummary } from "./types";

/** The menu's three kinds of cricket: T20 leagues, T20 internationals and one-day internationals. */
export const MATCH_GROUPS = [
  { id: "t20-league", key: "t20League", leagues: ["ipl", "bbl", "wpl", "wbbl"] },
  { id: "t20-international", key: "t20International", leagues: ["t20i", "wt20i"] },
  { id: "odi", key: "seriesOdi", leagues: ["odi", "wodi"] },
] as const;

export type MatchGroup = (typeof MATCH_GROUPS)[number];
export type LeagueSlug = MatchGroup["leagues"][number];

/** Each league page: its competition (slug = the page's address, /matches/<slug>) and its name in the menu. */
export const LEAGUES: Record<LeagueSlug, { group: MatchGroup["id"]; key: "ipl" | "seriesBbl" | "wpl" | "wbbl" | "men" | "women" }> = {
  ipl: { group: "t20-league", key: "ipl" },
  bbl: { group: "t20-league", key: "seriesBbl" },
  wpl: { group: "t20-league", key: "wpl" },
  wbbl: { group: "t20-league", key: "wbbl" },
  t20i: { group: "t20-international", key: "men" },
  wt20i: { group: "t20-international", key: "women" },
  odi: { group: "odi", key: "men" },
  wodi: { group: "odi", key: "women" },
};

export const LEAGUE_SLUGS = MATCH_GROUPS.flatMap((g) => g.leagues as readonly LeagueSlug[]);

export const isLeague = (slug: string): slug is LeagueSlug => (LEAGUE_SLUGS as readonly string[]).includes(slug);

export const groupOf = (league: LeagueSlug): MatchGroup => MATCH_GROUPS.find((g) => g.id === LEAGUES[league].group)!;

/** The four leagues by the names ESPN (and so the prediction records) give them. */
const LEAGUE_NAMES: [RegExp, LeagueSlug][] = [
  [/women'?s big bash/i, "wbbl"],
  [/big bash/i, "bbl"],
  [/women'?s premier league/i, "wpl"],
  [/indian premier league/i, "ipl"],
];

export function leagueByName(leagueName: string): LeagueSlug | null {
  return LEAGUE_NAMES.find(([re]) => re.test(leagueName))?.[1] ?? null;
}

const isWomen = (...names: string[]) => names.some((n) => /\bwomen\b/i.test(n));

/**
 * Where an ESPN match belongs: one of the four leagues by name, or (international T20 or one-day)
 * the men's or women's international page. Other leagues are not in the menu: null.
 */
export function leagueOfEspn(m: { leagueName: string; international: boolean; format: "T20" | "ODI" | null; home: string; away: string }): LeagueSlug | null {
  const byName = leagueByName(m.leagueName);
  if (byName) return byName;
  if (!m.international || !m.format) return null;
  const women = isWomen(m.leagueName, m.home, m.away);
  if (m.format === "T20") return women ? "wt20i" : "t20i";
  return women ? "wodi" : "odi";
}

/** A team name as the same team in every source: "India Women" and "India" (on a women's page) match. */
export const teamKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/\bwomen\b/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** Match addresses use India's date always, so a link never changes with the site's time zone setting. */
const MATCH_DAY_ZONE = "Asia/Kolkata";

/** The calendar date (YYYY-MM-DD) of an instant in India. */
export function siteDate(ms: number, timeZone = MATCH_DAY_ZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

/** A match's address under its league: the two teams (alphabetical) and the date, e.g. "adelaide-strikers-vs-melbourne-stars-2026-12-31". */
export function matchSlug(teamA: string, teamB: string, startMs: number): string {
  const [x, y] = [teamKey(teamA), teamKey(teamB)].sort();
  return `${x}-vs-${y}-${siteDate(startMs)}`;
}

/** The date a match address ends with, or null. */
export function slugDate(slug: string): string | null {
  return /-(\d{4}-\d{2}-\d{2})$/.exec(slug)?.[1] ?? null;
}

/** Today's match from ESPN, as much as a match page needs. */
export interface EspnHubMatch {
  league: string;
  event: string;
  leagueName: string;
  home: string;
  away: string;
  startMs: number;
  format: "T20" | "ODI";
  international: boolean;
  state: string;
}

export interface HubMatch {
  slug: string;
  league: LeagueSlug;
  startMs: number;
  teamA: TeamSummary;
  teamB: TeamSummary;
  venue: string;
  status: MatchStatus;
  /** Every published post about the match, newest first. */
  posts: EpisodeListing[];
  /** The 2nd and 3rd Kundli records of the match (the pick is shown only once settled). */
  records: MatchRecords;
  /** The match on ESPN today (for the live course practice). */
  espn: EspnHubMatch | null;
}

/** A team known only by name (from ESPN): the site's team of that name if there is one, else a monogram. */
function teamByName(name: string, teams: TeamSummary[]): TeamSummary {
  const k = teamKey(name);
  const known = teams.find((t) => teamKey(t.name) === k);
  if (known) return { ...known, name };
  const words = name.replace(/\bwomen\b/i, "").trim().split(/\s+/);
  const short = (words.length > 1 ? words.map((w) => w[0]).join("") : name.slice(0, 3)).slice(0, 4).toUpperCase();
  return { id: `espn:${k}`, name, short_name: short, logo_path: null, primary_color: "#4c1d95" };
}

/** A match's status from the time alone, for matches no post describes. */
function statusByTime(startMs: number, hours: number, now: number, espnState?: string): MatchStatus {
  if (espnState === "post") return "completed";
  if (espnState === "in") return "live";
  if (now < startMs) return "scheduled";
  return now < startMs + hours * 3_600_000 ? "live" : "completed";
}

/**
 * The matches of one league, newest first: the posts' matches (their own team details, venue and
 * status), merged with the prediction records and today's ESPN matches of the same teams and date.
 */
export function hubMatches({
  league,
  posts,
  records,
  espn,
  teams,
  now,
}: {
  league: LeagueSlug;
  /** Published posts of this competition with match details. */
  posts: EpisodeListing[];
  /** Prediction records (any league; only this league's are used). */
  records: PredictionRecord[];
  /** ESPN matches (any league; only this league's are used). */
  espn: EspnHubMatch[];
  /** The site's teams, for logos of matches known only from ESPN. */
  teams: TeamSummary[];
  now: number;
}): HubMatch[] {
  const bySlug = new Map<string, HubMatch>();

  for (const p of posts) {
    const m = p.match;
    if (!m || m.competition.slug !== league) continue;
    const startMs = Date.parse(m.match_date);
    if (!Number.isFinite(startMs)) continue;
    const slug = matchSlug(m.team_a.name, m.team_b.name, startMs);
    const hit = bySlug.get(slug);
    if (hit) hit.posts.push(p);
    else bySlug.set(slug, { slug, league, startMs, teamA: m.team_a, teamB: m.team_b, venue: m.venue, status: m.match_status, posts: [p], records: {}, espn: null });
  }

  for (const r of records) {
    if (leagueByName(r.leagueName) !== league) continue;
    const slug = matchSlug(r.home, r.away, r.startMs);
    let hit = bySlug.get(slug);
    if (!hit) {
      hit = {
        slug,
        league,
        startMs: r.startMs,
        teamA: teamByName(r.home, teams),
        teamB: teamByName(r.away, teams),
        venue: "",
        status: r.result ? "completed" : statusByTime(r.startMs, 4, now),
        posts: [],
        records: {},
        espn: null,
      };
      bySlug.set(slug, hit);
    }
    hit.records[r.source] = r;
  }

  for (const e of espn) {
    if (leagueOfEspn(e) !== league) continue;
    const slug = matchSlug(e.home, e.away, e.startMs);
    const hours = e.format === "ODI" ? 8 : 4;
    const hit = bySlug.get(slug);
    if (hit) {
      hit.espn = e;
      // ESPN knows best whether a match without a settled result has started or ended.
      if (!hit.posts.length) hit.status = statusByTime(e.startMs, hours, now, e.state);
    } else {
      bySlug.set(slug, {
        slug,
        league,
        startMs: e.startMs,
        teamA: teamByName(e.home, teams),
        teamB: teamByName(e.away, teams),
        venue: "",
        status: statusByTime(e.startMs, hours, now, e.state),
        posts: [],
        records: {},
        espn: e,
      });
    }
  }

  const matches = [...bySlug.values()];
  for (const m of matches) m.posts.sort((a, b) => Date.parse(b.published_at ?? b.created_at) - Date.parse(a.published_at ?? a.created_at));
  return matches.sort((a, b) => b.startMs - a.startMs);
}

/** What a match page has, for the chips on its card. */
export interface MatchContents {
  audio: number;
  video: number;
  read: number;
  kundli: number;
  prediction: number;
}

const KUNDLI_CATEGORIES = new Set(["kp-research", "fixing"]);
const PREDICTION_CATEGORIES = new Set(["prediction-records"]);

export const isKundliPost = (p: EpisodeListing) => KUNDLI_CATEGORIES.has(p.category.slug);
export const isPredictionPost = (p: EpisodeListing) => PREDICTION_CATEGORIES.has(p.category.slug);
export const hasAudioMedia = (p: EpisodeListing) => !!p.audio_storage_path || p.audio_link !== "";
export const hasVideoMedia = (p: EpisodeListing) => !!p.video_storage_path || p.video_link !== "";

/** Settled prediction records only: a pick is never shown on a public page before the match is decided. */
export const settledRecords = (records: MatchRecords): PredictionRecord[] =>
  (["odds", "pattern"] as const).map((w) => records[w]).filter((r): r is PredictionRecord => !!r && r.result !== null);

export function matchContents(m: HubMatch): MatchContents {
  return {
    audio: m.posts.filter(hasAudioMedia).length,
    video: m.posts.filter(hasVideoMedia).length,
    read: m.posts.filter((p) => p.has_article || p.has_article_alt).length,
    kundli: m.posts.filter(isKundliPost).length,
    prediction: m.posts.filter(isPredictionPost).length + settledRecords(m.records).length,
  };
}

/** The KP chart page with this match filled in (its name and start time; India time on the page). */
export function kundliHref(m: Pick<HubMatch, "teamA" | "teamB" | "startMs">): string {
  return `/kp-chart?match=${encodeURIComponent(`${m.teamA.name} vs ${m.teamB.name}`)}&at=${m.startMs}`;
}

/** A match page's address (language-free). */
export const matchHref = (m: Pick<HubMatch, "league" | "slug">) => `/matches/${m.league}/${m.slug}`;

/** The match page of a post's match, or null when its competition has no page. */
export function postMatchHref(p: EpisodeListing): string | null {
  const m = p.match;
  if (!m || !isLeague(m.competition.slug)) return null;
  const startMs = Date.parse(m.match_date);
  if (!Number.isFinite(startMs)) return null;
  return matchHref({ league: m.competition.slug, slug: matchSlug(m.team_a.name, m.team_b.name, startMs) });
}

/** Whether the match is coming up or on now (so the live course practice applies). */
export const isUpcomingOrLive = (m: Pick<HubMatch, "status">) => m.status === "scheduled" || m.status === "live";
