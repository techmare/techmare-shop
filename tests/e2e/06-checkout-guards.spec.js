// Checkout guards: one order per form (double tap, resend) and no silent price change.
import { test, expect } from "@playwright/test";
import { BASE, adminApi, productBySlug, addToCart, freshPhone, priceRe } from "./helpers.js";

const SLUG = "sandisk-carte-sd-extreme-pro-128-go"; // new item, several in stock

// The store allows 5 orders per hour per connection (anti-spam). Each test here acts as its own
// customer, with its own address, so the suite never trips that limit.
let ip = 0;
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": `198.51.100.${++ip}` });
});

// Draws the checkout form in the browser, fills it, and returns its fields as the browser would send them.
async function filledForm(page, phone) {
  await page.goto("/panier");
  await page.locator("input[name=name]").fill("Client Guard");
  await page.locator("input[name=phone]").fill(phone);
  await page.locator("select[name=city]").selectOption("Agadir");
  await page.locator("[name=address]").fill("Hay Mohammadi");
  return page.locator("#commande").evaluate((f) => Object.fromEntries(new FormData(f)));
}
const post = (page, form) => page.request.post("/commande", { form, maxRedirects: 0, headers: { origin: BASE } });
const ordersFor = async (phone) => (await adminApi("GET", `/orders?q=${phone}`)).data;

test("the same form sent twice at once makes one order", async ({ page }) => {
  const before = (await productBySlug(SLUG)).stock;
  await addToCart(page, SLUG);
  const phone = freshPhone();
  const form = await filledForm(page, phone);
  expect(form.ot).toMatch(/^[A-Za-z0-9_-]{20,}$/);

  const [a, b] = await Promise.all([post(page, form), post(page, form)]);
  expect(a.status()).toBe(303);
  expect(b.status()).toBe(303);
  expect(a.headers().location).toMatch(/^\/merci\/TM-/);
  expect(b.headers().location).toBe(a.headers().location);
  expect(await ordersFor(phone)).toHaveLength(1);
  expect((await productBySlug(SLUG)).stock).toBe(before - 1);
});

test("resending the form after the order shows the same order", async ({ page }) => {
  await addToCart(page, SLUG);
  const phone = freshPhone();
  const form = await filledForm(page, phone);
  const first = await post(page, form);
  const again = await post(page, form);
  expect(again.status()).toBe(303);
  expect(again.headers().location).toBe(first.headers().location);
  expect(await ordersFor(phone)).toHaveLength(1);
});

test("a price change after the cart opened is shown, not charged; confirming again orders at the new price", async ({ page }) => {
  const p = await productBySlug(SLUG);
  await addToCart(page, SLUG);
  const phone = freshPhone();
  await filledForm(page, phone);
  const newPrice = p.price + 20;
  await adminApi("PUT", `/products/${p.id}`, { ...p, price: newPrice, version: undefined, images: undefined });
  try {
    await page.locator("#pay").click();
    await expect(page.getByText("Un prix a changé")).toBeVisible();
    await expect(page.locator(".notice, .error, [role=alert]").first()).toContainText(priceRe(newPrice));
    expect(await ordersFor(phone)).toHaveLength(0);

    // The redrawn form carries the new prices: confirming again places the order.
    await page.locator("#pay").click();
    await expect(page).toHaveURL(/\/merci\/TM-/);
    const [order] = await ordersFor(phone);
    expect(order.total).toBe(newPrice + 40);
  } finally {
    await adminApi("PUT", `/products/${p.id}`, { ...(await productBySlug(SLUG)), price: p.price, version: undefined, images: undefined });
  }
});

test("a form without the new fields (a page opened before this update) still orders", async ({ page }) => {
  await addToCart(page, SLUG);
  const phone = freshPhone();
  const { ot, seen, ...old } = await filledForm(page, phone);
  const r = await post(page, old);
  expect(r.status()).toBe(303);
  expect(r.headers().location).toMatch(/^\/merci\/TM-/);
  expect(await ordersFor(phone)).toHaveLength(1);
});
