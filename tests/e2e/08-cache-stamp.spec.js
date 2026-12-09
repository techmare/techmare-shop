// Shared cache stamp: the header menu follows every write (here a sale), not only backoffice product saves.
// Other server instances follow the same path (they read the stamp every 3 s). The local simulator can't show
// that part: it doesn't see writes made by a second process, so it is covered by the code path, not by a test.
import { test, expect } from "@playwright/test";
import { adminApi, addToCart, checkout, freshPhone } from "./helpers.js";

let ip = 50;
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": `198.51.100.${++ip}` });
});

// The header menu (phone drawer) is built from the in-memory snapshot; the homepage tiles are not.
const menuCount = async (page, label) =>
  +((await page.locator("#menu details.dl-fam > summary", { hasText: label }).first().textContent()) || "").replace(/\D/g, "");

test("a sale updates the menu counts at once", async ({ page }) => {
  const { data } = await adminApi("GET", "/products");
  const p = data.find((x) => x.condition === "occasion" && x.category === "objectif" && x.stock === 1 && x.active);
  await page.goto("/");
  const before = await menuCount(page, "Objectifs");
  await addToCart(page, p.slug);
  await checkout(page, { phone: freshPhone() });
  await expect(page).toHaveURL(/\/merci\//);
  await page.goto("/");
  expect(await menuCount(page, "Objectifs")).toBe(before - 1);
  // Put the unit back for the other tests.
  await adminApi("PUT", `/products/${p.id}`, { ...p, images: undefined, version: undefined, stock: 1 });
});
