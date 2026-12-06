// Product page: price, structured data, gallery, condition report, sticky buy bar.
import { test, expect } from "@playwright/test";
import { productBySlug, priceRe } from "./helpers.js";

const SLUG = "sony-fe-24-70mm-f-2-8-gm";

test("price and structured data come from the database", async ({ page }) => {
  const p = await productBySlug(SLUG);
  await page.goto(`/p/${SLUG}`);
  await expect(page.locator(".row.big .price")).toHaveText(priceRe(p.price));
  const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
  const product = ld.map((t) => JSON.parse(t)).flat(2).flatMap((x) => (x["@graph"] ? x["@graph"] : [x])).find((x) => x["@type"] === "Product");
  expect(product).toBeTruthy();
  expect(+product.offers.price).toBe(p.price);
  expect(product.offers.availability).toMatch(/InStock/);
});

test("used item shows its condition report and grade", async ({ page }) => {
  await page.goto(`/p/${SLUG}`);
  await expect(page.locator(".cond-report")).toBeVisible();
  await expect(page.locator(".facts")).toContainText(/excellent/i);
});

test("gallery photo loads", async ({ page }) => {
  await page.goto(`/p/${SLUG}`);
  const img = page.locator(".gallery img").first();
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((i) => i.complete && i.naturalWidth > 0)).toBeTruthy();
});

test("sticky buy bar appears after scrolling on a phone", async ({ page }) => {
  await page.goto(`/p/${SLUG}`);
  // Scroll just past the main buy buttons (not down to the footer, where the bar hides again).
  await page.evaluate(() => { const b = document.querySelector(".product .buy").getBoundingClientRect(); window.scrollTo(0, scrollY + b.bottom + 300); });
  await expect(page.locator(".buybar")).toBeVisible();
  await expect(page.locator(".buybar")).toContainText("Commander");
});
