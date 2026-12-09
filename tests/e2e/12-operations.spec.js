// TECHMARE Operations, phase 1: order moves with a timeline, cash on delivery, stock ledger, save conflicts, archive.
import { test, expect } from "@playwright/test";
import { execSync } from "node:child_process";
import { adminApi, productBySlug, addToCart, checkout, freshPhone, orderByRef, adminPage } from "./helpers.js";

const NEW_ITEM = "sandisk-carte-sd-extreme-pro-128-go"; // new, several in stock

async function placeOrder(page) {
  // The store allows 5 orders an hour per connection; the whole suite places more. Clear it in the test database only.
  execSync(`npx wrangler d1 execute DB --local --persist-to .wrangler/e2e --command "DELETE FROM rate_limits WHERE key LIKE 'order:%'"`, { stdio: "ignore" });
  await addToCart(page, NEW_ITEM);
  await checkout(page, { phone: freshPhone() });
  await expect(page).toHaveURL(/\/merci\//);
  return orderByRef(page.url().match(/TM-[A-Z0-9]+/)[0]);
}
const move = (o, status, expect_, reason = "") => adminApi("PATCH", `/orders/${o.id}`, { status, expect: expect_, reason });

test("an order moves step by step; skipped steps, stale screens and double clicks are refused", async ({ page }) => {
  const o = await placeOrder(page);
  expect((await move(o, "livrée", "nouvelle")).status).toBe(409); // can't skip to delivered
  expect((await move(o, "confirmée", "nouvelle")).status).toBe(200);
  expect((await move(o, "confirmée", "nouvelle")).status).toBe(409); // second click: already confirmed
  expect((await move(o, "expédiée", "confirmée")).status).toBe(200);
  // Payment can't be recorded before delivery; Delivered is not paid.
  expect((await adminApi("PATCH", `/orders/${o.id}/payment`, { payment: "reçu" })).status).toBe(409);
  expect((await move(o, "livrée", "expédiée")).status).toBe(200);
  expect((await adminApi("GET", `/orders/${o.id}`)).data.payment_status).toBe("attente");
  expect((await adminApi("PATCH", `/orders/${o.id}/payment`, { payment: "reçu" })).status).toBe(200);
  const d = (await adminApi("GET", `/orders/${o.id}`)).data;
  expect(d.payment_status).toBe("reçu");
  expect(d.events.map((e) => e.kind)).toEqual(["created", "status", "status", "status", "payment"]);
  expect(d.events[1].user_email).toContain("@");
});

test("a failed delivery can come back: the stock returns and the ledger shows each move", async ({ page }) => {
  const before = (await productBySlug(NEW_ITEM)).stock;
  const o = await placeOrder(page);
  expect((await productBySlug(NEW_ITEM)).stock).toBe(before - 1);
  await move(o, "confirmée", "nouvelle");
  await move(o, "expédiée", "confirmée");
  expect((await move(o, "échec", "expédiée", "Refused at the door")).status).toBe(200);
  expect((await move(o, "retournée", "échec")).status).toBe(200);
  const p = await productBySlug(NEW_ITEM);
  expect(p.stock).toBe(before);
  const { data: moves } = await adminApi("GET", `/stock/moves?product=${p.id}`);
  const mine = moves.filter((m) => m.ref === o.ref).map((m) => [m.reason, m.change]);
  expect(mine).toEqual([["returned", 1], ["order", -1]]);
  const d = (await adminApi("GET", `/orders/${o.id}`)).data;
  expect(d.events.find((e) => e.to_status === "échec").note).toBe("Refused at the door");
  // The customer's tracking page explains the parcel came back.
  await page.goto("/suivi");
  await page.locator(".track-form input[name=ref]").fill(o.ref);
  await page.locator(".track-form input[name=phone]").fill(o.phone);
  await page.locator(".track-form [type=submit]").click();
  await expect(page.locator("main")).toContainText("Ce colis nous est revenu");
});

test("stock changes only with a reason, never below zero, and lands in the ledger", async () => {
  const p = await productBySlug(NEW_ITEM);
  expect((await adminApi("POST", `/products/${p.id}/stock`, { change: 3 })).status).toBe(400); // no reason
  expect((await adminApi("POST", `/products/${p.id}/stock`, { change: -(p.stock + 1), reason: "correction" })).status).toBe(409);
  const r = await adminApi("POST", `/products/${p.id}/stock`, { change: 3, reason: "received", note: "Invoice F-1" });
  expect(r.status).toBe(200);
  expect(r.data.stock).toBe(p.stock + 3);
  const { data: moves } = await adminApi("GET", `/stock/moves?product=${p.id}`);
  expect(moves[0]).toMatchObject({ change: 3, reason: "received", note: "Invoice F-1" });
  await adminApi("POST", `/products/${p.id}/stock`, { change: -3, reason: "correction" });
});

test("saving from a stale screen is refused instead of overwriting someone else's change", async () => {
  const p = await productBySlug("rode-micro-videomic-go-ii");
  const a = await adminApi("PUT", `/products/${p.id}`, { ...p, price: p.price + 10, images: undefined });
  expect(a.status).toBe(200);
  const stale = await adminApi("PUT", `/products/${p.id}`, { ...p, price: p.price + 20, images: undefined }); // still the old version
  expect(stale.status).toBe(409);
  expect((await productBySlug("rode-micro-videomic-go-ii")).price).toBe(p.price + 10);
  await adminApi("PUT", `/products/${p.id}`, { ...p, price: p.price, version: undefined, images: undefined });
});

test("archiving takes a product off the store, keeps it restorable, and an ordered product can't be deleted for good", async ({ request }) => {
  const p = await productBySlug("manfrotto-trepied-befree-advanced");
  expect((await adminApi("DELETE", `/products/${p.id}`)).data.archived).toBe(true);
  expect((await request.get(`/p/${p.slug}`)).status()).toBe(404);
  expect((await adminApi("GET", "/products")).data.some((x) => x.id === p.id)).toBe(false);
  expect((await adminApi("GET", "/products?archived=1")).data.some((x) => x.id === p.id)).toBe(true);
  expect((await adminApi("POST", `/products/${p.id}/restore`)).status).toBe(200);
  await adminApi("PUT", `/products/${p.id}`, { ...(await productBySlug(p.slug)), active: 1, version: undefined, images: undefined });
  expect((await request.get(`/p/${p.slug}`)).status()).toBe(200);
  const sold = await productBySlug(NEW_ITEM); // ordered in the tests above
  expect((await adminApi("DELETE", `/products/${sold.id}?hard=1`)).status).toBe(409);
});

test("the backoffice: Today, the order page with its timeline, and confirming from it", async ({ page: shop, browser }) => {
  const o = await placeOrder(shop);
  const { context, page } = await adminPage(browser);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/admin");
  await expect(page.locator(".ph h1")).toHaveText("Today");
  await expect(page.locator(".needs")).toContainText("to confirm by phone");
  await page.goto(`/admin#order/${o.id}`);
  await page.reload();
  await expect(page.locator(".ph h1")).toHaveText(`Order ${o.ref}`);
  await expect(page.locator(".tl")).toContainText("Placed on the website");
  await page.locator("#evn").fill("Customer asks for delivery after 14 h");
  await page.locator("#addcall").click();
  await expect(page.locator(".tl")).toContainText("Customer asks for delivery after 14 h");
  await page.locator('[data-move="confirmée"]').click();
  await expect(page.locator(".steps-bar li.now")).toHaveText("Confirmed");
  await page.goto("/admin#inventory");
  await page.reload();
  await expect(page.locator(".ph h1")).toHaveText("Inventory");
  await expect(page.locator(".k").last()).toContainText(o.ref);
  expect(errors, errors.join("\n")).toEqual([]);
  await context.close();
});
