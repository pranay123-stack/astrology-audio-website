import {
  BookOpen,
  CalendarClock,
  ClipboardList,
  Compass,
  Crown,
  Flower2,
  GraduationCap,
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
import type { MenuNode } from "./nav";

type MenuKey = keyof Dict["menu"];

/**
 * The header's three dropdowns: Course (the astrologer's course, with its Matches, every match in one
 * place, and its live match practice: the three kundlis, the KP chart and the record), Learn (free lessons) and Research (astrologers). The
 * match tools are part of the course, never a separate prediction service. Home, the Student login
 * button and Contact stay plain links around them.
 */
export const NAV_GROUPS = ["course", "learn", "research"] as const;
export type NavGroupKey = (typeof NAV_GROUPS)[number];

/**
 * Which menu item goes in which dropdown, in the order shown there. The menu itself (siteMenu) keeps the
 * astrologer's items in his order; the header only groups them, so Admin, the footer and every page link
 * stay as they are.
 */
const GROUP_OF: Partial<Record<MenuKey, NavGroupKey>> = {
  latestMatches: "course",
  nakshatraDasha: "course",
  kpChart: "course",
  predictionRecords: "course",
  testimonials: "course",
  astroCricket: "learn",
  astrology: "learn",
  book: "learn",
  rules: "learn",
  premium: "learn",
  krishna: "learn",
  research: "research",
  futureResearch: "research",
};
const ORDER = Object.keys(GROUP_OF);
const rank = (n: MenuNode) => {
  const i = ORDER.indexOf(n.key);
  return i < 0 ? ORDER.length : i;
};

/** Shown first in a dropdown: the Course one opens with joining the course (the contact form, see MenuLink). */
const LEADS: Partial<Record<NavGroupKey, MenuNode[]>> = {
  course: [{ key: "joinCourse", href: "/contact#questionnaire" }],
};

/** Shortcuts shown in a dropdown besides its own items: astrologers also want the KP chart and the Fixing matches. */
const SHORTCUTS: Partial<Record<NavGroupKey, MenuNode[]>> = {
  research: [
    { key: "fixing", href: "/horoscope-research/fixing" },
    { key: "kpChart", href: "/kp-chart" },
  ],
};

export type NavEntry = { kind: "link"; node: MenuNode } | { kind: "group"; key: NavGroupKey; items: MenuNode[] };

/**
 * Home, Course, Learn, Research, Contact. A menu item not listed in GROUP_OF goes under Learn,
 * so a page added to the menu later is never missing from the header.
 */
export function groupMenu(menu: MenuNode[]): NavEntry[] {
  const groups = new Map<NavGroupKey, MenuNode[]>(NAV_GROUPS.map((g) => [g, []]));
  let home: MenuNode | undefined;
  let contact: MenuNode | undefined;
  for (const node of menu) {
    if (node.key === "home") home = node;
    else if (node.key === "contact") contact = node;
    else groups.get(GROUP_OF[node.key] ?? "learn")!.push(node);
  }
  for (const items of groups.values()) items.sort((a, b) => rank(a) - rank(b));
  for (const [g, extra] of Object.entries(SHORTCUTS) as [NavGroupKey, MenuNode[]][]) groups.get(g)!.push(...extra);
  for (const [g, lead] of Object.entries(LEADS) as [NavGroupKey, MenuNode[]][]) groups.get(g)!.unshift(...lead);
  return [
    ...(home ? [{ kind: "link" as const, node: home }] : []),
    ...NAV_GROUPS.map((key) => ({ kind: "group" as const, key, items: groups.get(key)! })),
    ...(contact ? [{ kind: "link" as const, node: contact }] : []),
  ];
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
