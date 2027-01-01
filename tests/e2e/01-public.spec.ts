import { expect, test, type Page } from "@playwright/test";
import { gotoReady } from "./helpers";

const audioTime = (page: Page) => page.evaluate(() => (document.querySelector("[data-testid=site-audio]") as HTMLAudioElement).currentTime);
const audioState = (page: Page) =>
  page.evaluate(() => {
    const a = document.querySelector("[data-testid=site-audio]") as HTMLAudioElement;
    return { paused: a.paused, rate: a.playbackRate, time: a.currentTime, duration: a.duration };
  });

test("the grouped menu fits one line from laptop width up, without pushing the page sideways", async ({ page }) => {
  for (const width of [1024, 1280, 1920]) {
    for (const path of ["/en", "/hi"]) {
      await page.setViewportSize({ width, height: 900 });
      await gotoReady(page, path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} at ${width}`).toBeLessThanOrEqual(0);
      const nav = page.locator("header nav").filter({ visible: true });
      await expect(nav.getByRole("link", { name: path === "/en" ? "Consult" : "परामर्श", exact: true })).toBeInViewport();
      // One line: the header stays as tall as the logo row.
      expect((await nav.boundingBox())!.height, `${path} at ${width}`).toBeLessThan(56);
    }
  }
});

test("home page shows the main sections and the sample-content notice", async ({ page }) => {
  await gotoReady(page, "/");
  // Cricket leads: the hero's wheel holds today's league T20 match, then three doors (one per kind of visitor),
  // today's practice matches and the testimonials, the match readings, and the rest of the site below.
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Learn Cricket Astrology & KP");
  await expect(page.getByTestId("hero-today")).toHaveAttribute("href", "/nakshatra-dasha");
  // Live or still to start, depending on the time of day (the ESPN recording is time-shifted).
  await expect(page.getByTestId("hero-today")).toContainText(/Live now|Today's course practice match/);
  await expect(page.getByTestId("hero-today")).toHaveAttribute("aria-label", /^Today's course practice match: .+ vs .+$/);
  await expect(page.getByTestId("hero-today").locator(".animate-spin")).toHaveCount(0);
  const pro = page.getByTestId("home-astro-pro");
  await expect(pro).toContainText("Today's practice matches");
  await expect(pro.getByTestId("home-astro-matches").or(pro.getByTestId("home-astro-none"))).toBeVisible();
  await expect(page.getByTestId("home-astro-cta")).toHaveAttribute("href", "/nakshatra-dasha");
  // Punters, students and astrologers each get a door with their pages and one main button.
  await expect(page.getByTestId("door-predict-cta")).toHaveAttribute("href", "/nakshatra-dasha");
  await expect(page.getByTestId("door-learn-cta")).toHaveAttribute("href", "/contact?subject=Learning%20cricket%20astrology#questionnaire");
  await expect(page.getByTestId("door-learn-extra")).toHaveAttribute("href", "https://appastrocricket.com");
  await expect(page.getByTestId("door-research-cta")).toHaveAttribute("href", "/horoscope-research");
  for (const d of ["learn", "predict", "research"]) await expect(page.getByTestId(`door-${d}`).locator("ul a")).toHaveCount(5);
  // Testimonials sit right after the prediction section, but only render when the site has some.
  const order = await page.evaluate(() =>
    ["doors-heading", "astro-pro-heading", "testimonials-heading", "cricket-heading", "featured-heading", "mantra-heading", "about-heading"]
      .filter((id) => id !== "testimonials-heading" || document.getElementById(id))
      .map((id) => document.getElementById(id)?.getBoundingClientRect().top ?? -1),
  );
  expect(order.every((y, i) => y > 0 && (i === 0 || y > order[i - 1])), JSON.stringify(order)).toBe(true);
  // The menu, grouped so it fits one line: one dropdown per kind of visitor (punters, students, researchers,
  // free learners), then the gold Consult button (the contact page); no Student login button.
  const main = page.getByRole("navigation", { name: "Main" }).filter({ visible: true });
  expect(await main.getByRole("link").allInnerTexts()).toEqual(["Home", "Consult"]);
  expect(await main.getByRole("button").allInnerTexts()).toEqual(["Matches", "Course", "Research", "Learn Free"]);
  await expect(main.getByTestId("menu-consult")).toHaveAttribute("href", "/contact");
  await expect(main.getByTestId("menu-course")).toHaveCount(0);
  // The hero's main button is joining the course, then today's practice match (part of the course).
  await expect(page.getByTestId("hero-predict")).toHaveAttribute("href", "/nakshatra-dasha");
  await expect(page.getByTestId("hero-learn")).toHaveAttribute("href", "/contact?subject=Learning%20cricket%20astrology#questionnaire");
  await expect(page.getByTestId("kp-promo")).toHaveCount(0);
  await expect(page.getByTestId("demo-banner")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Latest in Astrology" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cricket Astrology", exact: true })).toBeVisible();
  await expect(page.getByTestId("match-card").filter({ visible: true })).toHaveCount(3);
  // One featured post with the next ones beside it, the KP chart and the book side by side, and the daily mantra.
  await expect(page.getByTestId("hero-stats")).toContainText("Lessons & videos");
  await expect(page.getByTestId("home-more-latest").locator("li")).toHaveCount(4);
  await expect(page.getByTestId("home-book").getByRole("link", { name: "Listen & read" })).toHaveAttribute("href", "/book");
  await expect(page.getByTestId("home-mantra").getByRole("link")).toHaveAttribute("href", "/rules");
  await expect(page.getByText(/not guarantee match outcomes/).first()).toBeVisible();
});

test("Hindi site: translated interface at /hi, and the switch keeps the page and filters", async ({ page }) => {
  await gotoReady(page, "/hi");
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("क्रिकेट ज्योतिष और KP सीखें");
  const nav = page.getByRole("navigation", { name: "मुख्य" }).filter({ visible: true });
  expect(await nav.getByRole("link").allInnerTexts()).toEqual(["होम", "परामर्श"]);
  expect(await nav.getByRole("button").allInnerTexts()).toEqual(["मैच", "कोर्स", "शोध", "फ़्री सीखें"]);
  // Menu links stay inside /hi.
  await expect(page.getByTestId("home-book").getByRole("link", { name: "सुनें और पढ़ें" })).toHaveAttribute("href", "/hi/book");
  await expect(page.getByTestId("hero-predict")).toHaveAttribute("href", "/hi/nakshatra-dasha");

  // English → Hindi on a filtered listing keeps the filters.
  await gotoReady(page, "/astrology-audios?category=planets-grahas&sort=popular");
  await page.getByTestId("language-switch").filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/hi\/astrology-audios\?category=planets-grahas&sort=popular$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ज्योतिष ज्ञान");

  // Hindi → English goes back to the plain address; /en/... is never used.
  await page.getByTestId("language-switch").filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/astrology-audios\?category=planets-grahas&sort=popular$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const res = await page.request.get("/en/contact", { maxRedirects: 0 });
  expect(res.status()).toBe(308);
  expect(res.headers().location).toMatch(/\/contact$/);

  // A Hindi-only post on the English site is labelled, and links to its Hindi page.
  await gotoReady(page, "/astrology-audios/sample-article-graha");
  // Every post can be shared on WhatsApp with its title and full address.
  await expect(page.getByTestId("share-whatsapp")).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=.*%2Fastrology-audios%2Fsample-article-graha$/);
  await expect(page.getByTestId("language-note").filter({ visible: true })).toContainText("available in Hindi only");

  // Unknown addresses get a 404 in the visitor's language.
  const missing = await page.goto("/hi/does-not-exist");
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("यह पेज अपनी कक्षा से भटक गया है");
});

test("Hindi first: a Hindi browser lands on the Hindi site, and a language choice is remembered", async ({ browser }) => {
  const context = await browser.newContext({ locale: "hi-IN", extraHTTPHeaders: { "accept-language": "hi-IN,hi;q=0.9,en;q=0.8" } });
  const page = await context.newPage();
  await gotoReady(page, "/about");
  await expect(page).toHaveURL(/\/hi\/about$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  // Choosing English sticks, even on the next full visit.
  await page.getByTestId("language-switch").filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/about$/);
  await gotoReady(page, "/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await context.close();

  // A page served from the CDN cache never reaches the server: the browser itself switches to Hindi.
  // (The header says English, so the server does not redirect; the browser language is Hindi.)
  const cached = await browser.newContext({ locale: "hi-IN", extraHTTPHeaders: { "accept-language": "en-US" } });
  const cachedPage = await cached.newPage();
  await cachedPage.goto("/contact");
  await expect(cachedPage).toHaveURL(/\/hi\/contact$/);
  await cached.close();

  // Search engines and English browsers are never redirected, and the redirect is never cached.
  const plain = await (await browser.newContext()).request.get("/about", { maxRedirects: 0 });
  expect(plain.status()).toBe(200);
  const hindi = await (await browser.newContext()).request.get("/about", { maxRedirects: 0, headers: { "accept-language": "hi", accept: "text/html" } });
  expect(hindi.status()).toBe(307);
  expect(hindi.headers()["cache-control"]).toContain("no-store");
});

test("audio really plays, survives navigation, and honours speed and seek", async ({ page }) => {
  await gotoReady(page, "/astrology-audios/sample-daily-astrology-reading");
  await page.getByTestId("episode-play").filter({ visible: true }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  await expect(mini.getByTestId("mini-player-title")).toHaveText("Sample: Daily Astrology Reading");
  await expect.poll(() => audioTime(page), { timeout: 10_000 }).toBeGreaterThan(1);

  const state = await audioState(page);
  expect(state.paused).toBe(false);
  expect(Math.round(state.duration)).toBe(48);

  await mini.getByLabel("Playback speed").selectOption("1.5");
  expect((await audioState(page)).rate).toBe(1.5);

  // Navigate with the header link: the same audio element keeps playing.
  const before = await audioTime(page);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Consult", exact: true }).click();
  await expect(page).toHaveURL(/\/contact$/);
  await expect(mini).toBeVisible();
  await expect.poll(() => audioTime(page)).toBeGreaterThan(before + 0.5);

  // Seek and pause.
  await mini.getByLabel("Seek").fill("30");
  await expect.poll(() => audioTime(page)).toBeGreaterThanOrEqual(30);
  await mini.getByTestId("mini-player-toggle").click();
  await expect.poll(async () => (await audioState(page)).paused).toBe(true);
});

test("premium audio is locked in the UI and refused by the server", async ({ page, request }) => {
  await gotoReady(page, "/astrology-audios/sample-vedic-astrology-nakshatras");
  await expect(page.getByTestId("locked-player").filter({ visible: true })).toBeVisible();
  await expect(page.getByTestId("episode-play").filter({ visible: true })).toHaveCount(0);

  // The locked player sends visitors to the astrologer for the full package.
  await page.getByTestId("premium-contact").filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/contact\?subject=Premium/);
  await expect(page.getByTestId("premium-note")).toContainText("Introduction to Nakshatras");
  await expect(page.getByLabel(/Subject/)).toHaveValue("Premium package: Sample: Introduction to Nakshatras");

  // Hiding the button is not the protection: the audio route itself refuses premium audio.
  // Filtered listings render at request time, so these ids reflect the current data.
  // Only the filtered listing cards: banners elsewhere on the page come from the build-time prerender.
  const ids = new Set<string>();
  for (const url of ["/astrology-audios?access=premium", "/cricket-astrology?access=premium&when=all"]) {
    await gotoReady(page, url);
    for (const card of await page.locator("[data-testid=match-card], [data-testid=episode-card]").filter({ visible: true }).all()) {
      ids.add((await card.getAttribute("data-episode-id"))!);
    }
  }
  expect(ids.size).toBe(2); // the two sample premium episodes
  for (const id of ids) {
    const res = await request.get(`/api/media/audio/${id}`, { maxRedirects: 0 });
    expect(res.status()).toBe(403);
  }
});

test("cricket page searches by team and splits upcoming and past matches", async ({ page }) => {
  await gotoReady(page, "/cricket-astrology");
  // The next-match card with its countdown now leads the cricket page.
  const next = page.getByTestId("hero-match").filter({ visible: true });
  await expect(next).toContainText("Next match prediction");
  await expect(next.getByTestId("countdown")).toBeVisible();
  await expect(page.getByTestId("match-card").filter({ visible: true })).toHaveCount(3);
  await page.getByLabel("Search team or match").fill("Demo Team C");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/q=Demo\+Team\+C/);
  await expect(page.getByTestId("match-card").filter({ visible: true })).toHaveCount(2);

  await gotoReady(page, "/cricket-astrology?when=past");
  await expect(page.getByTestId("match-card").filter({ visible: true })).toHaveCount(1);
  await expect(page.getByTestId("match-card").filter({ visible: true })).toContainText("Demo Team D");

  await gotoReady(page, "/cricket-astrology?access=premium&when=all");
  await expect(page.getByTestId("match-card").filter({ visible: true })).toHaveCount(1);

  await gotoReady(page, "/cricket-astrology?q=zzzz-nothing");
  await expect(page.getByTestId("empty-state").filter({ visible: true })).toBeVisible();
});

test("general page filters by category and keyword", async ({ page }) => {
  await gotoReady(page, "/astrology-audios?category=daily-astrology");
  await expect(page.getByRole("heading", { name: "Daily Astrology", level: 2 })).toBeVisible();
  await expect(page.getByTestId("episode-card").filter({ visible: true })).toHaveCount(2);
  await gotoReady(page, "/astrology-audios?q=nakshatras");
  await expect(page.getByTestId("episode-card").filter({ visible: true })).toHaveCount(1);

  // Type filter: only the types that exist are offered (the sample content has audio and articles).
  await gotoReady(page, "/astrology-audios");
  const chips = page.getByTestId("format-chips").filter({ visible: true });
  await expect(chips.getByRole("link")).toHaveText(["All", "Articles", "Audio"]);
  await chips.getByRole("link", { name: "Articles" }).click();
  await expect(page).toHaveURL(/\/astrology-audios\?format=article$/);
  const articleCards = page.getByTestId("episode-card").filter({ visible: true });
  await expect(articleCards.first()).toBeVisible();
  for (const card of await articleCards.all()) await expect(card.getByTestId("article-badge")).toBeVisible();
  await gotoReady(page, "/astrology-audios?format=audio");
  const audioCards = page.getByTestId("episode-card").filter({ visible: true });
  await expect(audioCards.first()).toBeVisible();
  await expect(audioCards.filter({ hasText: "Sample: Hindi Article (Planets)" })).toHaveCount(0);
});

test("a missing audio file shows a helpful error", async ({ page }) => {
  await page.route("**/api/media/audio/**", (route) => route.fulfill({ status: 404, body: '{"error":"Audio file is unavailable"}', contentType: "application/json" }));
  await gotoReady(page, "/astrology-audios/sample-full-moon-meditation");
  await page.getByTestId("episode-play").filter({ visible: true }).click();
  await expect(page.getByTestId("player-error")).toContainText("unavailable");
});

test("laptops get the grouped menu; narrower screens the Menu button and the bottom bar", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await gotoReady(page, "/kp-chart");
  const main = page.getByRole("navigation", { name: "Main" }).filter({ visible: true });
  await expect(main.getByTestId("menu-toggle-course")).toHaveClass(/text-gold-soft/);
  await expect(page.getByTestId("bottom-bar")).toBeHidden();
  await page.setViewportSize({ width: 900, height: 800 });
  await expect(main).toHaveCount(0);
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.locator("#mobile-menu").getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
});

test("mobile menu opens and navigates", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoReady(page, "/");
  // The bottom bar: the places people go most, one tap away.
  const bar = page.getByTestId("bottom-bar");
  await expect(bar.getByRole("link")).toHaveText(["Home", "Course", "KP Chart", "Learn"]);
  await bar.getByRole("link", { name: "KP Chart" }).click();
  await expect(page).toHaveURL(/\/kp-chart$/);
  await expect(bar.getByRole("link", { name: "KP Chart" })).toHaveAttribute("aria-current", "page");
  // The menu, grouped like the header, each page with a line on what it holds.
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByTestId("mobile-learn")).toBeVisible();
  await expect(page.getByTestId("mobile-course")).toHaveCount(0);
  for (const g of ["matches", "course", "research", "learn"]) await expect(page.getByTestId(`mobile-group-${g}`)).toBeVisible();
  await page.locator("#mobile-menu").getByTestId("menu-item-astroCricket").click();
  await expect(page).toHaveURL(/\/astro-cricket$/);
  await expect(page.locator("#mobile-menu")).toHaveCount(0);
  // Quick links open under a page.
  await page.getByTestId("bottom-menu").click();
  await page.getByTestId("mobile-toggle-research").click();
  await page.locator('#mobile-menu a[href$="/horoscope-research/matches?competition=ipl"]').click();
  await expect(page).toHaveURL(/\/horoscope-research\/matches\?competition=ipl$/);
  await expect(page.getByTestId("topic-tabs").getByRole("link", { name: /IPL · Men/ })).toHaveAttribute("aria-current", "page");
});

test("site menu: dropdowns lead to each section's pages, with their content", async ({ page }) => {
  await gotoReady(page, "/");
  const main = page.getByRole("navigation", { name: "Main" }).filter({ visible: true });
  await main.getByTestId("menu-toggle-learn").hover();
  const panel = page.getByTestId("menu-panel-learn");
  await expect(panel.getByTestId("menu-item-astrology")).toContainText("12 planets, 12 bhav and KP astrology");
  await panel.getByRole("link", { name: "12 Planets & 12 Bhav", exact: true }).click();
  await expect(page).toHaveURL(/\/astrology\/planets-bhav$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("12 Planets & 12 Bhav");
  await expect(page.getByTestId("topic-posts").getByTestId("episode-card").first()).toBeVisible();

  // The button opens a menu on touch screens too; Course opens with joining it, then its match practice pages,
  // and Research also offers the Fixing matches and the KP chart.
  await page.mouse.move(0, 600);
  await page.getByTestId("menu-toggle-course").click();
  const course = page.getByTestId("menu-panel-course").getByTestId(/^menu-item-/);
  await expect(course).toHaveCount(7);
  await expect(course.first()).toHaveAttribute("href", "/contact?subject=Learning%20cricket%20astrology#questionnaire");
  // Everything of the course: lessons, the prediction panel, Matches (every league one tap away), KP chart, record, student login.
  await expect(course.nth(1)).toHaveAttribute("href", "/matches#course-teaching");
  await expect(course.nth(2)).toHaveAttribute("href", "/nakshatra-dasha");
  await expect(course.nth(3)).toHaveAttribute("href", "/matches");
  await expect(page.getByTestId("menu-panel-course").getByTestId("quick-group-t20League").getByRole("link")).toHaveText(["T20 League", "IPL", "BBL", "WPL", "WBBL"]);
  await expect(page.getByTestId("menu-panel-course").getByTestId("quick-group-t20International").getByRole("link")).toHaveText(["T20 International", "Men", "Women"]);
  await expect(page.getByTestId("menu-panel-course").getByTestId("quick-group-seriesOdi").locator('a[href="/matches/wodi"]')).toHaveText("Women");
  await expect(course.last()).toHaveAttribute("href", "https://appastrocricket.com");
  await expect(course.last()).toHaveAttribute("target", "_blank");
  await page.keyboard.press("Escape");
  // Matches (for punters) opens with the prediction panel and ends with asking for a prediction.
  await page.getByTestId("menu-toggle-matches").click();
  const matches = page.getByTestId("menu-panel-matches").getByTestId(/^menu-item-/);
  await expect(matches.first()).toHaveAttribute("href", "/nakshatra-dasha");
  await expect(matches.last()).toHaveAttribute("href", "/contact?subject=Match%20prediction%20consultation#questionnaire");
  await expect(matches.last()).toHaveText(/Get match prediction/);
  await page.keyboard.press("Escape");
  await page.getByTestId("menu-toggle-course").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("menu-panel-course")).toHaveCount(0);
  await page.getByTestId("menu-toggle-research").click();
  await expect(page.getByTestId("menu-panel-research").getByTestId("menu-item-fixing")).toHaveAttribute("href", "/horoscope-research/fixing");
  await page.keyboard.press("Escape");
  await page.getByTestId("menu-toggle-learn").click();
  await expect(page.getByTestId("menu-panel-learn").getByRole("link", { name: /^(Audio|PDF) \(/ })).toHaveText(["Audio (Hindi)", "Audio (English)", "PDF (Hindi)", "PDF (English)"]);
  await page.keyboard.press("Escape");

  // Each section has a page with a hero and cards for its sub-pages.
  await gotoReady(page, "/astrology");
  await expect(page.getByTestId("hub-planets-bhav")).toContainText("12 Planets & 12 Bhav");
  await gotoReady(page, "/astro-cricket");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Astro Cricket");
  await expect(page.getByTestId("hub-old-videos")).toBeVisible();
  await gotoReady(page, "/book");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("A Spiritual Punter, Bookie & Astrologer");
  for (const id of ["audio-hindi", "audio-english", "pdf-hindi", "pdf-english"]) await expect(page.getByTestId(`book-${id}`)).toBeVisible();
  await gotoReady(page, "/horoscope-research/matches?competition=bbl");
  await expect(page.getByTestId("topic-posts").getByTestId("episode-card").first()).toBeVisible();
  await gotoReady(page, "/horoscope-research/players");
  await expect(page.getByTestId("empty-state")).toBeVisible();

  // The astrologer's rules, in his words: 7 spiritual (with planet and chakra), 9 cricket, 9 Shani.
  await page.getByTestId("menu-toggle-learn").click();
  await page.getByTestId("menu-panel-learn").getByRole("link", { name: "Shani Rules", exact: true }).click();
  await expect(page).toHaveURL(/\/rules#shani$/);
  await expect(page.getByTestId("rules-spiritual").getByTestId("rule")).toHaveCount(7);
  await expect(page.getByTestId("rules-cricket").getByTestId("rule")).toHaveCount(9);
  await expect(page.getByTestId("rules-shani").getByTestId("rule")).toHaveCount(9);
  await expect(page.getByTestId("rules-spiritual").getByTestId("rule").first()).toContainText("Mooladhar Chakra");
  await expect(page.getByTestId("rules-cricket")).toContainText("LPL or CPL");
  await expect(page.getByTestId("rules-shani").getByTestId("rule").last()).toContainText("Sab ho raha hai, I am doing nothing.");

  // Future Research Topics: four topics, each "coming soon" until the astrologer posts.
  await page.getByTestId("menu-toggle-research").click();
  await page.getByTestId("menu-panel-research").getByRole("link", { name: "Bitcoin & Forex Market" }).click();
  await expect(page).toHaveURL(/\/future-research#bitcoin-forex$/);
  for (const id of ["football", "share-market", "bitcoin-forex", "lottery"]) await expect(page.getByTestId(`future-${id}`).getByTestId("future-soon")).toBeVisible();

  // Krishna Consciousness: the astrologer's essay, with 12% luck and 88% karma.
  await page.getByTestId("menu-toggle-learn").click();
  await page.getByTestId("menu-panel-learn").getByTestId("menu-item-krishna").click();
  await expect(page).toHaveURL(/\/krishna-consciousness$/);
  await expect(page.getByTestId("luck-karma")).toContainText("12%");
  await expect(page.getByTestId("luck-karma")).toContainText("88%");
  await expect(page.getByTestId("krishna-essay")).toContainText("Yahi Krishna Consciousness hai.");
});

test("KP chart: birth details give a South Indian chart whose items open in the centre box, and can be edited", async ({ page }) => {
  await gotoReady(page, "/kp-chart");
  await page.fill("#kp-name", "Public test");
  await page.fill("#kp-date", "2000-01-01");
  await page.fill("#kp-time", "17:30:00");
  await page.locator("summary").click();
  await page.fill("#kp-lat", "28.6139");
  await page.fill("#kp-lon", "77.2090");
  await page.getByTestId("kp-submit").click();
  const chart = page.getByTestId("kp-chart");
  await expect(chart).toBeVisible({ timeout: 30_000 });
  // 1 Jan 2000, 12:00 UT: KP New mean ayanamsa is exactly 23°46'00", shown as 23°45'59".
  await expect(chart).toContainText(`KP New | 23°45'59"`);
  // 13 planets and 12 cusps, each its own button inside the 12 sign boxes.
  await expect(page.getByTestId("kp-grid").locator("button")).toHaveCount(25);
  await expect(page.getByTestId("kp-planets-table").locator("tbody tr")).toHaveCount(13);
  await expect(page.getByTestId("kp-aspects-table").locator("tbody tr")).toHaveCount(9);
  await expect(page.getByTestId("kp-strength-table")).toContainText("Opposition lords");
  // The header shows the birth moment, the ascendant and the coordinates.
  await expect(page.getByTestId("kp-header")).toContainText("True Asc");
  await expect(page.getByTestId("kp-header")).toContainText("28.6139°N, 77.2090°E");

  // Picking a house ranks its significators with their levels.
  await page.getByTestId("kp-house-select").selectOption("1");
  await expect(page.getByTestId("kp-strength-table")).toContainText("Rank");
  await expect(page.getByTestId("kp-strength-table").locator("tbody tr").first()).toContainText(/L[1-4]/);
  await page.getByTestId("kp-house-select").selectOption("0");
  await expect(page.getByTestId("kp-strength-table").locator("tbody tr")).toHaveCount(9);

  // Tapping a cusp shows its details inside the chart's centre box; Back restores the centre.
  const details = page.getByTestId("kp-details");
  await expect(details).toContainText("Public test");
  await expect(details).toContainText("28.6139°N, 77.2090°E");
  await page.getByTestId("kp-item-c1").click();
  await expect(page.getByTestId("kp-item-c1")).toHaveAttribute("aria-pressed", "true");
  await expect(details).toContainText(/^I – \w+ \d\d°\d\d'\d\d"/);
  await expect(details).toContainText("Sub lord");
  await page.getByTestId("kp-item-Mo").click();
  await expect(details).toContainText(/^Mo – /);
  await page.getByTestId("kp-details-back").click();
  await expect(details).toContainText("Public test");

  await expect(page.getByTestId("kp-dasha").locator("li")).not.toHaveCount(0);

  // Editing reopens the form with the same details; changing the time redraws the chart.
  await page.getByTestId("kp-actions").click();
  await page.getByTestId("kp-edit").click();
  await expect(page.locator("#kp-name")).toHaveValue("Public test");
  await expect(page.locator("#kp-time")).toHaveValue("17:30:00");
  await page.fill("#kp-time", "05:30:00");
  await page.getByTestId("kp-submit").click();
  await expect(chart).toContainText(/05:30:00 am/i, { timeout: 30_000 });

  // Starting over returns to an empty form.
  await page.getByTestId("kp-actions").click();
  await page.getByTestId("kp-new-chart").click();
  await expect(page.getByTestId("kp-form")).toBeVisible();
  await expect(page.locator("#kp-name")).toHaveValue("");
});

// Needs saved charts (Supabase with accounts on), so it runs only against such a build:
// KP_LIVE_URL=http://localhost:3470, a production build pointed at the real database. It deletes
// the chart it makes.
test("KP chart: saved without sign-in, opened and listed by anyone, edited in place and deleted by its maker", async ({ page, browser }) => {
  const base = process.env.KP_LIVE_URL;
  test.skip(!base, "needs KP_LIVE_URL (a build with saved charts)");
  await page.goto(`${base}/kp-chart`);
  await page.fill("#kp-name", "Public test");
  await page.fill("#kp-date", "2000-01-01");
  await page.fill("#kp-time", "17:30:00");
  await page.locator("summary").click();
  await page.fill("#kp-lat", "28.6139");
  await page.fill("#kp-lon", "77.2090");
  await page.getByTestId("kp-submit").click();
  await expect(page.getByTestId("kp-chart")).toBeVisible({ timeout: 30_000 });

  // Saved at once: the chart has its own link, and its maker gets the notes.
  await expect(page).toHaveURL(/\/kp-chart\/[0-9a-f-]{36}$/);
  const link = page.url();
  try {
    await expect(page.getByTestId("kp-saved")).toBeVisible();
    await page.getByTestId("kp-actions").click();
    await page.getByTestId("kp-share").click();
    await expect(page.getByTestId("kp-share-url")).toHaveValue(link);

    // Anyone else (another browser, not signed in) opens it: the chart, but no notes or editing.
    const other = await browser.newContext();
    const visitor = await other.newPage();
    await visitor.goto(link);
    await expect(visitor.getByTestId("kp-chart")).toContainText("Public test", { timeout: 30_000 });
    await expect(visitor.getByTestId("kp-saved")).toHaveCount(0);
    await visitor.getByTestId("kp-actions").click();
    await expect(visitor.getByTestId("kp-share")).toBeVisible();
    await expect(visitor.getByTestId("kp-edit")).toHaveCount(0);
    await expect(visitor.getByTestId("kp-delete")).toHaveCount(0);
    // ... and every chart is listed for everyone.
    await visitor.goto(`${base}/kp-chart/all`);
    await visitor.getByTestId("kp-browse-search").fill("Public test");
    await expect(visitor.getByTestId("kp-chart-list").locator(`a[href="${new URL(link).pathname}"]`).first()).toBeVisible({ timeout: 15_000 });
    await other.close();

    // Its maker edits it in place: same link, new time.
    await page.getByTestId("kp-actions").click();
    await page.getByTestId("kp-edit").click();
    await page.fill("#kp-time", "05:30:00");
    await page.getByTestId("kp-submit").click();
    await expect(page.getByTestId("kp-chart")).toContainText(/05:30:00 am/i, { timeout: 30_000 });
    await expect(page.getByText("Chart updated")).toBeVisible();
    expect(page.url()).toBe(link);
  } finally {
    // Its maker deletes it, so the test leaves nothing behind in the database.
    await page.goto(link);
    await expect(page.getByTestId("kp-chart")).toBeVisible({ timeout: 30_000 });
    page.once("dialog", (d) => void d.accept());
    await page.getByTestId("kp-actions").click();
    await page.getByTestId("kp-delete").click();
    await expect(page).toHaveURL(/\/kp-chart$/);
  }
  await page.goto(link);
  await expect(page.getByTestId("kp-link-state").filter({ visible: true })).toContainText("This chart does not exist or was deleted.", { timeout: 15_000 });
});

test("KP chart: the place field suggests towns as you type, misspelt too, and a click fills it in", async ({ page }) => {
  await gotoReady(page, "/kp-chart");
  await page.locator("#kp-place").pressSequentially("kalkatta", { delay: 30 });
  const list = page.getByTestId("kp-places");
  // The first suggestion request also loads the place list on the server.
  await expect(list.getByRole("option").first()).toContainText("Kolkata, West Bengal, India", { timeout: 15_000 });
  await list.getByRole("option").first().click();
  await expect(page.getByTestId("kp-chosen")).toContainText("Kolkata, West Bengal, India");
  await expect(page.locator("#kp-lat")).toHaveValue("22.5626");
  await expect(page.locator("#kp-zone")).toHaveValue("Asia/Kolkata");
  await expect(list).toHaveCount(0);

  // Two letters are enough; arrow keys and Enter pick a suggestion.
  await page.locator("#kp-place").fill("");
  await page.locator("#kp-place").pressSequentially("mu", { delay: 30 });
  await expect(list.getByRole("option").first()).toContainText("Mumbai");
  await page.locator("#kp-place").press("ArrowDown");
  await page.locator("#kp-place").press("Enter");
  await expect(page.getByTestId("kp-chosen")).toContainText("Mumbai, Maharashtra, India");
});

test("KP chart: the new-chart page shows the form", async ({ page }) => {
  await gotoReady(page, "/kp-chart/new");
  await expect(page.getByTestId("kp-form")).toBeVisible();
  await expect(page.getByTestId("kp-submit")).toBeVisible();
});

test("KP chart: a missing chart's link says so", async ({ page }) => {
  await gotoReady(page, "/kp-chart/00000000-0000-4000-8000-000000000000");
  await expect(page.getByTestId("kp-link-state")).toContainText("This chart does not exist or was deleted.", { timeout: 15_000 });
  await page.getByTestId("kp-link-state").getByRole("button", { name: "New chart" }).click();
  await expect(page.getByTestId("kp-form")).toBeVisible();
  await expect(page).toHaveURL(/\/kp-chart$/);
});

test("New Year greeting: festive popup in English and Hindi, fits a phone, closes", async ({ page }) => {
  // The test build switches the greeting off by date; ?greeting=preview shows it anyway.
  await gotoReady(page, "/en");
  await page.waitForTimeout(1800);
  await expect(page.getByTestId("new-year-popup")).toHaveCount(0);

  await page.setViewportSize({ width: 375, height: 740 });
  await gotoReady(page, "/en?greeting=preview");
  const popup = page.getByTestId("new-year-popup");
  await expect(popup).toBeVisible({ timeout: 5_000 });
  await expect(popup.getByRole("heading", { name: "Welcome 2027" })).toBeVisible();
  await expect(popup).toContainText("Happy New Year");
  const box = (await popup.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  expect(box.y + box.height).toBeLessThanOrEqual(740);
  for (const id of ["new-year-button", "new-year-thanks", "new-year-close"]) await expect(popup.getByTestId(id)).toBeInViewport();
  await popup.getByTestId("new-year-thanks").click();
  await expect(popup).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("new-year-2027-closed"))).not.toBeNull();

  await gotoReady(page, "/hi?greeting=preview");
  const hindi = page.getByTestId("new-year-popup");
  await expect(hindi).toContainText("नववर्ष की हार्दिक शुभकामनाएँ", { timeout: 5_000 });
  await hindi.getByTestId("new-year-button").click();
  await expect(page).toHaveURL(/\/hi\/contact/);
  await expect(page.getByTestId("new-year-popup")).toHaveCount(0);
});
