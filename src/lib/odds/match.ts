/**
 * Pure helpers for reading The Odds API's cricket data: finding the match a visitor typed (team
 * names are free text) and the market favourite. No network here, so they are unit tested.
 */

export interface OddsEvent {
  id: string;
  sport_key: string;
  sport_title: string;
  commence_time: string;
  home_team: string;
  away_team: string;
}

export interface OddsOutcome {
  name: string;
  price: number;
}

export interface OddsBookmaker {
  key: string;
  title: string;
  markets: { key: string; outcomes: OddsOutcome[] }[];
}

/** Country-vs-country cricket (the astrologer's favourite rule is for league matches only). */
export function isInternational(sportKey: string): boolean {
  return /(^|_)(odi|test_match|international|icc|world_cup|asia_cup)(_|$)/.test(sportKey);
}

/** Words that do not tell two teams apart. */
const FILLER = new Set(["the", "cricket", "club", "team", "women", "womens", "men", "mens", "xi"]);

function words(s: string): string[] {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * How well a typed team name fits a team in the feed: 3 same name, 2 one contains the other
 * ("Perth" in "Perth Scorchers"), 1 a shared distinctive word, 0 not this team.
 */
export function teamScore(typed: string, name: string): number {
  const a = words(typed).join(" ");
  const b = words(name).join(" ");
  if (!a || !b) return 0;
  if (a === b) return 3;
  if (a.length >= 3 && (b.includes(a) || a.includes(b))) return 2;
  const bw = new Set(words(name).filter((w) => w.length >= 4 && !FILLER.has(w)));
  return words(typed).some((w) => bw.has(w)) ? 1 : 0;
}

/** Matches as close as this to the typed start time count (a typed IST time can be off by a day). */
export const MATCH_WINDOW_MS = 18 * 3_600_000;

export interface PickedEvent {
  event: OddsEvent;
  /** True when the visitor's Team 1 is the feed's home team. */
  team1IsHome: boolean;
}

/**
 * The feed's match for the two typed teams near the typed start time: both teams must fit (either
 * way round); the best fit wins, then the nearest start time.
 */
export function pickEvent(events: OddsEvent[], team1: string, team2: string, atUtcMs: number): PickedEvent | null {
  let best: { picked: PickedEvent; score: number; gap: number } | null = null;
  for (const event of events) {
    const gap = Math.abs(Date.parse(event.commence_time) - atUtcMs);
    if (!(gap <= MATCH_WINDOW_MS)) continue;
    const straight = [teamScore(team1, event.home_team), teamScore(team2, event.away_team)];
    const swapped = [teamScore(team1, event.away_team), teamScore(team2, event.home_team)];
    const fit = (pair: number[]) => (pair[0] > 0 && pair[1] > 0 ? pair[0] + pair[1] : 0);
    const team1IsHome = fit(straight) >= fit(swapped);
    const score = Math.max(fit(straight), fit(swapped));
    if (score === 0) continue;
    if (!best || score > best.score || (score === best.score && gap < best.gap)) best = { picked: { event, team1IsHome }, score, gap };
  }
  return best?.picked ?? null;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export interface MarketPrices {
  /** Median decimal odds across bookmakers. */
  home: number;
  away: number;
  books: number;
}

/** The match-winner price of each team, as the median over the bookmakers that quote both. */
export function marketPrices(bookmakers: OddsBookmaker[], home: string, away: string): MarketPrices | null {
  const h: number[] = [];
  const a: number[] = [];
  for (const b of bookmakers) {
    const outcomes = b.markets.find((m) => m.key === "h2h")?.outcomes ?? [];
    const ph = outcomes.find((o) => o.name === home)?.price;
    const pa = outcomes.find((o) => o.name === away)?.price;
    if (typeof ph === "number" && typeof pa === "number" && ph > 1 && pa > 1) {
      h.push(ph);
      a.push(pa);
    }
  }
  return h.length ? { home: median(h), away: median(a), books: h.length } : null;
}
