import type { Dict } from "@/lib/i18n";
import { LEAGUES, MATCH_GROUPS } from "@/lib/match-hub";
import { CRICKET_SERIES, SERIES_GENDERS } from "@/lib/topics";

/** One menu entry: paths are language-free (`external` links are absolute); labels come from the dictionary. */
export interface MenuNode {
  key: keyof Dict["menu"];
  href: string;
  external?: boolean;
  children?: MenuNode[];
  /** Older pages that belong to this top-level item, so it shows as the current one there. */
  also?: string[];
}

/** BBL, IPL, T20 and ODI, each on its own page (e.g. /latest-matches/ipl) with its Men and Women sections. */
const seriesMenu = (page: string): MenuNode[] =>
  CRICKET_SERIES.map((series) => ({
    key: series.key,
    href: `${page}/${series.id}`,
    children: SERIES_GENDERS.map((gender) => ({ key: gender, href: `${page}/${series.id}#${series.id}-${gender}` })),
  }));

/**
 * Matches: T20 League (IPL, BBL, WPL, WBBL), T20 International (Men, Women) and ODI (Men, Women),
 * each league or side on its own page (e.g. /matches/ipl) listing its matches, each match on its own page.
 */
const matchesMenu = (): MenuNode[] =>
  MATCH_GROUPS.map((g) => ({
    key: g.key,
    href: `/matches#${g.id}`,
    children: g.leagues.map((league) => ({ key: LEAGUES[league].key, href: `/matches/${league}` })),
  }));

/**
 * The site menu, as the astrologer laid it out: Home, Matches, Astrology, Astro Cricket, Book, Horoscope
 * Research, KP Chart Match Prediction, Contact, Rules, Prediction Records, Testimonials, Future Research Topics, Krishna
 * Consciousness. Premium appears only while a premium post is published, so visitors never land
 * on an empty page; YouTube only when the channel link is set.
 */
export function siteMenu({ showPremium, youtube }: { showPremium: boolean; youtube?: string }): MenuNode[] {
  const menu: MenuNode[] = [
    { key: "home", href: "/" },
    {
      key: "latestMatches",
      href: "/matches",
      also: ["/latest-matches"],
      children: [...matchesMenu(), { key: "courseTeaching", href: "/matches#course-teaching" }],
    },
    {
      key: "astrology",
      href: "/astrology",
      also: ["/astrology-audios"],
      children: [
        {
          key: "planetsBhav",
          href: "/astrology/planets-bhav",
          children: [
            { key: "video", href: "/astrology/planets-bhav?format=video" },
            { key: "audio", href: "/astrology/planets-bhav?format=audio" },
            { key: "read", href: "/astrology/planets-bhav?format=article" },
          ],
        },
        { key: "kpAstrology", href: "/astrology/kp-research", children: [{ key: "kpResearch", href: "/astrology/kp-research" }] },
      ],
    },
    {
      key: "astroCricket",
      href: "/astro-cricket",
      children: [
        { key: "podcast", href: "/astro-cricket/videos" },
        { key: "oldVideos", href: "/astro-cricket/old-videos" },
        ...(youtube ? [{ key: "youtube" as const, href: youtube, external: true }] : []),
      ],
    },
    {
      key: "book",
      href: "/book",
      children: [
        { key: "audioHi", href: "/book#audio-hindi" },
        { key: "audioEn", href: "/book#audio-english" },
        { key: "pdfHi", href: "/book#pdf-hindi" },
        { key: "pdfEn", href: "/book#pdf-english" },
      ],
    },
    {
      key: "research",
      href: "/horoscope-research",
      also: ["/cricket-astrology"],
      children: [
        {
          key: "matches",
          href: "/horoscope-research/matches",
          children: CRICKET_SERIES.map((series) => ({
            key: series.key,
            href: `/horoscope-research/matches?competition=${series.men}`,
            children: SERIES_GENDERS.map((gender) => ({ key: gender, href: `/horoscope-research/matches?competition=${series[gender]}` })),
          })),
        },
        { key: "players", href: "/horoscope-research/players" },
        { key: "fixing", href: "/horoscope-research/fixing" },
      ],
    },
    { key: "kpChart", href: "/kp-chart" },
    { key: "nakshatraDasha", href: "/nakshatra-dasha" },
    { key: "contact", href: "/contact" },
    {
      key: "rules",
      href: "/rules",
      children: [
        { key: "spiritualRules", href: "/rules#spiritual" },
        { key: "cricketRules", href: "/rules#cricket" },
        { key: "shaniRules", href: "/rules#shani" },
      ],
    },
    {
      key: "predictionRecords",
      href: "/prediction-records",
      children: [{ key: "matches", href: "/prediction-records#cricket", children: seriesMenu("/prediction-records") }],
    },
    {
      key: "testimonials",
      href: "/testimonials",
      children: [{ key: "matches", href: "/testimonials#cricket", children: seriesMenu("/testimonials") }],
    },
    {
      key: "futureResearch",
      href: "/future-research",
      children: [
        { key: "footballAstro", href: "/future-research#football" },
        { key: "shareMarket", href: "/future-research#share-market" },
        { key: "bitcoinForex", href: "/future-research#bitcoin-forex" },
        { key: "lotteryNumber", href: "/future-research#lottery" },
      ],
    },
    { key: "krishna", href: "/krishna-consciousness" },
  ];
  if (showPremium) menu.splice(6, 0, { key: "premium", href: "/premium" });
  return menu;
}

/** The astrologer's private course portal (students sign in there; new students join through the contact form). */
export const COURSE_URL = "https://appastrocricket.com";

/**
 * "Learn Cricket Astrology": the contact page with the subject filled in, scrolled to the
 * questionnaire (the Google Form) when one is set up. `subject` is the localised subject line.
 */
export function learnPath(subject: string): string {
  return `/contact?subject=${encodeURIComponent(subject)}#questionnaire`;
}
