// "Le Comptoir" (Dec 2026): intents built from the stock, compare, intent pages, no dead ends.
import { test, expect } from "@playwright/test";
import { adminApi } from "./helpers.js";

const live = async () => (await adminApi("GET", "/products")).data.filter((p) => p.active && p.stock > 0);

test("the counter's intents show live counts and lead to real stock", async ({ page }) => {
  const stock = await live();
  const cams = stock.filter((p) => p.category === "boitier");
  const used = stock.filter((p) => p.condition === "occasion");
  await page.goto("/");
  const first = page.locator('.intents a[href="/pour/premier-appareil"]');
  await expect(first).toContainText(`${cams.length} appareil`);
  await expect(page.locator('.intents a[href="/occasion"]')).toContainText(`${used.length} exemplaire`);
  await first.click();
  await expect(page.locator('.grid[aria-label="Produits"] .card-wrap')).toHaveCount(cams.length);
  const prices = (await page.locator('.grid[aria-label="Produits"] .card .price').allTextContents()).map((t) => +t.replace(/\D/g, ""));
  expect(prices).toEqual([...prices].sort((a, b) => a - b));
});

test("'Je connais le modèle' puts the cursor in the search field", async ({ page }) => {
  await page.goto("/");
  await page.locator('.intents a[href="#q"]').click();
  await expect(page.locator("#q")).toBeFocused();
});

test("setup vidéo groups only what is in stock, step by step", async ({ page }) => {
  const stock = await live();
  await page.goto("/pour/video");
  const audio = stock.filter((p) => p.category === "audio").length;
  if (audio) await expect(page.locator(".setup-step", { hasText: "Le son" }).locator(".card-wrap")).toHaveCount(audio);
  expect(await page.locator(".setup-step .is-sold").count()).toBe(0);
});

test("compare: pick two cameras from cards, the tray links to a side-by-side table", async ({ page }) => {
  await page.goto("/appareils-photo");
  const btns = page.locator(".card-wrap .cmp");
  await btns.nth(0).click();
  await btns.nth(1).click();
  await expect(page.locator(".cmp-tray a")).toBeVisible();
  await page.locator(".cmp-tray a").click();
  await expect(page).toHaveURL(/\/comparer\?ids=\d+,\d+/);
  await expect(page.locator(".cmp-table thead .cmp-prod")).toHaveCount(2);
  await expect(page.locator(".cmp-table tbody tr").first()).toContainText("Prix");
  await page.locator(".cmp-x").first().click();
  await expect(page.locator(".cmp-table")).toHaveCount(0);
});

test("the announcement bar stays on one line on a phone", async ({ page }) => {
  await page.goto("/");
  const bar = page.locator(".announce");
  if (!(await bar.count())) test.skip();
  expect(await bar.evaluate((el) => el.getBoundingClientRect().height)).toBeLessThan(40);
});

test("discount badges look alike: the shop's own discount and the vs-new saving", async ({ page }) => {
  await page.goto("/occasion");
  const off = page.locator(".badge.off").first();
  if (!(await off.count())) test.skip();
  const deal = page.locator(".badge.tag-deal").first();
  const [a, b] = await Promise.all([off, deal].map((l) => l.evaluate((el) => { const s = getComputedStyle(el); return [s.marginTop, s.borderTopWidth, s.backgroundColor]; })));
  expect(a).toEqual(b);
});

test("an empty cart suggests what is in stock instead of a dead end", async ({ page }) => {
  await page.goto("/panier");
  await expect(page.locator(".empty-cart")).toBeVisible();
  await expect(page.locator(".cart-suggest .card-wrap").first()).toBeVisible();
  expect(await page.locator(".cart-suggest .is-sold").count()).toBe(0);
});

test("desktop listing: filters and sort are always visible and apply on change", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/boutique");
  await page.locator("select[name=sort]").selectOption("prix-asc");
  await page.waitForURL(/sort=prix-asc/);
  const nums = (await page.locator('.grid[aria-label="Produits"] .card .price').allTextContents()).map((t) => +t.replace(/\D/g, ""));
  expect(nums).toEqual([...nums].sort((x, y) => x - y));
  await ctx.close();
});

test("the backoffice keeps its own stylesheet", async ({ page }) => {
  const store = await (await page.request.get("/")).text();
  const login = await (await page.request.get("/admin")).text();
  const css = (h) => h.match(/<link rel="stylesheet" href="(\/s\/[0-9a-z]+\.css)">/)[1];
  expect(css(store)).not.toBe(css(login));
});
