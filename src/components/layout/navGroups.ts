import {
  BookOpen,
  CalendarClock,
  ClipboardList,
  Compass,
  Crown,
  Flower2,
  GraduationCap,
  KeyRound,
  MessageSquareQuote,
  Moon,
  Orbit,
  Radio,
  ScrollText,
  Sparkles,
  Telescope,
  Video,
  type LucideIcon,
} from "lucide-react";
import { createElement } from "react";
import type { Dict } from "@/lib/i18n";
import { COURSE_URL, type MenuNode } from "./nav";

type MenuKey = keyof Dict["menu"];

/**
 * The header's four dropdowns, one per kind of visitor:
 *   Matches  – for punters: the prediction panel, every match, the record and the messages, and
 *              asking the astrologer for a prediction;
 *   Course   – for students: joining, the lessons and every match tool of the course;
 *   Research – the astrologer's research tools: KP chart, Nakshatra Dasha, horoscope research;
 *   Learn    – free lessons.
 * A page can sit in more than one dropdown (the prediction panel is in Matches, Course and Research).
 * Home and Contact (the gold Consult button) stay plain links around them.
 */
export const NAV_GROUPS = ["matches", "course", "research", "learn"] as const;
export type NavGroupKey = (typeof NAV_GROUPS)[number];

/** Each dropdown's pages, in the order shown. */
const GROUPS: Record<NavGroupKey, MenuKey[]> = {
  matches: ["nakshatraDasha", "latestMatches", "predictionRecords", "testimonials", "getPrediction"],
  course: ["joinCourse", "courseTeaching", "nakshatraDasha", "latestMatches", "kpChart", "predictionRecords", "studentLogin"],
  research: ["kpChart", "nakshatraDasha", "research", "fixing", "futureResearch"],
  learn: ["astrology", "astroCricket", "book", "rules", "premium", "krishna"],
};

/** Dropdown pages that are not top-level items of the site menu. */
const EXTRA: Partial<Record<MenuKey, MenuNode>> = {
  joinCourse: { key: "joinCourse", href: "/contact#questionnaire" },
  getPrediction: { key: "getPrediction", href: "/contact#questionnaire" },
  courseTeaching: { key: "courseTeaching", href: "/matches#course-teaching" },
  studentLogin: { key: "studentLogin", href: COURSE_URL, external: true },
  fixing: { key: "fixing", href: "/horoscope-research/fixing" },
};

export type NavEntry = { kind: "link"; node: MenuNode } | { kind: "group"; key: NavGroupKey; items: MenuNode[] };

/**
 * Home, Matches, Course, Research, Learn, Contact. A menu item in no dropdown goes under Learn,
 * so a page added to the menu later is never missing from the header. (Premium is listed only
 * while the menu has it.)
 */
export function groupMenu(menu: MenuNode[]): NavEntry[] {
  const byKey = new Map(menu.map((n) => [n.key, n]));
  const placed = new Set<string>(Object.values(GROUPS).flat());
  const groups = NAV_GROUPS.map((key) => ({
    kind: "group" as const,
    key,
    items: GROUPS[key].flatMap((k) => {
      const n = byKey.get(k) ?? EXTRA[k];
      return n ? [n] : [];
    }),
  }));
  const learn = groups.find((g) => g.key === "learn")!;
  for (const n of menu) if (n.key !== "home" && n.key !== "contact" && !placed.has(n.key)) learn.items.push(n);
  const home = byKey.get("home");
  const contact = byKey.get("contact");
  return [...(home ? [{ kind: "link" as const, node: home }] : []), ...groups, ...(contact ? [{ kind: "link" as const, node: contact }] : [])];
}

/**
 * Quick links under an item: its sub-pages, with a "Cricket Matches" level replaced by its competitions
 * (BBL, IPL, T20, ODI), which is what a visitor is looking for. (Matches already lists T20 League,
 * T20 International and ODI directly.)
 */
export function quickLinks(node: MenuNode): MenuNode[] {
  return (node.children ?? []).flatMap((c) => (c.key === "matches" && c.children ? c.children : [c]));
}

/**
 * Whether a page's quick links show their own sub-links too: Matches does (T20 League: IPL, BBL,
 * WPL, WBBL · T20 International: Men, Women · ODI: Men, Women), so each league is one tap away.
 */
export const quickLinksNested = (node: MenuNode) => node.key === "latestMatches";

/** An icon for every page in the menu. */
export const MENU_ICONS: Partial<Record<MenuKey, LucideIcon>> = {
  joinCourse: GraduationCap,
  getPrediction: Sparkles,
  courseTeaching: GraduationCap,
  studentLogin: KeyRound,
  latestMatches: Radio,
  predictionRecords: ClipboardList,
  testimonials: MessageSquareQuote,
  fixing: Orbit,
  astrology: Sparkles,
  astroCricket: Video,
  book: BookOpen,
  rules: ScrollText,
  premium: Crown,
  krishna: Flower2,
  research: Telescope,
  futureResearch: CalendarClock,
  kpChart: Compass,
  nakshatraDasha: Moon,
};

export const iconFor = (key: MenuKey): LucideIcon => MENU_ICONS[key] ?? Sparkles;

/** A menu page's icon as an element (works in server and client components). */
export const menuIcon = (key: MenuKey, className: string) => createElement(iconFor(key), { className, "aria-hidden": true });
