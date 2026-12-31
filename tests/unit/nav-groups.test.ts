import { describe, expect, it } from "vitest";
import { siteMenu } from "@/components/layout/nav";
import { groupMenu, MENU_ICONS, quickLinks } from "@/components/layout/navGroups";
import { getDict } from "@/lib/i18n";

describe("grouped header menu", () => {
  const menu = siteMenu({ showPremium: true, youtube: "https://youtube.com/@x" });
  const entries = groupMenu(menu);

  it("is Home, then Matches, Course, Research and Learn dropdowns, then Contact (the Consult button)", () => {
    expect(entries.map((e) => (e.kind === "link" ? e.node.key : e.key))).toEqual(["home", "matches", "course", "research", "learn", "contact"]);
  });

  const group = (k: string) => {
    const g = entries.find((e) => e.kind === "group" && e.key === k);
    return g && g.kind === "group" ? g.items : [];
  };

  it("gives punters, students and researchers each their own dropdown; the prediction panel is in all three", () => {
    // Punters: the prediction panel, every match, the record, the messages, and asking for a prediction.
    expect(group("matches").map((n) => n.key)).toEqual(["nakshatraDasha", "latestMatches", "predictionRecords", "testimonials", "getPrediction"]);
    // Students: everything of the course, the student login last.
    expect(group("course").map((n) => n.key)).toEqual(["joinCourse", "courseTeaching", "nakshatraDasha", "latestMatches", "kpChart", "predictionRecords", "studentLogin"]);
    expect(group("course").at(-1)).toMatchObject({ href: "https://appastrocricket.com", external: true });
    // The research tools.
    expect(group("research").map((n) => n.key)).toEqual(["kpChart", "nakshatraDasha", "research", "fixing", "futureResearch"]);
    expect(group("research")[3]).toMatchObject({ href: "/horoscope-research/fixing" });
    expect(group("learn").map((n) => n.key)).toEqual(["astrology", "astroCricket", "book", "rules", "premium", "krishna"]);
    // Matches in Course is the same page with its leagues.
    expect(group("course")[3]).toBe(menu.find((m) => m.key === "latestMatches"));
    // Every page of the astrologer's menu is somewhere in the header.
    const shown = new Set(entries.flatMap((e) => (e.kind === "link" ? [e.node.key] : e.items.map((n) => n.key))));
    for (const m of menu) expect(shown, m.key).toContain(m.key);
  });

  it("puts a menu item it does not know under Learn, so nothing goes missing", () => {
    const withNew = groupMenu([...menu, { key: "about", href: "/about" }]);
    const learn = withNew.find((e) => e.kind === "group" && e.key === "learn");
    expect(learn && learn.kind === "group" && learn.items.at(-1)).toMatchObject({ key: "about" });
  });

  it("gives every grouped page an icon and a line in English and Hindi", () => {
    for (const e of entries) {
      if (e.kind !== "group") continue;
      for (const n of e.items) {
        expect(MENU_ICONS[n.key], n.key).toBeDefined();
        for (const lang of ["en", "hi"] as const) expect((getDict(lang).nav.desc as Record<string, string>)[n.key], `${lang} ${n.key}`).toBeTruthy();
      }
    }
  });

  it("offers a page's competitions as quick links instead of a 'Cricket Matches' level", () => {
    const latest = menu.find((m) => m.key === "latestMatches")!;
    expect(quickLinks(latest).map((n) => n.href)).toEqual(["/matches#t20-league", "/matches#t20-international", "/matches#odi", "/matches#course-teaching"]);
  });
});
