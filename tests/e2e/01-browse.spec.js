// Browsing: home, categories, counts, menu, search, filters, empty states, old URLs.
import { test, expect } from "@playwright/test";
import { adminApi } from "./helpers.js";

test("home page on a desktop renders the concept: hero, facts, arrivals board, arrivals, steps, condition report, big footer", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.setViewportSize({ width: 1280, height: 900 });
  const r = await page.goto("/");
  expect(r.status()).toBe(200);
  await expect(page.locator(".h3-hero h1")).toHaveText(/Test it\.\s*Then pay\./);
  await expect(page.locator(".top-search input[name=q]")).toBeVisible();
  await expect(page.locator(".h3-cta a").first()).toHaveAttribute("href", "#arrivages");
  await expect(page.locator(".h3-cta .wa-btn")).toHaveAttribute("href", /^https:\/\/wa\.me\//);
  // The hero tag is a real item with its real price, circled once.
  await expect(page.locator(".h3-tag a")).toHaveAttribute("href", /^\/p\//);
  await expect(page.locator(".h3-tag b")).toContainText(/\d DH$/);
  await expect(page.locator(".h3 .pick-ring")).toHaveCount(1);
  await expect(page.locator(".h3-facts li")).toHaveCount(4);
  await expect(page.locator(".h3-board")).toHaveAttribute("href", "/nouveautes");
  const cards = page.locator("#arrivages .card-wrap");
  expect(await cards.count()).toBeGreaterThan(3);
  expect(await cards.count()).toBeLessThanOrEqual(8);
  await expect(page.locator("[data-budget]")).toBeVisible();
  await expect(page.locator("[data-stack-ctl]")).toBeHidden();
  await expect(page.locator(".h3-steps li")).toHaveCount(3);
  await expect(page.locator(".h3-report")).toHaveAttribute("href", /^\/p\//);
  await expect(page.locator(".h3 .sec-label")).toHaveCount(5);
  await expect(page.locator(".h3-returns")).toContainText("Livraison et retours");
  // The delivery fee shows only in the cart, once a city is typed.
  await expect(page.locator(".h3")).not.toContainText(/\d+ DH de livraison|livraison \d+ DH|\+ livraison/i);
  await expect(page.locator(".foot-big")).toContainText("TECHMARE");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("home page on a phone: the arrivals are a stack you step through, nothing wider than the screen", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/");
  await expect(page.locator(".h3-hero h1")).toContainText("Test it.");
  const ctl = page.locator("[data-stack-ctl]");
  await expect(ctl).toBeVisible();
  const pos = ctl.locator("[data-stack-pos]");
  await expect(pos).toHaveText(/^01 \/ 0\d$/);
  await expect(ctl.locator("[data-stack-prev]")).toBeDisabled();
  await ctl.locator("[data-stack-next]").click();
  await expect(pos).toHaveText(/^02 \//);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("the budget slider hides arrivals above the chosen price", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  const input = page.locator("[data-budget] input");
  const prices = await page.locator("#arrivages .card-wrap").evaluateAll((cs) => cs.map((c) => +c.dataset.price));
  const cut = [...prices].sort((a, b) => a - b)[Math.floor(prices.length / 2)];
  await input.evaluate((el, v) => { el.value = String(v); el.dispatchEvent(new Event("input", { bubbles: true })); }, cut);
  const v = +(await input.inputValue());
  const shown = await page.locator("#arrivages .card-wrap:not([hidden])").evaluateAll((cs) => cs.map((c) => +c.dataset.price));
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.every((p) => p <= v)).toBe(true);
  await expect(page.locator("[data-budget-out]")).toContainText("Jusqu'à");
});

test("header search on a phone submits", async ({ page }) => {
  await page.goto("/?q=sony");
  await expect(page.locator(".grid .card-wrap").first()).toBeVisible();
});

test("the arrivals chip counts match the Neuf and Occasion pages", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  const chips = await page.locator(".h3 .stock-tabs a").evaluateAll((as) => as.map((a) => ({ href: a.getAttribute("href"), n: +a.querySelector(".n").textContent })));
  for (const { href, n } of chips.filter((c) => c.href === "/neuf" || c.href === "/occasion")) {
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

test("the notes lead to the real guides; a FAQ link opens its answer", async ({ page }) => {
  await page.goto("/guides");
  const notes = page.locator('main a[href^="/guides/"]');
  await expect(notes).not.toHaveCount(0);
  await notes.first().click();
  await expect(page).toHaveURL(/\/guides\//);
  await page.goto("/faq");
  const id = await page.locator("details[id^=q-]").first().getAttribute("id");
  await page.goto(`/faq#${id}`);
  await expect(page.locator(`details#${id}`)).toHaveAttribute("open", "");
});
