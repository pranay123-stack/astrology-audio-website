import Link from "next/link";
import { ArrowRight, ExternalLink, GraduationCap, Moon, Telescope, type LucideIcon } from "lucide-react";
import { COURSE_URL, learnPath } from "@/components/layout/nav";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { getDict, localePath } from "@/lib/i18n";
import type { Locale } from "@/lib/types";

type Door = {
  key: "predict" | "learn" | "research";
  icon: LucideIcon;
  /** The door's main button. */
  cta: string;
  /** A second, quieter button (the course portal for students). */
  extra?: { label: string; href: string };
  links: { label: string; href: string }[];
  tone: string;
};

/**
 * Three doors: the course (join it, free lessons), its live match practice (the three kundlis, the KP
 * chart and the record, part of the course) and research for astrologers. Each lists the pages that visitor came for, so nobody has to hunt the menu.
 */
export function AudienceDoors({ lang }: { lang: Locale }) {
  const t = getDict(lang);
  const h = t.home;
  const m = t.menu;
  const l = h.doorLinks;
  const doors: Door[] = [
    {
      key: "learn",
      icon: GraduationCap,
      cta: learnPath(t.learn.subject),
      extra: { label: t.nav.courseLogin, href: COURSE_URL },
      tone: "from-gold/20",
      links: [
        { label: l.lessons, href: "/latest-matches#course-teaching" },
        { label: l.planets, href: "/astrology/planets-bhav" },
        { label: m.book, href: "/book" },
        { label: m.rules, href: "/rules" },
        { label: l.videos, href: "/astro-cricket" },
      ],
    },
    {
      key: "predict",
      icon: Moon,
      cta: "/nakshatra-dasha",
      tone: "from-emerald-500/15",
      links: [
        { label: m.nakshatraDasha, href: "/nakshatra-dasha" },
        { label: m.kpChart, href: "/kp-chart" },
        { label: m.predictionRecords, href: "/prediction-records" },
        { label: m.latestMatches, href: "/latest-matches" },
        { label: m.testimonials, href: "/testimonials" },
      ],
    },
    {
      key: "research",
      icon: Telescope,
      cta: "/horoscope-research",
      tone: "from-sky-500/15",
      links: [
        { label: m.research, href: "/horoscope-research" },
        { label: l.players, href: "/horoscope-research/players" },
        { label: l.kpResearch, href: "/astrology/kp-research" },
        { label: m.fixing, href: "/horoscope-research/fixing" },
        { label: m.futureResearch, href: "/future-research" },
      ],
    },
  ];

  return (
    <section className="container-page py-14" aria-labelledby="doors-heading" data-testid="audience-doors">
      <SectionHeading id="doors-heading" eyebrow={h.doorsEyebrow} title={h.doorsTitle} description={h.doorsDesc} />
      <ul className="grid gap-5 md:grid-cols-3">
        {doors.map(({ key, icon: Icon, cta, extra, links, tone }) => {
          const d = h.doors[key];
          return (
            <li key={key} className={`card relative flex flex-col gap-4 overflow-hidden bg-gradient-to-b ${tone} to-transparent p-6`} data-testid={`door-${key}`}>
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-gold/40 bg-gold/15 text-gold-soft">
                  <Icon className="h-6 w-6" aria-hidden />
                </span>
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.18em] text-gold uppercase">{d.who}</p>
                  <h3 className="text-2xl leading-tight font-semibold">{d.title}</h3>
                </div>
              </div>
              <p className="text-sm text-ink/80">{d.body}</p>
              <ul className="divide-y divide-line border-y border-line">
                {links.map((x) => (
                  <li key={x.href}>
                    <Link href={localePath(lang, x.href)} className="group flex items-center justify-between gap-2 py-2.5 text-sm font-semibold hover:text-gold-soft">
                      {x.label}
                      <ArrowRight className="h-4 w-4 shrink-0 text-gold-soft transition group-hover:translate-x-1" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex flex-wrap gap-2">
                <Link href={localePath(lang, cta)} className="btn-gold" data-testid={`door-${key}-cta`}>
                  {d.cta}
                </Link>
                {extra && (
                  <a href={extra.href} target="_blank" rel="noopener noreferrer" className="btn-ghost" data-testid={`door-${key}-extra`}>
                    <ExternalLink className="h-4 w-4" aria-hidden /> {extra.label}
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
