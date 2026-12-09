// Backoffice edits reach the storefront at once (price, hidden product, menu counts).
import { test, expect } from "@playwright/test";
import { adminApi, productBySlug, priceRe } from "./helpers.js";

const SLUG = "godox-panneau-led-sl60w";

async function save(p, changes) {
  const r = await adminApi("PUT", `/products/${p.id}`, { ...p, ...changes, version: undefined, images: undefined });
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  return r.data;
}

test("a price change shows on the product page and in its listing", async ({ page }) => {
  const p = await productBySlug(SLUG);
  const newPrice = p.price + 110;
  await save(p, { price: newPrice });
  try {
    await page.goto(`/p/${SLUG}`);
    await expect(page.locator(".row.big .price")).toHaveText(priceRe(newPrice));
    await page.goto("/eclairage");
    await expect(page.locator(".grid .card", { hasText: "SL60W" }).locator(".price")).toHaveText(priceRe(newPrice));
  } finally {
    await save(p, { price: p.price });
  }
});

test("hiding a product removes it from the store; showing it brings it back", async ({ page, request }) => {
  const p = await productBySlug(SLUG);
  await save(p, { active: 0 });
  try {
    expect((await request.get(`/p/${SLUG}`)).status()).toBe(404);
    await page.goto("/eclairage");
    await expect(page.locator(".grid .card", { hasText: "SL60W" })).toHaveCount(0);
  } finally {
    await save(p, { active: 1 });
  }
  expect((await request.get(`/p/${SLUG}`)).status()).toBe(200);
});

test("menu counts follow a stock change", async ({ page }) => {
  const p = await productBySlug("gopro-hero12-black");
  const count = async () => +((await page.locator('.eh-index a[href="/appareils-photo"] .eh-mono').textContent()).match(/(\d+)\D*$/) || [])[1];
  await page.goto("/");
  const before = await count();
  await save(p, { stock: 0 });
  try {
    await page.goto("/");
    expect(await count()).toBe(before - 1);
  } finally {
    await save(p, { stock: p.stock });
  }
});
