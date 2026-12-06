// Browsing: home, categories, counts, menu, search, filters, empty states, old URLs.
import { test, expect } from "@playwright/test";
import { adminApi } from "./helpers.js";

test("home page renders the counter (search + intents), the stock grid and the rayons", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const r = await page.goto("/");
  expect(r.status()).toBe(200);
  await expect(page.locator(".comptoir h1")).toContainText("Que cherchez");
  await expect(page.locator(".comptoir input[name=q]")).toBeVisible();
  await expect(page.locator(".intents a").first()).toBeVisible();
  await expect(page.locator(".grid .card-wrap").first()).toBeVisible();
  await expect(page.locator(".rayons .ray-top").first()).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("every rayon count on the home page matches its category page", async ({ page }) => {
  await page.goto("/");
  const links = await page.locator(".rayons .ray-top").evaluateAll((as) => as.map((a) => ({ href: a.getAttribute("href"), n: +a.querySelector("small").textContent.replace(/\D/g, "") })));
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

test("homepage: guides and FAQ are one block of links; a question link opens its answer", async ({ page }) => {
  await page.goto("/");
  const block = page.locator(".help-links");
  await expect(block.locator('a[href^="/guides/"]')).not.toHaveCount(0);
  await expect(page.locator(".guide-card")).toHaveCount(0);
  const q = block.locator('a[href^="/faq#q-"]').first();
  const id = (await q.getAttribute("href")).split("#")[1];
  await q.click();
  await expect(page).toHaveURL(new RegExp(`/faq#${id}$`));
  await expect(page.locator(`details#${id}`)).toHaveAttribute("open", "");
});
