// Cart and checkout: validation, order creation, delivery fee, stock, tracking, unique used items.
import { test, expect } from "@playwright/test";
import { adminApi, productBySlug, addToCart, checkout, freshPhone, priceRe } from "./helpers.js";

const NEW_ITEM = "sony-batterie-np-fz100"; // new, several in stock
const USED_ITEM = "canon-eos-r6"; // used, a single unit

async function orderByRef(ref) {
  const { data } = await adminApi("GET", `/orders?q=${ref}`);
  return data.find((o) => o.ref === ref);
}

test("checkout refuses a bad phone number and keeps the cart", async ({ page }) => {
  await addToCart(page, NEW_ITEM);
  await checkout(page, { phone: "12345" });
  // The page stops it first, in French, next to the field…
  await expect(page.locator("#phone-err")).toBeVisible();
  // …and the server still refuses it if the page's check is skipped.
  await page.locator("#commande").evaluate((f) => { f.dataset.sent = ""; HTMLFormElement.prototype.submit.call(f); });
  await expect(page.getByText("Vérifiez votre téléphone")).toBeVisible();
  await expect(page.locator("#pay")).toBeVisible();
});

test("a complete order: cart, delivery fee, confirmation, stock and tracking", async ({ page }) => {
  const before = await productBySlug(NEW_ITEM);
  await addToCart(page, NEW_ITEM);
  await page.goto("/panier");
  await expect(page.locator("main")).toContainText(priceRe(before.price));
  const phone = freshPhone();
  await checkout(page, { phone });
  await expect(page).toHaveURL(/\/merci\/TM-[A-Z0-9]+/);
  const ref = page.url().match(/TM-[A-Z0-9]+/)[0];

  const order = await orderByRef(ref);
  expect(order.status).toBe("nouvelle");
  expect(order.delivery_fee).toBe(40);
  expect(order.total).toBe(before.price + 40);
  expect((await productBySlug(NEW_ITEM)).stock).toBe(before.stock - 1);

  // The cart is empty after ordering.
  await page.goto("/panier");
  await expect(page.locator("#pay")).toHaveCount(0);

  // Tracking with reference + phone.
  await page.goto("/suivi");
  await page.locator(".track-form input[name=ref]").fill(ref);
  await page.locator(".track-form input[name=phone]").fill(phone);
  await page.locator(".track-form [type=submit]").click();
  await expect(page.locator("main")).toContainText(ref);
});

test("a unique used item cannot be sold twice", async ({ browser }) => {
  const a = await browser.newPage();
  const b = await browser.newPage();
  await addToCart(a, USED_ITEM);
  await addToCart(b, USED_ITEM);

  await checkout(b, { phone: freshPhone() });
  await expect(b).toHaveURL(/\/merci\/TM-/);
  expect((await productBySlug(USED_ITEM)).stock).toBe(0);

  // The second buyer's cart drops the sold unit and no second order is possible.
  await a.goto("/panier");
  await expect(a.locator("main")).toContainText("vient d'être vendu");
  await expect(a.locator("#pay")).toHaveCount(0);
  await a.goto(`/p/${USED_ITEM}`);
  await expect(a.locator(".details")).toContainText("Vendu");
  await a.close();
  await b.close();
});

test("un-cancelling an order whose unit was resold is refused", async ({ browser }) => {
  const slug = "sony-a7-iv-boitier-nu";
  const first = await browser.newPage();
  await addToCart(first, slug);
  await checkout(first, { phone: freshPhone() });
  const ref = first.url().match(/TM-[A-Z0-9]+/)[0];
  const order = await orderByRef(ref);

  // Owner cancels: the unit goes back on sale, and someone else buys it.
  expect((await adminApi("PATCH", `/orders/${order.id}`, { status: "annulée" })).status).toBe(200);
  expect((await productBySlug(slug)).stock).toBe(1);
  const second = await browser.newPage();
  await addToCart(second, slug);
  await checkout(second, { phone: freshPhone() });
  await expect(second).toHaveURL(/\/merci\/TM-/);

  // Re-opening the first order would put two live orders on one unit: refused, nothing changes.
  const r = await adminApi("PATCH", `/orders/${order.id}`, { status: "nouvelle" });
  expect(r.status).toBe(409);
  expect(String(r.data.error || "")).toMatch(/stock/i);
  expect((await orderByRef(ref)).status).toBe("annulée");
  expect((await productBySlug(slug)).stock).toBe(0);
  await first.close();
  await second.close();
});
