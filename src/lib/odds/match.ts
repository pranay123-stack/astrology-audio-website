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

/** A match in any feed: its two team names and start time. */
export interface Fixture {
  home: string;
  away: string;
  startMs: number;
}

/**
 * The fixture for the two typed teams near the typed start time: both teams must fit (either way
 * round); the best fit wins, then the nearest start time. `team1IsHome` says which way round.
 */
export function pickFixture<T extends Fixture>(items: T[], team1: string, team2: string, atUtcMs: number): { item: T; team1IsHome: boolean } | null {
  let best: { item: T; team1IsHome: boolean; score: number; gap: number } | null = null;
  for (const item of items) {
    const gap = Math.abs(item.startMs - atUtcMs);
    if (!(gap <= MATCH_WINDOW_MS)) continue;
    const fit = (a: string, b: string) => {
      const x = teamScore(team1, a);
      const y = teamScore(team2, b);
      return x > 0 && y > 0 ? x + y : 0;
    };
    const straight = fit(item.home, item.away);
    const swapped = fit(item.away, item.home);
    const score = Math.max(straight, swapped);
    if (score === 0) continue;
    if (!best || score > best.score || (score === best.score && gap < best.gap)) best = { item, team1IsHome: straight >= swapped, score, gap };
  }
  return best ? { item: best.item, team1IsHome: best.team1IsHome } : null;
}

export interface PickedEvent {
  event: OddsEvent;
  /** True when the visitor's Team 1 is the feed's home team. */
  team1IsHome: boolean;
}

/** The Odds API match for the two typed teams near the typed start time. */
export function pickEvent(events: OddsEvent[], team1: string, team2: string, atUtcMs: number): PickedEvent | null {
  const fixtures = events.map((event) => ({ event, home: event.home_team, away: event.away_team, startMs: Date.parse(event.commence_time) }));
  const p = pickFixture(fixtures, team1, team2, atUtcMs);
  return p ? { event: p.item.event, team1IsHome: p.team1IsHome } : null;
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
