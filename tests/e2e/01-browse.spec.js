// Browsing: home, categories, counts, menu, search, filters, empty states, old URLs.
import { test, expect } from "@playwright/test";
import { adminApi } from "./helpers.js";

test("home page renders the concept: hero, index, selection, notes, terrain, service, contact sheet", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const r = await page.goto("/");
  expect(r.status()).toBe(200);
  await expect(page.locator(".eh-hero h1")).toContainText(/Tools for/i);
  // Phones: the search sits behind the header's search icon (one tap), as in the concept.
  await page.locator(".top-find").click();
  await expect(page.locator(".top-search input[name=q]")).toBeVisible();
  await expect(page.locator(".eh-hero .eh-btn")).toHaveAttribute("href", "/boutique");
  await expect(page.locator(".eh-index a").first()).toBeVisible();
  await expect(page.locator(".eh-pick .eh-btn")).toHaveAttribute("href", /^\/p\//);
  await expect(page.locator(".eh-num")).toHaveCount(5);
  await expect(page.locator(".eh-plate")).toHaveCount(2);
  await expect(page.locator(".eh-strip .pick-ring")).toHaveCount(1);
  expect(errors, errors.join("\n")).toEqual([]);
});

// Index counts: the number at the end of each department's annotation ("01 · 6", "3 →").
const indexCounts = (page) => page.locator(".eh-index a[href^='/']:not([href='/systeme'])").evaluateAll((as) =>
  as.map((a) => ({ href: a.getAttribute("href"), n: +((a.querySelector(".eh-mono")?.textContent || "").match(/(\d+)\D*$/) || [])[1] })));

test("every department count on the home page matches its category page", async ({ page }) => {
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
