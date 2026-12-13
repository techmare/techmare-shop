// Cash on delivery: a new order from a phone whose earlier parcel came back gets a warning on its backoffice page.
import { test, expect } from "@playwright/test";
import { execSync } from "node:child_process";
import { adminApi, addToCart, checkout, freshPhone, orderByRef, adminPage } from "./helpers.js";

const ITEM = "sandisk-carte-sd-extreme-pro-128-go";

async function placeOrder(page, phone) {
  execSync(`npx wrangler d1 execute DB --local --persist-to .wrangler/e2e --command "DELETE FROM rate_limits WHERE key LIKE 'order:%'"`, { stdio: "ignore" });
  await addToCart(page, ITEM);
  await checkout(page, { phone });
  await expect(page).toHaveURL(/\/merci\//);
  return orderByRef(page.url().match(/TM-[A-Z0-9]+/)[0]);
}
const move = (o, status, from, reason = "") => adminApi("PATCH", `/orders/${o.id}`, { status, expect: from, reason });

test("a phone with a parcel that came back is flagged on its next order, and only while that order is open", async ({ page: shop, browser }) => {
  const phone = freshPhone();
  const first = await placeOrder(shop, phone);
  expect((await move(first, "confirmée", "nouvelle")).status).toBe(200);
  expect((await move(first, "expédiée", "confirmée")).status).toBe(200);
  expect((await move(first, "échec", "expédiée", "Refusé à la porte")).status).toBe(200);
  expect((await move(first, "retournée", "échec", "Colis revenu")).status).toBe(200);
  const second = await placeOrder(shop, phone);

  const { context, page } = await adminPage(browser);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`/admin#order/${second.id}`);
  await page.reload();
  await expect(page.locator(".ph h1")).toHaveText(`Order ${second.ref}`);
  const warn = page.locator(".banner.ba", { hasText: "came back or failed" });
  await expect(warn).toContainText(first.ref);
  await expect(warn).toContainText("Returned");

  // The returned order itself shows no such warning about its own phone history.
  await page.goto(`/admin#order/${first.id}`);
  await page.reload();
  await expect(page.locator(".ph h1")).toHaveText(`Order ${first.ref}`);
  await expect(page.locator(".banner.ba", { hasText: "came back or failed" })).toHaveCount(0);
  expect(errors, errors.join("\n")).toEqual([]);
  await context.close();
});
