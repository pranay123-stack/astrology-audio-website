import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/config";
import { episodeHref } from "@/lib/episodes";
import { localePath, LOCALES } from "@/lib/i18n";
import { getEpisodes } from "@/lib/queries";
import { LEAGUE_SLUGS, postMatchHref } from "@/lib/match-hub";
import { CRICKET_SERIES } from "@/lib/topics";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteConfig.url;
  const pages = [
    "/",
    "/astrology",
    "/astrology/planets-bhav",
    "/astrology/kp-research",
    "/astro-cricket",
    "/astro-cricket/videos",
    "/astro-cricket/old-videos",
    "/book",
    "/horoscope-research",
    "/horoscope-research/matches",
    "/horoscope-research/players",
    "/horoscope-research/fixing",
    "/kp-chart",
    "/nakshatra-dasha",
    "/rules",
    "/matches",
    "/prediction-records",
    "/testimonials",
    "/future-research",
    "/krishna-consciousness",
    "/cricket-astrology",
    "/astrology-audios",
    "/premium",
    "/about",
    "/contact",
    "/privacy",
    "/terms",
    "/disclaimer",
    ...LEAGUE_SLUGS.map((l) => `/matches/${l}`),
    ...["/prediction-records", "/testimonials"].flatMap((page) => CRICKET_SERIES.map((s) => `${page}/${s.id}`)),
  ];
  const { items } = await getEpisodes({ sort: "latest" });
  // Each match page once (a match with several posts has one page).
  const matchPages = [...new Set(items.filter((e) => !e.is_demo).map(postMatchHref).filter((h): h is string => !!h))];
  // Every page exists in English and Hindi; each entry lists both versions as alternates.
  const languages = (path: string) => ({ en: `${base}${localePath("en", path)}`, hi: `${base}${localePath("hi", path)}` });
  const strip = (url: string) => (url === "/" ? "" : url);
  return [
    ...pages.flatMap((p) =>
      LOCALES.map((lang) => ({
        url: `${base}${strip(localePath(lang, p))}`,
        changeFrequency: "weekly" as const,
        priority: p === "/" ? 1 : 0.7,
        alternates: { languages: languages(p) },
      })),
    ),
    ...matchPages.flatMap((p) =>
      LOCALES.map((lang) => ({
        url: `${base}${localePath(lang, p)}`,
        changeFrequency: "weekly" as const,
        priority: 0.6,
        alternates: { languages: languages(p) },
      })),
    ),
    // Sample episodes are excluded; they are placeholders, not real content.
    ...items
      .filter((e) => !e.is_demo)
      .flatMap((e) =>
        LOCALES.map((lang) => ({
          url: `${base}${episodeHref(e, lang)}`,
          lastModified: e.updated_at,
          changeFrequency: "monthly" as const,
          priority: 0.6,
          alternates: { languages: languages(episodeHref(e)) },
        })),
      ),
  ];
}
