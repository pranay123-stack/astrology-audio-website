import { expect, test, type Page } from "@playwright/test";
import { gotoReady } from "./helpers";
import { readFileSync } from "node:fs";
import { E2E_ADMIN } from "../../playwright.config";

test.describe.configure({ mode: "serial" });

// A valid 1x1 PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function login(page: Page) {
  await gotoReady(page, "/admin/login");
  await page.getByLabel("Email").fill(E2E_ADMIN.email);
  await page.getByLabel("Password").fill(E2E_ADMIN.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
}

test("signed-out visitors are sent to the login page and wrong passwords fail", async ({ page }) => {
  await gotoReady(page, "/admin/episodes");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.getByLabel("Email").fill(E2E_ADMIN.email);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByTestId("login-error")).toContainText("Incorrect");
});

test("contact form message reaches the admin inbox", async ({ page }) => {
  await gotoReady(page, "/contact");
  await page.getByLabel("Your name").fill("Test Visitor");
  await page.getByLabel("Email").fill("visitor@example.com");
  await page.getByLabel("Message").fill("I would like to book a consultation please.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByTestId("contact-success")).toBeVisible();

  await login(page);
  await gotoReady(page, "/admin/messages");
  await expect(page.getByTestId("message").first()).toContainText("I would like to book a consultation");
});

test("admin creates, publishes, previews and unpublishes an episode", async ({ page, request }) => {
  await login(page);
  await expect(page.getByTestId("stats")).toContainText("Total episodes");
  await gotoReady(page, "/admin/episodes/new");

  await page.getByLabel("Title").fill("E2E Saturn Transit Reading");
  await expect(page.getByLabel("URL slug")).toHaveCount(0);
  await expect(page.getByLabel(/Episode notes/)).toHaveCount(0);
  await page.getByLabel("Category").selectOption({ label: "Planetary Transits" });
  await page.getByLabel("Short description").fill("An end-to-end test episode about Saturn.");

  // A disguised file is rejected by the server after upload.
  await page.getByTestId("audio-input").setInputFiles({ name: "fake.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("this is not audio at all") });
  await expect(page.getByRole("alert").filter({ hasText: /could not read|do not match/ })).toBeVisible();

  // A real file uploads, reports its duration, and can be previewed.
  await page.getByTestId("audio-input").setInputFiles({ name: "tone.mp3", mimeType: "audio/mpeg", buffer: readFileSync("seed/media/demo-tone-a.mp3") });
  await expect(page.getByTestId("audio-ready")).toBeVisible();
  await expect(page.getByLabel("Seconds")).toHaveValue("48");
  await expect(page.getByTestId("admin-audio-preview")).toBeVisible();
  await page.getByTestId("cover-input").setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("cover-ready")).toBeVisible();

  // Save as a draft first.
  await page.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);
  const id = /episodes\/([0-9a-f-]{36})/.exec(page.url())![1];

  // Drafts: hidden from the public, previewable by the admin.
  expect((await request.get(`/api/media/audio/${id}`)).status()).toBe(404);
  const adminPreview = await page.request.get(`/api/media/audio/${id}`, { headers: { range: "bytes=0-9" } });
  expect(adminPreview.status()).toBe(206);
  await gotoReady(page, "/astrology-audios/e2e-saturn-transit-reading");
  await expect(page.getByText("drifted out of orbit")).toBeVisible();

  // Publish from the list.
  await gotoReady(page, "/admin/episodes?q=E2E");
  const row = page.getByTestId("episode-row").filter({ visible: true }).filter({ hasText: "E2E Saturn" });
  await row.getByTestId("toggle-publish").click();
  await expect(row).toContainText("Live");

  await gotoReady(page, "/astrology-audios?category=planetary-transits");
  await expect(page.getByTestId("episode-card").filter({ visible: true }).filter({ hasText: "E2E Saturn Transit Reading" })).toBeVisible();
  expect((await request.get(`/api/media/audio/${id}`)).status()).toBe(200);

  await gotoReady(page, "/astrology-audios/e2e-saturn-transit-reading");
  await page.getByTestId("episode-play").filter({ visible: true }).click();
  await expect
    .poll(() => page.evaluate(() => (document.querySelector("[data-testid=site-audio]") as HTMLAudioElement).currentTime), { timeout: 10_000 })
    .toBeGreaterThan(0.5);

  // Unpublish: gone from the site and the audio route.
  await gotoReady(page, "/admin/episodes?q=E2E");
  await page.getByTestId("episode-row").filter({ visible: true }).filter({ hasText: "E2E Saturn" }).getByTestId("toggle-publish").click();
  await expect(page.getByTestId("episode-row").filter({ visible: true }).filter({ hasText: "E2E Saturn" })).toContainText("Draft");
  expect((await request.get(`/api/media/audio/${id}`)).status()).toBe(404);

  // Delete.
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("episode-row").filter({ visible: true }).filter({ hasText: "E2E Saturn" }).getByTestId("delete-episode").click();
  await expect(page.getByTestId("episode-row").filter({ visible: true }).filter({ hasText: "E2E Saturn" })).toHaveCount(0);
});

test("cricket episode requires match details and appears on the cricket page", async ({ page }) => {
  await login(page);
  await gotoReady(page, "/admin/episodes/new");
  await page.getByLabel("Title").fill("E2E Sixers v Heat Reading");
  await page.getByLabel("Category").selectOption({ label: "Cricket Astrology" });
  await expect(page.getByTestId("match-fields")).toBeVisible();
  await page.getByLabel("Short description").fill("An end-to-end cricket reading test.");
  await page.getByTestId("audio-input").setInputFiles({ name: "tone.mp3", mimeType: "audio/mpeg", buffer: readFileSync("seed/media/demo-tone-b.mp3") });
  await expect(page.getByTestId("audio-ready")).toBeVisible();
  await page.getByTestId("publish-checkbox").check();

  // Same team twice is refused.
  await page.getByLabel("Team A").selectOption({ label: "Sydney Sixers" });
  await page.getByLabel("Team B").selectOption({ label: "Sydney Sixers" });
  await page.getByLabel(/Match start/).fill("2030-01-05T19:15");
  await page.getByTestId("save-episode").click();
  await expect(page.getByText("Team A and Team B must be different")).toBeVisible();

  await page.getByLabel("Team B").selectOption({ label: "Brisbane Heat" });
  await page.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);

  await gotoReady(page, "/cricket-astrology?q=heat");
  const card = page.getByTestId("match-card").filter({ visible: true }).filter({ hasText: "E2E Sixers v Heat" });
  await expect(card).toBeVisible();
  // 7:15 pm Sydney time, shown in the site timezone.
  await expect(card).toContainText("7:15");
  await expect(card).toContainText("Sydney Sixers");
});

test("admin publishes a Hindi article-only post; premium article text never reaches visitors", async ({ page, request }) => {
  const ARTICLE = "## शनि ग्रह\n\nयह **परीक्षण** लेख है।\n\n- पहला बिंदु\n- दूसरा बिंदु";
  await login(page);
  await gotoReady(page, "/admin/episodes/new");
  await page.getByLabel("Title").fill("E2E Shani Lekh");
  await page.getByLabel("Category").selectOption({ label: "Planets (Grahas)" });
  await page.getByLabel("Short description").fill("A Hindi article about Shani, no audio.");
  await page.getByLabel("Article text").fill(ARTICLE);
  await page.getByTestId("article-preview-toggle").click();
  await expect(page.getByTestId("article-preview").locator("h2")).toHaveText("शनि ग्रह");
  await expect(page.getByTestId("article-preview").locator("li")).toHaveCount(2);
  await page.getByTestId("publish-checkbox").check();
  await page.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);

  // Listing: Article badge and a Read button instead of play.
  await gotoReady(page, "/astrology-audios?category=planets-grahas");
  const card = page.getByTestId("episode-card").filter({ visible: true, hasText: "E2E Shani Lekh" });
  await expect(card.getByTestId("article-badge")).toBeVisible();
  await expect(card.getByTestId("read-button")).toBeVisible();
  await expect(card.getByTestId("play-button")).toHaveCount(0);

  // Post page: formatted Hindi article, marked lang="hi", no audio player.
  await card.getByTestId("read-button").click();
  const body = page.getByTestId("article-body").filter({ visible: true });
  await expect(body).toHaveAttribute("lang", "hi");
  await expect(body.locator("h2")).toHaveText("शनि ग्रह");
  await expect(body.locator("strong")).toHaveText("परीक्षण");
  await expect(page.getByTestId("episode-play")).toHaveCount(0);

  // Premium article: visitors see the lock, and the text is not anywhere in the page.
  await gotoReady(page, "/admin/episodes/new");
  await page.getByLabel("Title").fill("E2E Premium Lekh");
  await page.getByLabel("Category").selectOption({ label: "Planets (Grahas)" });
  await page.getByLabel("Short description").fill("A premium Hindi article.");
  await page.getByLabel("Article text").fill("गुप्तप्रीमियमपाठ केवल पैकेज के लिए");
  await page.getByLabel("English heading").fill("E2E Premium Article");
  await page.getByLabel("English article").fill("SecretPremiumEnglishText for the package only");
  await page.getByLabel(/Premium episode/).check();
  await page.getByTestId("publish-checkbox").check();
  await page.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);
  const html = await (await request.get("/astrology-audios/e2e-premium-lekh")).text();
  expect(html).not.toContain("गुप्तप्रीमियमपाठ");
  await gotoReady(page, "/astrology-audios/e2e-premium-lekh");
  await expect(page.getByTestId("locked-article").filter({ visible: true })).toContainText("full premium package");
  expect(await page.content()).not.toContain("गुप्तप्रीमियमपाठ");
  // The translated premium article is protected the same way, on both language versions.
  for (const path of ["/astrology-audios/e2e-premium-lekh", "/hi/astrology-audios/e2e-premium-lekh"]) {
    expect(await (await request.get(path)).text()).not.toContain("SecretPremiumEnglishText");
  }
});

test("a post with an English version shows the right language on each site", async ({ page }) => {
  await login(page);
  await gotoReady(page, "/admin/episodes/new");
  await page.getByLabel("Title").fill("E2E Guru Lekh");
  await page.getByLabel("Category").selectOption({ label: "Planets (Grahas)" });
  await page.getByLabel("Short description").fill("गुरु ग्रह पर एक हिंदी लेख।");
  await page.getByLabel("Article text").fill("## गुरु\n\nहिंदी पाठ।");
  await expect(page.getByTestId("translation-fields")).toContainText("English version");
  await page.getByLabel("English heading").fill("E2E Jupiter Article");
  await page.getByLabel("English short summary").fill("An English article about Jupiter.");
  await page.getByLabel("English article").fill("## Jupiter\n\nEnglish text.");
  await page.getByTestId("publish-checkbox").check();
  await page.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);

  // English visitors get the English version, with a link to the Hindi one.
  await gotoReady(page, "/astrology-audios/e2e-guru-lekh");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("E2E Jupiter Article");
  const enBody = page.getByTestId("article-body").filter({ visible: true });
  await expect(enBody).toHaveAttribute("lang", "en");
  await expect(enBody.locator("h2")).toHaveText("Jupiter");
  await page.getByTestId("other-language-link").filter({ visible: true }).click();

  // Hindi visitors get the main (Hindi) text.
  await expect(page).toHaveURL(/\/hi\/astrology-audios\/e2e-guru-lekh$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("E2E Guru Lekh");
  await expect(page.getByTestId("article-body").filter({ visible: true }).locator("h2")).toHaveText("गुरु");

  // Search finds the post by its translated words too.
  await gotoReady(page, "/astrology-audios?q=jupiter");
  await expect(page.getByTestId("episode-card").filter({ visible: true, hasText: "E2E Jupiter Article" })).toBeVisible();
});

test("profile edits appear on the public about page", async ({ page }) => {
  await login(page);
  await gotoReady(page, "/admin/profile");
  await page.getByLabel("Display name").fill("E2E Astrologer");
  await page.getByLabel("Business or trading name").fill("E2E Astro Pty Ltd");
  await page.getByLabel("WhatsApp link").fill("https://wa.me/918981345111");
  await page.getByLabel("Amazon").fill("https://amzn.in/d/05ZrKozx");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();
  await gotoReady(page, "/about");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("E2E Astrologer");
  // WhatsApp on every page, and the book with its Amazon link.
  await expect(page.getByTestId("whatsapp-float")).toHaveAttribute("href", "https://wa.me/918981345111");
  await expect(page.getByTestId("book-buy")).toHaveAttribute("href", "https://amzn.in/d/05ZrKozx");
  await gotoReady(page, "/terms");
  await expect(page.getByText("E2E Astro Pty Ltd").first()).toBeVisible();
  await expect(page.getByTestId("whatsapp-float")).toBeVisible();

  // Hindi profile fields show on the Hindi site; empty ones fall back to English.
  await gotoReady(page, "/admin/profile");
  await page.locator("#hi-tagline").fill("ऑडियो के माध्यम से ज्योतिष");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();
  await gotoReady(page, "/hi/about");
  await expect(page.getByText("ऑडियो के माध्यम से ज्योतिष").first()).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("E2E Astrologer");
});

test("removing sample content clears the demo banner", async ({ page }) => {
  await login(page);
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("remove-demo").click();
  await expect(page.getByTestId("remove-demo")).toHaveCount(0);
  await gotoReady(page, "/");
  await expect(page.getByTestId("demo-banner")).toHaveCount(0);
  await gotoReady(page, "/cricket-astrology?when=all");
  await expect(page.getByTestId("match-card").filter({ visible: true })).toHaveCount(1); // only the E2E reading remains
});

test("admin pages fit a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  for (const path of ["/admin", "/admin/episodes", "/admin/episodes/new", "/admin/profile", "/admin/leagues", "/admin/messages", "/admin/site/book", "/admin/site/rules", "/admin/episodes/new?for=matches-ipl"]) {
    await gotoReady(page, path);
    // Nothing may extend past the right edge, except the scrollable nav and the episodes table.
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll("main *")].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && !el.closest("nav, table, .overflow-x-auto") && r.right > innerWidth + 1;
      }).length,
    );
    expect(clipped, path).toBe(0);
  }
});

test("sign out ends the session", async ({ page }) => {
  await login(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await gotoReady(page, "/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
});

test("admin posts a reel with photos, an MP4 and a YouTube link; premium video stays locked", async ({ page, request }) => {
  test.setTimeout(150_000);
  // The tests above use up the login rate limit (10 per 15 min per client), so sign in as another client.
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.0.0.25" });
  await login(page);
  await gotoReady(page, "/admin/episodes/new");
  await page.getByLabel("Title").fill("E2E Reel And Photos");
  await page.getByLabel("Category").selectOption({ label: "Vedic Astrology" });
  await page.getByLabel("Short description").fill("An end-to-end test of reels and photo galleries.");

  // A disguised file is refused; a real clip uploads and previews.
  await page.getByTestId("video-input").setInputFiles({ name: "fake.mp4", mimeType: "video/mp4", buffer: Buffer.from("definitely not a video file") });
  await expect(page.getByRole("alert").filter({ hasText: /do not match/ })).toBeVisible();
  await page.getByTestId("video-input").setInputFiles({ name: "reel.webm", mimeType: "video/webm", buffer: readFileSync("tests/fixtures/reel-clip.webm") });
  await expect(page.getByTestId("video-ready")).toBeVisible();
  await expect(page.getByTestId("admin-video-preview")).toBeVisible();
  // No cover was chosen, so a still from the video becomes the cover.
  await expect(page.getByTestId("thumb-note")).toContainText("taken from the video", { timeout: 20_000 });
  await expect(page.getByTestId("cover-ready")).toBeVisible();
  await page.getByTestId("format-reel").check();

  await page.getByTestId("gallery-input").setInputFiles([
    // Frames of the test clips: a 1x1 pixel image would not decode once resized.
    { name: "one.png", mimeType: "image/png", buffer: readFileSync("tests/fixtures/reel-frame.png") },
    { name: "two.jpg", mimeType: "image/jpeg", buffer: readFileSync("tests/fixtures/wide-frame.jpg") },
  ]);
  await expect(page.getByTestId("gallery-list").locator("li")).toHaveCount(2);

  await page.getByTestId("publish-checkbox").check();
  await page.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);
  const id = /episodes\/([0-9a-f-]{36})/.exec(page.url())![1];

  // Visitors stream the clip through the access-checked route, with byte ranges.
  const ranged = await request.get(`/api/media/video/${id}`, { headers: { range: "bytes=0-3" } });
  expect(ranged.status()).toBe(206);
  expect(ranged.headers()["content-type"]).toBe("video/webm");

  await gotoReady(page, "/astrology-audios?q=E2E%20Reel");
  const card = page.getByTestId("episode-card").filter({ visible: true }).filter({ hasText: "E2E Reel And Photos" });
  await expect(card.getByTestId("video-badge")).toContainText("Reel");
  await expect(card.getByTestId("photos-badge")).toBeVisible();
  await expect(card.getByTestId("watch-button")).toBeVisible();

  // The reel appears in the home page's reels strip, with its auto-made cover.
  await gotoReady(page, "/");
  const reel = page.getByTestId("reels-strip").getByTestId("reel-card").filter({ hasText: "E2E Reel And Photos" });
  await expect(reel).toBeVisible();
  await expect(reel.locator("img")).toHaveAttribute("src", /covers%2F/);

  await gotoReady(page, "/astrology-audios/e2e-reel-and-photos");
  const video = page.getByTestId("post-video");
  await expect(video).toBeVisible();
  // The browser really decodes it: 2-second clip, tall frame.
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
  expect(Math.round(await video.evaluate((v: HTMLVideoElement) => v.duration))).toBe(2);
  expect(await video.evaluate((v: HTMLVideoElement) => v.videoHeight > v.videoWidth)).toBe(true);

  const gallery = page.getByTestId("photo-gallery");
  await expect(gallery.getByRole("button", { name: /Open photo/ })).toHaveCount(2);
  // The photos really load (not just the markup). They are lazy, so bring them on screen first.
  await gallery.scrollIntoViewIfNeeded();
  await expect
    .poll(() => gallery.locator("img").evaluateAll((imgs) => imgs.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length), { timeout: 10_000 })
    .toBe(2);
  await gallery.getByRole("button", { name: "Open photo 1" }).click();
  const lightbox = page.getByTestId("photo-lightbox");
  await expect(lightbox).toContainText("1 / 2");
  await lightbox.getByRole("button", { name: "Next photo" }).click();
  await expect(lightbox).toContainText("2 / 2");
  await page.keyboard.press("Escape");
  await expect(lightbox).not.toBeVisible();

  // Same post in Hindi shows the Hindi labels.
  await gotoReady(page, "/hi/astrology-audios/e2e-reel-and-photos");
  await expect(page.getByTestId("photo-gallery")).toContainText("फ़ोटो");

  // Premium: the clip is refused to visitors and the page shows the lock instead of a player.
  await gotoReady(page, `/admin/episodes/${id}`);
  await page.getByLabel("Premium episode").check();
  await page.getByTestId("save-episode").click();
  await expect(page.getByTestId("form-message")).toContainText("saved");
  expect((await request.get(`/api/media/video/${id}`)).status()).toBe(403);
  await gotoReady(page, "/astrology-audios/e2e-reel-and-photos");
  await expect(page.getByTestId("locked-video")).toBeVisible();

  // MP4 is accepted too. (One test, one sign-in: the login is rate limited.)
  await gotoReady(page, "/admin/episodes/new");
  await page.getByTestId("video-input").setInputFiles({ name: "wide.mp4", mimeType: "video/mp4", buffer: readFileSync("tests/fixtures/wide-clip.mp4") });
  await expect(page.getByTestId("video-ready")).toBeVisible();

  // A YouTube link alone is enough to publish; unknown links are refused.
  await gotoReady(page, "/admin/episodes/new");
  await page.getByLabel("Title").fill("E2E YouTube Only");
  await page.getByLabel("Category").selectOption({ label: "Vedic Astrology" });
  await page.getByLabel("Short description").fill("A post that is only an embedded YouTube video.");
  await page.getByTestId("publish-checkbox").check();

  await page.getByLabel(/YouTube \/ Instagram link/).fill("https://vimeo.com/12345");
  await page.getByTestId("save-episode").click();
  await expect(page.getByText("Paste a YouTube or Instagram video link")).toBeVisible();

  await page.getByLabel(/YouTube \/ Instagram link/).fill("https://youtu.be/dQw4w9WgXcQ");
  await expect(page.getByTestId("video-link-ok")).toContainText("YouTube video recognised");
  await page.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);

  await gotoReady(page, "/astrology-audios/e2e-youtube-only");
  await expect(page.getByTestId("video-embed")).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0");
  await expect(page.getByRole("link", { name: "Watch on YouTube" })).toHaveAttribute("href", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  // Without a cover, the card uses the YouTube thumbnail.
  // Plain goto: waiting for "network idle" would wait on the external thumbnail.
  await page.goto("/astrology-audios?q=YouTube%20Only");
  await expect(page.getByTestId("episode-card").filter({ visible: true }).filter({ hasText: "E2E YouTube Only" }).locator("img")).toHaveAttribute("src", /i\.ytimg\.com/);
});

test("questionnaire (Google Form) on the contact page, Drive audiobook post, and the quote on the home page", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.0.0.26" });
  const FORM = "https://docs.google.com/forms/d/e/1FAIpQLSdAbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdEFG/viewform?usp=sf_link";
  const DRIVE = "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view?usp=sharing";

  // The astrologer's quote sits at the top of the home page in both languages.
  await gotoReady(page, "/");
  await expect(page.getByTestId("quotes-band")).toContainText("Kundali kabhi galat nahi bolti, either human ki ho ya match ki.");
  await expect(page.getByTestId("quotes-band")).toContainText("Amit Sharma");
  await expect(page.getByTestId("quotes-band")).not.toContainText("Everything is fixed by God");
  await gotoReady(page, "/hi");
  await expect(page.getByTestId("quotes-band")).toContainText("Kundali kabhi galat nahi bolti");
  await expect(page.getByTestId("quotes-band")).toContainText("पुस्तक");

  // No form link yet: no questionnaire section.
  await gotoReady(page, "/contact");
  await expect(page.getByTestId("questionnaire")).toHaveCount(0);

  await login(page);
  await gotoReady(page, "/admin/profile");
  await page.getByLabel("Google Form link").fill("https://docs.google.com/forms/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Paste the Google Form's link")).toBeVisible();
  await page.getByLabel("Google Form link").fill(FORM);
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();

  await gotoReady(page, "/contact");
  await expect(page.getByTestId("questionnaire-embed")).toHaveAttribute(
    "src",
    "https://docs.google.com/forms/d/e/1FAIpQLSdAbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdEFG/viewform?embedded=true",
  );
  await gotoReady(page, "/hi/contact");
  await expect(page.getByTestId("questionnaire")).toContainText("क्रिकेट ज्योतिष सीखना");

  // A Hindi title gets a readable address, which stays the same when the title changes.
  await gotoReady(page, "/admin/episodes/new");
  await page.getByLabel("Title").fill("सूर्य ग्रह परीक्षण");
  await page.getByLabel("Category").selectOption({ label: "Vedic Astrology" });
  await page.getByLabel("Short description").fill("हिंदी शीर्षक से पढ़ने योग्य वेब पता बनता है।");
  await page.getByLabel(/YouTube \/ Instagram link/).fill("https://youtu.be/dQw4w9WgXcQ");
  await page.getByTestId("publish-checkbox").check();
  await page.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);
  // After saving, the "new" page stays mounted but hidden, so pick the visible form.
  await page.getByLabel("Title").filter({ visible: true }).fill("सूर्य ग्रह नया शीर्षक");
  await page.getByTestId("save-episode").filter({ visible: true }).click();
  await expect(page.getByTestId("form-message").filter({ visible: true })).toContainText("saved");
  await gotoReady(page, "/astrology-audios/surya-grah-parikshan");
  await expect(page).toHaveURL(/\/astrology-audios\/surya-grah-parikshan$/);
  await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true })).toContainText("सूर्य ग्रह नया शीर्षक");

  // An audiobook kept in Google Drive.
  await gotoReady(page, "/admin/episodes/new");
  await page.getByLabel("Title").fill("E2E Audiobook From Drive");
  await page.getByLabel("Category").selectOption({ label: "Vedic Astrology" });
  await page.getByLabel("Short description").fill("An audiobook chapter that plays from Google Drive.");
  await page.getByLabel(/Google Drive link: one audio file/).fill(DRIVE);
  await expect(page.getByTestId("drive-link-ok")).toBeVisible();
  await page.getByLabel("Minutes").fill("95");
  await page.getByTestId("publish-checkbox").check();
  await page.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);

  await gotoReady(page, "/astrology-audios?q=Audiobook");
  const card = page.getByTestId("episode-card").filter({ visible: true }).filter({ hasText: "E2E Audiobook From Drive" });
  await expect(card.getByTestId("listen-button")).toBeVisible();
  await expect(card).toContainText("1 hr 35 min");
  await gotoReady(page, "/astrology-audios/e2e-audiobook-from-drive");
  await expect(page.getByTestId("drive-embed")).toHaveAttribute("src", "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/preview");
  await expect(page.getByRole("link", { name: "Open in Google Drive" })).toHaveAttribute("href", "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view");
});

test("book PDF post and an old video land on their menu pages", async ({ page, request }) => {
  test.setTimeout(150_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.0.0.31" });
  await login(page);

  // A chapter of the book in Hindi, as a PDF only.
  await gotoReady(page, "/admin/episodes/new");
  await page.getByLabel("Title").fill("E2E Book Chapter One");
  await page.getByLabel("Category").selectOption({ label: "Book (Hindi)" });
  await page.getByLabel("Short description").fill("The first chapter of the book as a PDF.");
  await page.getByTestId("pdf-input").setInputFiles({ name: "fake.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html>not a pdf</html>") });
  await page.getByTestId("publish-checkbox").check();
  await page.getByTestId("save-episode").click();
  await expect(page.getByRole("alert").filter({ hasText: /could not be verified|do not match/ }).first()).toBeVisible();
  await page.getByTestId("pdf-input").setInputFiles({ name: "chapter-1.pdf", mimeType: "application/pdf", buffer: readFileSync("tests/fixtures/book-sample.pdf") });
  await expect(page.getByTestId("pdf-ready")).toBeVisible();
  await page.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);

  await gotoReady(page, "/book");
  const chapter = page.getByTestId("book-pdf-hindi").getByTestId("episode-card").filter({ hasText: "E2E Book Chapter One" });
  await expect(chapter).toBeVisible();
  await expect(chapter).toContainText("PDF");
  await expect(page.getByTestId("book-audio-hindi").getByTestId("empty-state")).toBeVisible();
  await chapter.getByRole("link").first().click();
  await expect(page.getByTestId("pdf-block")).toBeVisible();
  const pdfHref = await page.getByTestId("pdf-download").getAttribute("href");
  const pdf = await request.get(pdfHref!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

  // An Astro Cricket video marked as old moves to Old Videos.
  await gotoReady(page, "/admin/episodes/new");
  await page.getByLabel("Title").fill("E2E Old Cricket Video");
  await page.getByLabel("Category").selectOption({ label: "Astro Cricket Videos" });
  await page.getByLabel("Short description").fill("An older Astro Cricket video podcast.");
  await page.getByLabel("…or YouTube / Instagram link").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await page.getByTestId("archived-checkbox").check();
  await page.getByTestId("publish-checkbox").check();
  await page.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);

  await gotoReady(page, "/astro-cricket/old-videos");
  await expect(page.getByTestId("topic-posts").getByTestId("episode-card").filter({ hasText: "E2E Old Cricket Video" })).toBeVisible();
  await gotoReady(page, "/astro-cricket/videos");
  await expect(page.getByTestId("episode-card").filter({ visible: true }).filter({ hasText: "E2E Old Cricket Video" })).toHaveCount(0);

  // Testimonials › Message proof: screenshots posted as photos show on the page and open full size.
  await gotoReady(page, "/admin/episodes/new");
  await page.getByLabel("Title").fill("E2E Messages After The Final");
  await page.getByLabel("Category").selectOption({ label: "Message Proof (IPL Men)" });
  await page.getByLabel("Short description").fill("Messages received after the final.");
  await page.getByTestId("gallery-input").setInputFiles([
    { name: "msg-1.png", mimeType: "image/png", buffer: readFileSync("tests/fixtures/reel-frame.png") },
    { name: "msg-2.jpg", mimeType: "image/jpeg", buffer: readFileSync("tests/fixtures/wide-frame.jpg") },
  ]);
  await expect(page.getByTestId("gallery-list").locator("li")).toHaveCount(2);
  await page.getByTestId("publish-checkbox").check();
  await page.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);
  await gotoReady(page, "/testimonials/ipl#ipl-men");
  const proof = page.getByTestId("testimonials-ipl-men").getByTestId("message-proof").filter({ hasText: "E2E Messages After The Final" });
  await expect(proof.locator("img")).toHaveCount(2);
  // The IPL page holds IPL only.
  await expect(page.getByTestId("testimonials-bbl-men")).toHaveCount(0);
  await expect(page.getByTestId("testimonials-ipl-women").getByTestId("message-proof")).toHaveCount(0);
});

test("admin is laid out like the website menu: a Book PDF added from its menu item lands on that page", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.0.0.41" });
  await login(page);
  await gotoReady(page, "/admin");
  const nav = page.getByTestId("admin-nav").filter({ visible: true });
  for (const item of ["Astrology", "Astro Cricket", "Book", "Rules", "Testimonials", "Krishna Consciousness"]) {
    await expect(nav.getByRole("link", { name: item, exact: true })).toBeVisible();
  }

  await gotoReady(page, "/admin/site/book");
  await page.getByTestId("add-book-pdf-hindi").filter({ visible: true }).click();
  await expect(page).toHaveURL(/for=book-pdf-hindi/);
  await page.waitForLoadState("networkidle");
  const form = page.getByTestId("episode-form").filter({ visible: true });
  await expect(form.getByTestId("slot-banner")).toContainText("Book");
  await expect(form.getByLabel("Category")).toHaveValue(/.+/);
  await expect(form.getByLabel("Category").locator("option:checked")).toHaveText("Book (Hindi)");
  // Only what a book PDF needs.
  await expect(form.getByTestId("pdf-fields")).toBeVisible();
  await expect(form.getByTestId("video-fields")).toHaveCount(0);
  await expect(form.getByTestId("article-fields")).toHaveCount(0);
  await expect(form.getByLabel("Audio file (optional)")).toHaveCount(0);
  await expect(form.getByTestId("publish-checkbox")).toBeChecked();

  await form.getByLabel("Title", { exact: true }).fill("E2E Book Hindi PDF");
  await form.getByLabel("Short description").fill("A test copy of the book.");
  await form.getByLabel(/Google Drive link to the PDF/).fill("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view");
  await form.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);

  await gotoReady(page, "/admin/site/book");
  await expect(page.getByTestId("slot-book-pdf-hindi").filter({ visible: true })).toContainText("E2E Book Hindi PDF");
  await gotoReady(page, "/book");
  await expect(page.locator("#pdf-hindi").filter({ visible: true })).toContainText("E2E Book Hindi PDF");

});

test("a Drive folder of chapters becomes one Book audio post with a chapter player", async ({ page }) => {
  // Reads the astrologer's real shared audiobook folder from Google Drive.
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.0.0.43" });
  await login(page);
  await gotoReady(page, "/admin/episodes/new?for=book-audio-english");
  await page.waitForLoadState("networkidle");
  const form = page.getByTestId("episode-form").filter({ visible: true });
  await form.getByLabel("Title", { exact: true }).fill("E2E Audiobook Chapters");
  await form.getByLabel("Short description").fill("The whole book, chapter by chapter.");
  await form.getByLabel(/Google Drive link: one audio file/).fill("https://drive.google.com/drive/folders/1pSZD-RDJ7Dj0A4t5q7fCRQyOhY5uthz4");
  await form.getByTestId("load-chapters").click();
  const chapters = form.getByTestId("chapters");
  await expect(chapters).toContainText("Chapters from Google Drive (17)", { timeout: 20_000 });
  await expect(chapters.getByLabel("Chapter 1 name")).toHaveValue("Opning credit");
  await expect(chapters.getByLabel("Chapter 17 name")).toHaveValue("Retail sample");
  await chapters.getByRole("button", { name: "Remove Retail sample" }).click();
  await chapters.getByLabel("Chapter 1 name").fill("Opening credit");
  await expect(chapters).toContainText("Chapters from Google Drive (16)");
  await form.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);
  await expect(page.getByTestId("chapters").filter({ visible: true })).toContainText("(16)");

  await gotoReady(page, "/en/book");
  const card = page.locator("#audio-english").filter({ visible: true }).getByTestId("episode-card").filter({ hasText: "E2E Audiobook Chapters" });
  await expect(card).toContainText("16 chapters");
  await card.getByRole("link", { name: "E2E Audiobook Chapters" }).first().click();
  const player = page.getByTestId("chapter-player").filter({ visible: true });
  await expect(player).toContainText("Chapter 1 of 16: Opening credit");
  await expect(player.getByTestId("drive-embed")).toHaveAttribute("src", "https://drive.google.com/file/d/1kM_kx6uFbywrhPXGrnlG7VEoCFhih2_H/preview");
  await player.getByRole("button", { name: "Next chapter" }).click();
  await expect(player).toContainText("Chapter 2 of 16: Chapter 01");
  await expect(player.getByTestId("drive-embed")).toHaveAttribute("src", "https://drive.google.com/file/d/1QFNwNCRuOBrR79nzCuS1eTuVfoNrD6Zk/preview");
  await player.getByRole("button", { name: /Ending credit/ }).click();
  await expect(player).toContainText("Chapter 16 of 16: Ending credit");
  await expect(player.getByRole("button", { name: "Next chapter" })).toBeDisabled();
});

test("Prediction Records by competition: BBL men's match audio added from its Add button lands under BBL Men only", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.0.0.44" });
  await login(page);
  await gotoReady(page, "/admin/site/testimonials");
  for (const id of ["bbl", "ipl", "t20", "odi"]) for (const gender of ["men", "women"]) await expect(page.getByTestId(`slot-testimonials-${id}-${gender}`).filter({ visible: true })).toContainText("Message proof");
  await gotoReady(page, "/admin/site/predictionRecords");
  for (const id of ["bbl", "ipl", "t20", "odi"]) for (const gender of ["men", "women"]) await expect(page.getByTestId(`slot-predictions-${id}-${gender}`).filter({ visible: true })).toBeVisible();
  await page.getByTestId("add-predictions-bbl-men").filter({ visible: true }).click();
  await page.waitForLoadState("networkidle");
  const form = page.getByTestId("episode-form").filter({ visible: true });
  await expect(form.getByLabel("Category").locator("option:checked")).toHaveText("Prediction Records");
  await expect(form.getByLabel("Competition").locator("option:checked")).toHaveText(/Big Bash/);
  await form.getByLabel("Title", { exact: true }).fill("E2E BBL Prediction Audio");
  await form.getByLabel("Short description").fill("The Sixers v Heat prediction.");
  await form.getByTestId("audio-input").setInputFiles({ name: "tone.mp3", mimeType: "audio/mpeg", buffer: readFileSync("seed/media/demo-tone-b.mp3") });
  await expect(form.getByTestId("audio-ready")).toBeVisible();
  await form.getByLabel("Team A").selectOption({ label: "Sydney Sixers" });
  await form.getByLabel("Team B").selectOption({ label: "Brisbane Heat" });
  await form.getByLabel(/Match start/).fill("2026-01-05T19:15");
  await form.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);

  await gotoReady(page, "/prediction-records");
  // The Nakshatra Dasha record leads the page; the e2e site keeps no prediction records, so it says none have settled.
  await expect(page.getByTestId("nak-record-section")).toContainText("Live T20 prediction record");
  await expect(page.getByTestId("nak-record-none")).toBeVisible();
  await expect(page.getByTestId("nak-record-cta")).toHaveAttribute("href", "/nakshatra-dasha");
  const nav = page.getByRole("navigation", { name: "Competitions" }).filter({ visible: true });
  await expect(nav.getByRole("link")).toHaveText(["BBL", "IPL", "T20", "ODI"]);
  await expect(page.getByTestId("predictions-bbl-men").getByTestId("episode-card").filter({ hasText: "E2E BBL Prediction Audio" }).filter({ visible: true })).toBeVisible();
  await expect(page.getByTestId("predictions-bbl-women").filter({ visible: true })).not.toContainText("E2E BBL Prediction Audio");
});

test("Matches: a BBL men's match added from its Add button gets its own match page under BBL only", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.0.0.45" });
  await login(page);
  await gotoReady(page, "/admin/site/latestMatches");
  for (const id of ["bbl", "ipl", "t20", "odi"]) for (const gender of ["men", "women"]) await expect(page.getByTestId(`slot-latest-${id}-${gender}`).filter({ visible: true })).toBeVisible();
  await expect(page.getByTestId("slot-latest-odi-women").filter({ visible: true })).toContainText("no teams yet");
  await page.getByTestId("add-latest-bbl-men").filter({ visible: true }).click();
  await page.waitForLoadState("networkidle");
  const form = page.getByTestId("episode-form").filter({ visible: true });
  await expect(form.getByLabel("Category").locator("option:checked")).toHaveText("Latest Matches");
  await expect(form.getByLabel("Competition").locator("option:checked")).toHaveText(/Big Bash League/);
  await form.getByLabel("Title", { exact: true }).fill("E2E Latest Sixers v Heat");
  await form.getByLabel("Short description").fill("A latest match for the menu test.");
  await form.locator("#article").fill("A short note on this match.");
  await form.getByLabel("Team A").selectOption({ label: "Sydney Sixers" });
  await form.getByLabel("Team B").selectOption({ label: "Brisbane Heat" });
  await form.getByLabel(/Match start/).fill("2030-02-05T19:15");
  await form.getByTestId("save-episode").click();
  await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);

  // Latest Matches is now Matches: the old address forwards, and the match has a page of its own.
  await gotoReady(page, "/latest-matches");
  await expect(page).toHaveURL(/\/matches$/);
  await expect(page.getByTestId("matches-group-t20-league").filter({ visible: true })).toBeVisible();
  await expect(page.getByTestId("matches-league-bbl").filter({ visible: true }).getByTestId("matches-league-count")).toHaveText(/\d+ match/);
  await gotoReady(page, "/matches/bbl");
  const card = page.locator('[data-testid="hub-match-card"][data-match="brisbane-heat-vs-sydney-sixers-2030-02-05"]').filter({ visible: true });
  await expect(page.getByTestId("league-coming").filter({ visible: true })).toContainText("Sydney Sixers");
  await expect(card).toBeVisible();
  await card.getByTestId("hub-match-open").click();
  await expect(page).toHaveURL(/\/matches\/bbl\/brisbane-heat-vs-sydney-sixers-2030-02-05$/);
  const detail = page.getByTestId("match-detail").filter({ visible: true });
  await expect(detail.getByTestId("match-header")).toContainText("Sydney Sixers");
  await expect(detail.getByTestId("match-read")).toContainText("E2E Latest Sixers v Heat");
  // The match kundli: the KP chart with the match and its start time (19:15 IST) filled in.
  const kundli = detail.getByTestId("match-kundli-link");
  await expect(kundli).toHaveAttribute("href", `/kp-chart?match=Sydney%20Sixers%20vs%20Brisbane%20Heat&at=${Date.parse("2030-02-05T13:45:00Z")}`);
  // Coming up and not on ESPN today: the 2nd and 3rd Kundli show here after the match.
  await expect(detail.getByTestId("match-prediction-later")).toBeVisible();
  // The post links back to its match page.
  await detail.getByTestId("match-read").getByRole("link", { name: "E2E Latest Sixers v Heat" }).first().click();
  await expect(page.getByTestId("episode-match-page").filter({ visible: true })).toHaveAttribute("href", "/matches/bbl/brisbane-heat-vs-sydney-sixers-2030-02-05");
  // Not under the women's league.
  await gotoReady(page, "/matches/wbbl");
  await expect(page.locator('[data-match="brisbane-heat-vs-sydney-sixers-2030-02-05"]').filter({ visible: true })).toHaveCount(0);
  // Old series addresses forward to their new pages.
  await gotoReady(page, "/latest-matches/t20");
  await expect(page).toHaveURL(/\/matches\/t20i$/);
  // Today's women's T20 international on ESPN (the recorded day) is listed with no post at all.
  await gotoReady(page, "/matches/wt20i");
  await expect(page.locator('[data-testid="hub-match-card"][data-match^="india-vs-south-africa-"]').filter({ visible: true }).first()).toBeVisible();

  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByTestId("mobile-toggle-latestMatches").click();
  const menu = page.locator("#mobile-menu");
  await expect(menu.getByRole("link", { name: "Course Teaching", exact: true })).toBeVisible();
  await menu.locator('a[href$="/matches/wodi"]').click();
  // ODI Women opens its own page, empty for now.
  await expect(page).toHaveURL(/\/matches\/wodi$/);
  // (Next keeps the previous page hidden in the document, so look at what is visible.)
  await expect(page.getByTestId("empty-state").filter({ visible: true })).toBeVisible();
  await expect(page.getByTestId("league-wodi").filter({ visible: true })).toHaveAttribute("aria-current", "page");
});

test("Players: the search narrows the cards as a name is typed, even misspelled", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.0.0.46" });
  await login(page);
  for (const name of ["Virat Kohli", "Rohit Sharma"]) {
    await gotoReady(page, "/admin/episodes/new?for=players");
    await page.waitForLoadState("networkidle");
    const form = page.getByTestId("episode-form").filter({ visible: true });
    await form.getByLabel("Title", { exact: true }).fill(`${name} – KP Horoscope`);
    await form.getByLabel("Short description").fill(`KP chart summary of ${name}.`);
    await form.locator("#article").fill("A short chart summary.");
    await form.getByTestId("save-episode").click();
    await expect(page).toHaveURL(/\/admin\/episodes\/[0-9a-f-]{36}/);
  }
  await gotoReady(page, "/horoscope-research/players");
  await page.waitForLoadState("networkidle");
  const search = page.getByTestId("player-search").filter({ visible: true });
  const cards = page.getByTestId("topic-posts").filter({ visible: true }).getByTestId("episode-card").filter({ visible: true });
  await expect(cards).toHaveCount(2);
  await search.fill("v");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Virat Kohli");
  await search.fill("kholi");
  await expect(cards).toContainText("Virat Kohli");
  await search.fill("rohith");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Rohit Sharma");
  await search.fill("zzzz");
  await expect(cards).toHaveCount(0);
  await expect(page.getByTestId("player-count").filter({ visible: true })).toContainText("No player found");
  await page.getByRole("button", { name: "Clear search" }).filter({ visible: true }).click();
  await expect(cards).toHaveCount(2);
});

test("offer popup: set up in Admin › Home, shown once to a visitor, and not again after closing", async ({ page, browser }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.0.0.47" });
  await login(page);
  await gotoReady(page, "/admin/site/home");
  const editor = page.getByTestId("popup-editor").filter({ visible: true });
  await expect(editor.getByTestId("popup-status")).toHaveText("Off");
  await editor.getByTestId("popup-enabled").check();
  await editor.getByLabel("Title, English site").fill("E2E Diwali offer");
  await editor.getByLabel("Title, Hindi site (optional)").fill("E2E दिवाली ऑफ़र");
  await editor.getByLabel("Text, English site").fill("20% off KP charts this week.");
  await editor.getByLabel("Button, English site").fill("Book now");
  await editor.getByLabel("Button link").fill("/contact");
  await editor.getByTestId("popup-delay").selectOption("5");
  await editor.getByTestId("popup-repeat").selectOption("24");
  await editor.getByTestId("popup-image-input").setInputFiles("tests/fixtures/reel-frame.png");
  await expect(editor.getByTestId("popup-image-ready")).toBeVisible();
  await expect(editor.getByTestId("popup-status")).toHaveText("On: visitors see it now");
  await editor.getByTestId("save-popup").click();
  await expect(page.getByTestId("content-message").filter({ visible: true }).first()).toContainText("Saved");

  const visitor = await browser.newPage();
  await gotoReady(visitor, "/");
  const popup = visitor.getByTestId("offer-popup");
  // Not straight away: only after 5 seconds on the website, counted across pages.
  await visitor.waitForTimeout(2000);
  await expect(popup).toHaveCount(0);
  await gotoReady(visitor, "/book");
  await expect(popup).toBeVisible({ timeout: 6_000 });
  await expect(popup).toContainText("E2E Diwali offer");
  await expect(popup.locator("img")).toHaveCount(1);
  await visitor.getByTestId("offer-close").click();
  await expect(popup).toHaveCount(0);
  await gotoReady(visitor, "/rules");
  await visitor.waitForTimeout(6500);
  await expect(visitor.getByTestId("offer-popup")).toHaveCount(0);
  await visitor.close();

  const hindi = await browser.newPage();
  await gotoReady(hindi, "/hi");
  await expect(hindi.getByTestId("offer-popup")).toContainText("E2E दिवाली ऑफ़र", { timeout: 10_000 });
  await hindi.getByTestId("offer-button").click();
  await expect(hindi).toHaveURL(/\/hi\/contact$/);
  await hindi.close();

  await gotoReady(page, "/admin/site/home");
  await page.getByTestId("popup-editor").filter({ visible: true }).getByTestId("popup-enabled").uncheck();
  await page.getByTestId("save-popup").filter({ visible: true }).click();
  await expect(page.getByTestId("content-message").filter({ visible: true }).first()).toContainText("Saved");
});

test("admin edits the Rules page, the Krishna essay and the home quote, and the website shows them", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.0.0.42" });
  await login(page);
  await gotoReady(page, "/admin/site/rules");
  const group = page.getByTestId("rules-group-spiritual").filter({ visible: true });
  await group.locator("summary").click();
  const first = group.getByTestId("rule-draft").first().getByLabel("Rule", { exact: true });
  const original = await first.inputValue();
  await first.fill("E2E: a changed rule");
  await page.getByTestId("save-rules").filter({ visible: true }).click();
  await expect(page.getByTestId("content-message").filter({ visible: true })).toContainText("Saved");
  await gotoReady(page, "/rules");
  await expect(page.getByTestId("rules-spiritual").filter({ visible: true })).toContainText("E2E: a changed rule");
  await expect(page.getByTestId("rules-spiritual").filter({ visible: true })).not.toContainText(original);

  await gotoReady(page, "/admin/site/krishna");
  await page.getByLabel("Closing line").filter({ visible: true }).fill("E2E closing line");
  await page.getByTestId("save-krishna").filter({ visible: true }).click();
  await expect(page.getByTestId("content-message").filter({ visible: true })).toContainText("Saved");
  await gotoReady(page, "/krishna-consciousness");
  await expect(page.getByText("E2E closing line").filter({ visible: true })).toBeVisible();

  await gotoReady(page, "/admin/site/home");
  await page.getByLabel("Quote").filter({ visible: true }).fill("E2E quote text");
  await page.getByTestId("save-quote").filter({ visible: true }).click();
  await expect(page.getByTestId("content-message").filter({ visible: true })).toContainText("Saved");
  await gotoReady(page, "/");
  await expect(page.getByTestId("quotes-band").filter({ visible: true })).toContainText("E2E quote text");

  // Put the text back for the other tests.
  await gotoReady(page, "/admin/site/home");
  await page.getByLabel("Quote").filter({ visible: true }).fill("Kundali kabhi galat nahi bolti, either human ki ho ya match ki.");
  await page.getByTestId("save-quote").filter({ visible: true }).click();
  await expect(page.getByTestId("content-message").filter({ visible: true })).toContainText("Saved");
});

test("the home page's wheel shows today's T20 match, with a team's captain once the site knows that team", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.0.0.48" });
  // Which match the wheel shows depends on the time of day (the ESPN recording is time-shifted), so read it from the wheel.
  await gotoReady(page, "/");
  const stage = page.getByTestId("hero-today");
  await expect(stage).toHaveAttribute("aria-label", /^Today's course practice match: .+ vs .+$/);
  const team = (await stage.getAttribute("aria-label"))!.replace(/^Today's course practice match: /, "").split(" vs ")[0];
  await expect(stage).not.toContainText("E2E Captain");

  // The site learns the team (with its captain) in Admin; the wheel then shows the captain's name and photo.
  await login(page);
  await gotoReady(page, "/admin/leagues");
  await page.getByRole("button", { name: "Add team" }).first().click();
  const editor = page.getByTestId("team-editor");
  await editor.getByLabel("Team name").fill(team);
  await editor.getByLabel("Short code").fill("E2E");
  await editor.getByLabel("Captain (optional)").fill("E2E Captain");
  await editor.locator('[data-testid$="-captain-photo-input"]').setInputFiles({ name: "captain.jpg", mimeType: "image/jpeg", buffer: readFileSync("tests/fixtures/wide-frame.jpg") });
  await expect(editor.locator('[data-testid$="-captain-photo-ready"]')).toBeVisible({ timeout: 30_000 });
  await editor.getByRole("button", { name: "Save team" }).click();
  await expect(page.getByTestId("team-editor")).toHaveCount(0);

  // No networkidle wait here: link prefetches can keep the network busy for 30 s; the assertions wait instead.
  await page.goto("/");
  const after = page.getByTestId("hero-today");
  await expect(after).toContainText("E2E Captain");
  await expect(after.getByRole("img", { name: "E2E Captain" })).toBeVisible();
});

test("Forgot password: linked from sign-in; the reset page refuses to work without a link from the email", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.0.0.49" });
  await page.goto("/admin/login");
  await page.getByTestId("forgot-password-link").click();
  await expect(page).toHaveURL(/\/admin\/forgot-password$/);
  await page.getByLabel("Email").fill("e2e-admin@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  // The e2e site runs in local mode, where the password is set from the command line instead.
  await expect(page.getByTestId("forgot-error")).toContainText("npm run setup:local");
  await page.goto("/admin/reset-password#access_token=x&refresh_token=y&type=recovery");
  await expect(page.getByTestId("reset-invalid")).toBeVisible();
  // The one-time tokens are wiped from the address bar.
  await expect(page).toHaveURL(/\/admin\/reset-password$/);
});

test("Tools: visitors get 3 free tries, then the member sign-in; the admin has full access", async ({ page }) => {
  // The site reads ESPN data recorded on 30 Dec 2026 at 10:59 IST, moved so that moment is now
  // (so this test is steady except within 4 hours after local midnight, when the finished match below falls on yesterday).
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.0.0.57" });
  await gotoReady(page, "/nakshatra-dasha");
  await expect(page.getByTestId("tool-tries-left")).toHaveText("Free tries left: 3 of 3");
  const card = (teams: string) => page.getByTestId("nak-match").filter({ hasText: teams });
  // Today's T20 and one-day matches as boxes (Tests and first-class matches are left out).
  await expect(card("Northern Districts vs Central Districts")).toBeVisible();
  // Only league matches are listed: international ones never appear.
  await expect(card("Australia vs New Zealand")).toHaveCount(0);
  await expect(card("Indonesia Women vs Philippines Women")).toHaveCount(0);
  await expect(card("South Africa Women vs India Women")).toHaveCount(0);
  // T20 only: one-day matches are not listed either, and a note says international T20 is coming.
  await expect(card("Ghani vs Markhor IT Solutions")).toHaveCount(0);
  await expect(card("Falcon Risers Hyderabad vs Tiigers Of Kolkata")).toHaveCount(0);
  await expect(page.getByTestId("nak-intl-note")).toContainText("International T20");
  // Before the toss the box says when the prediction opens; a finished match has none.
  await expect(card("Perth Scorchers vs Sydney Thunder").getByTestId("nak-closed")).toContainText("Prediction opens at");
  // A finished match offers its result instead; the e2e site keeps no records, so it says so.
  await expect(card("Northern Districts Women vs Central Districts Women").getByTestId("nak-see-result")).toContainText("Match ended");
  await expect(card("Northern Districts Women vs Central Districts Women").getByTestId("nak-show")).toHaveCount(0);
  await card("Northern Districts Women vs Central Districts Women").getByTestId("nak-see-result").click();
  await expect(page.getByTestId("nak-no-record")).toContainText("No prediction was recorded");
  await expect(page.getByTestId("tool-tries-left")).toHaveText("Free tries left: 3 of 3");
  // Any day can be picked from the calendar.
  await expect(page.getByTestId("nak-date")).toBeVisible();
  // A live match: the visitor sees the teams and the market reading only.
  await card("Northern Districts vs Central Districts").getByTestId("nak-show").click();
  await expect(page.getByTestId("nak-result")).toBeVisible();
  await expect(page.getByTestId("nak-teams")).toContainText("Northern Districts");
  // Three kundlis. 1st: the match chart, a link to the KP chart of the match start.
  await expect(page.getByTestId("nak-kundli")).toHaveAttribute("href", /^\/kp-chart\?match=Northern%20Districts%20vs%20Central%20Districts&at=\d+$/);
  // 2nd Kundli (the odds rule) needs the odds; the e2e site has no odds key, so it says so.
  await expect(page.getByTestId("nak-way-rule").getByTestId("nak-no-pick")).toContainText("No match-winner odds");
  // 3rd Kundli (the astrologer's pattern; open: ESPN shows the match live). With a pattern for the time it names a team
  // at 65% / 35%; otherwise it says there is none (the recording is time-shifted, so either).
  const pattern = page.getByTestId("nak-way-pattern");
  await expect(pattern.getByTestId("nak-pat-pick").or(pattern.getByTestId("nak-pattern-note"))).toBeVisible();
  if (await pattern.getByTestId("nak-pat-pick").isVisible()) {
    await expect(pattern.getByTestId("nak-pat-pick-percent")).toHaveText("65%");
    await expect(pattern.getByTestId("nak-pat-other-percent")).toHaveText("35%");
  } else {
    await expect(pattern.getByTestId("nak-pattern-note")).toContainText(/no reading|toss/);
  }
  // Never the dasha, the pattern itself, the toss or the odds.
  await expect(page.getByTestId("nak-toss-line")).toHaveCount(0);
  await expect(page.getByTestId("nak-market-line")).toHaveCount(0);
  await expect(page.getByTestId("nak-admin")).toHaveCount(0);
  await expect(page.getByTestId("nak-row")).toHaveCount(0);
  await expect(page.getByTestId("tool-tries-left")).toHaveText("Free tries left: 2 of 3");
  // Opening the same match again uses no try.
  await card("Northern Districts vs Central Districts").getByTestId("nak-show").click();
  await expect(page.getByTestId("tool-tries-left")).toHaveText("Free tries left: 2 of 3");
  await card("Canterbury vs Auckland").filter({ hasNotText: "Women" }).getByTestId("nak-show").click();
  await expect(page.getByTestId("nak-teams")).toContainText("Auckland");
  await expect(page.getByTestId("tool-tries-left")).toHaveText("Free tries left: 1 of 3");
  await card("Otago vs Wellington").filter({ hasNotText: "Women" }).getByTestId("nak-show").click();
  await expect(page.getByTestId("nak-teams")).toContainText("Otago");
  // No tries left: the tool asks for the member sign-in and refuses on the server.
  const locked = page.getByTestId("tool-locked");
  await expect(locked).toContainText("Your free tries are used up");
  // A fresh page asks the server again: a match already opened stays free with no tries left (e.g. to
  // see the pattern way when it opens). The recording has no fourth live match to show a refusal.
  await page.reload();
  await card("Northern Districts vs Central Districts").getByTestId("nak-show").click();
  await expect(page.getByTestId("nak-teams")).toContainText("Northern Districts");
  await expect(page.getByTestId("nak-error")).toHaveCount(0);
  // Member sign-in needs Supabase; the e2e site runs in local mode, so it says so.
  await locked.getByLabel("Email").fill("member@example.com");
  await locked.getByLabel("Password").fill("whatever-123");
  await locked.getByTestId("member-login-submit").click();
  await expect(page.getByTestId("member-login-error")).toContainText("Supabase");

  // The free tries are per tool: KP Chart still has all three.
  await gotoReady(page, "/kp-chart");
  await expect(page.getByTestId("tool-tries-left")).toHaveText("Free tries left: 3 of 3");

  // An administrator uses both tools without a limit.
  await login(page);
  await gotoReady(page, "/nakshatra-dasha");
  await expect(page.getByTestId("tool-member")).toContainText("Course student access");
  // The administrator sees the toss, the pattern and the full Nakshatra Dasha.
  await card("Northern Districts vs Central Districts").getByTestId("nak-show").click();
  await expect(page.getByTestId("nak-toss-line")).toContainText("Northern Districts, elected to field first");
  await expect(page.getByTestId("nak-bat-first")).toContainText("Central Districts bats first");
  await expect(page.getByTestId("nak-market-line")).toContainText("not connected");
  await expect(page.getByTestId("nak-admin")).toBeVisible();
  await expect(page.getByTestId("nak-name")).toBeVisible();
  await expect(page.getByTestId("nak-row").first()).toBeVisible();
  // "Create match kundli" opens the KP chart form with the match and its start filled in (India's
  // time until the ground's city is chosen).
  const at = Number(new URL((await page.getByTestId("nak-kundli").getAttribute("href"))!, "http://x").searchParams.get("at"));
  const ist = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(new Date(at));
  await page.getByTestId("nak-kundli").click();
  await expect(page).toHaveURL(/\/kp-chart\?match=/);
  await expect(page.getByTestId("kp-match-hint")).toBeVisible();
  await expect(page.locator("#kp-name")).toHaveValue("Northern Districts vs Central Districts");
  await expect(page.locator("#kp-date")).toHaveValue(ist.slice(0, 10));
  await expect(page.locator("#kp-time")).toHaveValue(ist.slice(-8));
  await gotoReady(page, "/nakshatra-dasha");
  // Finished matches stay open to the administrator.
  await card("Northern Districts Women vs Central Districts Women").getByTestId("nak-show").click();
  await expect(page.getByTestId("nak-teams")).toContainText("Northern Districts Women");
  await expect(page.getByTestId("nak-admin")).toBeVisible();
  await gotoReady(page, "/admin/members");
  await expect(page.getByRole("heading", { name: "Members" })).toBeVisible();
  await expect(page.getByText("not available in local mode")).toBeVisible();
});
