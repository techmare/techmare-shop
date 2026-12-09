// Browsing: home, categories, counts, menu, search, filters, empty states, old URLs.
import { test, expect } from "@playwright/test";
import { adminApi } from "./helpers.js";

test("home page on a desktop renders the concept: hero, index, selection, notes, founder, service, contact sheet", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.setViewportSize({ width: 1280, height: 900 }); // the desktop homepage (phones get .pm, below)
  const r = await page.goto("/");
  expect(r.status()).toBe(200);
  await expect(page.locator(".eh-hero h1")).toContainText(/Tools for/i);
  await expect(page.locator(".pm")).toBeHidden();
  await expect(page.locator(".top-search input[name=q]")).toBeVisible();
  await expect(page.locator(".eh-hero .eh-btn")).toHaveAttribute("href", "/boutique");
  await expect(page.locator(".eh-index a").first()).toBeVisible();
  await expect(page.locator(".eh-pick .eh-btn-line")).toHaveAttribute("href", /^\/p\//);
  await expect(page.locator(".eh-pick form button")).toHaveText("Ajouter au panier");
  // Neuf and Occasion one click from the hero; the founder replaces the empty Terrain frame; no placeholders.
  await expect(page.locator(".eh-hero .eh-door")).toHaveCount(2);
  await expect(page.locator("#eh-founder")).toContainText("Casablanca");
  await expect(page.locator("#eh-service")).toHaveText("Comment on vend");
  await expect(page.locator(".eh-desk")).not.toContainText(/À paraître|Emplacement|à venir\)/);
  await expect(page.locator(".eh-num")).toHaveCount(5);
  await expect(page.locator(".eh-plate")).toHaveCount(2);
  await expect(page.locator(".eh-strip .pick-ring")).toHaveCount(1);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("home page on a phone: one photo at a time, nine numbered sections, desktop layout hidden", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/");
  await expect(page.locator(".eh-desk")).toBeHidden();
  await expect(page.locator(".pm-hero h1")).toContainText(/Tools for/i);
  await expect(page.locator(".pm-search input[name=q]")).toBeVisible();
  await expect(page.locator(".pm-lab")).toHaveCount(8);
  await expect(page.locator(".pm-door")).toHaveCount(2);
  await expect(page.locator(".pm-rayons a").first()).toBeVisible();
  await expect(page.locator(".pm-sheet .pick-ring")).toHaveCount(1);
  // The circled frame is in view before any swipe.
  expect(await page.locator(".pm-sheet li").nth(1).getAttribute("class")).toBe("on");
  // Nothing wider than the screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
  // Every hero price is readable (the name shortens, the price never does).
  for (const t of await page.locator(".pm-tag span:last-child").all()) await expect(t).toContainText(/\d DH$/);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("phone hero carousel advances by itself, follows a swipe, and stays still under reduced motion", async ({ page }) => {
  await page.goto("/");
  const car = page.locator("[data-carousel]");
  if (!(await car.count())) test.skip();
  const at = () => car.evaluate((c) => Math.round(c.scrollLeft / c.clientWidth));
  const on = () => page.locator(".pm-bar").evaluateAll((bs) => bs.findIndex((b) => b.classList.contains("on")));
  expect(await at()).toBe(0);
  await expect.poll(at, { timeout: 7000 }).toBe(1);
  await expect.poll(on).toBe(1);
  // Swipe by hand to the last slide: the bars follow.
  const n = await page.locator(".pm-slide").count();
  await car.evaluate((c, k) => c.scrollTo({ left: k * c.clientWidth }), n - 1);
  await expect.poll(on).toBe(n - 1);
  // Reduced motion: no automatic movement.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.waitForTimeout(5000);
  expect(await at()).toBe(0);
});

test("phone home search uses the suggestions and submits", async ({ page }) => {
  await page.goto("/");
  const q = page.locator(".pm-search input[name=q]");
  await q.fill("sony");
  await q.press("Enter");
  await expect(page).toHaveURL(/\?q=sony/);
  await expect(page.locator(".grid .card-wrap").first()).toBeVisible();
});

// Index counts: the number at the end of each department's annotation ("01 · 6", "3 →").
const indexCounts = (page) => page.locator(".eh-index a[href^='/']:not([href='/systeme'])").evaluateAll((as) =>
  as.map((a) => ({ href: a.getAttribute("href"), n: +((a.querySelector(".eh-mono")?.textContent || "").match(/(\d+)\D*$/) || [])[1] })));

test("every department count on the home page matches its category page", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 }); // the desktop homepage (phones get .pm, below)
  await page.goto("/");
  const links = await indexCounts(page);
  expect(links.length).toBeGreaterThan(3);
  for (const { href, n } of links) {
    await page.goto(href);
    await expect(page.locator(".grid .card-wrap"), href).toHaveCount(n);
  }
});

test("category counts match the catalogue in the database", async ({ page }) => {
  const { data } = await adminApi("GET", "/products");
  const live = data.filter((p) => p.active && p.stock > 0 && p.category === "objectif").length;
  await page.goto("/objectifs");
  await expect(page.locator(".grid .card-wrap")).toHaveCount(live);
});

test("phone menu opens, lists the families and closes", async ({ page }) => {
  await page.goto("/");
  await page.locator('a[href="#menu"]').first().click();
  const panel = page.locator(".drawer-panel");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("Objectifs");
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/#menu$/);
});

test("search finds products, tolerates a typo and explains an empty result", async ({ page }) => {
  await page.goto("/?q=sony");
  const names = await page.locator(".grid .card .name").allTextContents();
  expect(names.length).toBeGreaterThan(0);
  await page.goto("/?q=sonny%20a7");
  await expect(page.locator(".grid .card-wrap").first()).toBeVisible();
  await page.goto("/?q=zzqxwv");
  await expect(page.getByText("Aucun résultat")).toBeVisible();
});

test("search suggestions API returns matching products", async ({ request }) => {
  const r = await request.get("/api/search?q=a7");
  expect(r.ok()).toBeTruthy();
  const { results } = await r.json();
  expect(results.some((x) => /A7 IV/i.test(x.name))).toBeTruthy();
});

test("used page lists only used items and the brand filter narrows the list", async ({ page }) => {
  await page.goto("/occasion");
  const total = await page.locator(".grid .card-wrap").count();
  expect(total).toBeGreaterThan(0);
  await expect(page.locator(".grid .card .cond:not(.occasion)")).toHaveCount(0);
  await page.goto("/occasion?brand=Canon");
  const canon = await page.locator(".grid .card-wrap").count();
  expect(canon).toBeGreaterThan(0);
  expect(canon).toBeLessThan(total);
  for (const n of await page.locator(".grid .card .name").allTextContents()) expect(n).toMatch(/canon|eos|rf/i);
});

test("breadcrumbs link back to the category", async ({ page }) => {
  await page.goto("/p/sony-fe-24-70mm-f-2-8-gm");
  const crumbs = page.locator("nav.crumbs");
  await expect(crumbs).toContainText("Accueil");
  await crumbs.getByRole("link", { name: "Objectifs" }).click();
  await expect(page).toHaveURL(/\/objectifs$/);
});

test("old addresses redirect and unknown products return 404", async ({ request }) => {
  const r = await request.get("/?cat=objectif", { maxRedirects: 0 });
  expect(r.status()).toBe(301);
  expect(r.headers().location).toBe("/objectifs");
  const missing = await request.get("/p/nothing-here");
  expect(missing.status()).toBe(404);
});

test("homepage notes lead to the real guides; a FAQ link opens its answer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 }); // the desktop homepage (phones get .pm, below)
  await page.goto("/");
  const notes = page.locator('.eh-notes a[href^="/guides/"]');
  await expect(notes).not.toHaveCount(0);
  await notes.first().click();
  await expect(page).toHaveURL(/\/guides\//);
  await page.goto("/faq");
  const id = await page.locator("details[id^=q-]").first().getAttribute("id");
  await page.goto(`/faq#${id}`);
  await expect(page.locator(`details#${id}`)).toHaveAttribute("open", "");
});
