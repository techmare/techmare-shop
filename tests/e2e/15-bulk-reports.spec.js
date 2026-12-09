// TECHMARE Operations, phase 4: bulk changes with preview and undo, CSV exports, reports, alerts, log search.
import { test, expect } from "@playwright/test";
import { execSync } from "node:child_process";
import { adminApi, addToCart, checkout, freshPhone, orderByRef, adminPage } from "./helpers.js";

const mk = async (name, price, extra = {}) => (await adminApi("POST", "/products", { name, brand: "E2E", category: "accessoire", condition: "neuf", price, stock: 3, active: true, description: "Test", ...extra })).data;

test("bulk change: preview writes nothing, apply changes all, undo restores but keeps later edits", async () => {
  const a = await mk("Bulk A", 1000), b = await mk("Bulk B", 2050, { old_price: 2100 }), c = await mk("Bulk C", 500, { active: false });
  const ids = [a.id, b.id, c.id];

  const prev = await adminApi("POST", "/products-bulk", { ids, action: "price_pct", value: "10", preview: true });
  expect(prev.status).toBe(200);
  const row = (id) => prev.data.rows.find((r) => r.id === id);
  expect(row(a.id).after.price).toBe(1100);
  expect(row(b.id).after.price).toBe(2260); // rounded to 10 DH
  expect(row(b.id).after.old_price).toBe(null); // a struck-out price below the new price would be a fake saving
  expect((await adminApi("GET", `/products/${a.id}`)).data.price).toBe(1000); // preview saved nothing

  const done = await adminApi("POST", "/products-bulk", { ids, action: "price_pct", value: "10" });
  expect(done.data.changed).toBe(3);
  expect((await adminApi("GET", `/products/${a.id}`)).data.price).toBe(1100);

  // Someone edits C after the bulk change: undo leaves C alone and says so.
  const cNow = (await adminApi("GET", `/products/${c.id}`)).data;
  await adminApi("PUT", `/products/${c.id}`, { ...cNow, price: 777, images: undefined, version: cNow.version });
  const undo = await adminApi("POST", `/products-bulk/${done.data.op}/undo`);
  expect(undo.data.restored).toBe(2);
  expect(undo.data.kept).toEqual(["E2E Bulk C"]);
  expect((await adminApi("GET", `/products/${a.id}`)).data.price).toBe(1000);
  expect((await adminApi("GET", `/products/${b.id}`)).data.old_price).toBe(2100);
  expect((await adminApi("GET", `/products/${c.id}`)).data.price).toBe(777);
  expect((await adminApi("POST", `/products-bulk/${done.data.op}/undo`)).status).toBe(409);

  // A used unit that isn't ready is left hidden by « Put on the store », with the reason.
  const u = (await adminApi("POST", "/units", { name: "Bulk unit", brand: "E2E", category: "accessoire", price: 900 })).data;
  const show = await adminApi("POST", "/products-bulk", { ids: [c.id, u.id], action: "show", preview: true });
  expect(show.data.rows.find((r) => r.id === u.id).skip).toMatch(/inspection|photos/i);
  expect(show.data.rows.find((r) => r.id === c.id).skip).toBe("");
  expect((await adminApi("POST", "/products-bulk", { ids: [a.id], action: "price_pct", value: "0", preview: true })).status).toBe(400);

  for (const id of [...ids, u.id]) await adminApi("DELETE", `/products/${id}`);
});

test("CSV exports: Excel-safe text, no formulas, and costs only for roles that see them", async () => {
  const p = await mk("=HYPERLINK(\"http://x\")", 1234);
  const csv = await adminApi("GET", "/export/products.csv");
  expect(csv.status).toBe(200);
  expect(csv.data.startsWith("ID,")).toBe(true); // (fetch strips the UTF-8 BOM Excel needs)
  expect(csv.data).toContain(`"'=HYPERLINK(""http://x"")"`);
  expect(csv.data.split("\r\n")[0]).toContain("Cost (DH)"); // owner sees costs
  const orders = await adminApi("GET", "/export/orders.csv?from=2020-01-01&to=2099-12-31");
  expect(orders.data.split("\r\n")[0]).toContain("Phone");
  expect((await adminApi("GET", "/export/nothing.csv")).status).toBe(404);
  await adminApi("DELETE", `/products/${p.id}`);
});

test("reports count a delivered order, with definitions; the log can be filtered and paged", async ({ page, browser }) => {
  execSync(`npx wrangler d1 execute DB --local --persist-to .wrangler/e2e --command "DELETE FROM rate_limits WHERE key LIKE 'order:%'"`, { stdio: "ignore" });
  const today = new Date().toISOString().slice(0, 10);
  const before = (await adminApi("GET", `/reports?from=${today}&to=${today}`)).data;
  await addToCart(page, "sandisk-carte-sd-extreme-pro-128-go");
  await checkout(page, { phone: freshPhone(), city: "Tanger" });
  const o = await orderByRef(page.url().match(/TM-[A-Z0-9]+/)[0]);
  for (const [to, from] of [["confirmée", "nouvelle"], ["expédiée", "confirmée"], ["livrée", "expédiée"]]) await adminApi("PATCH", `/orders/${o.id}`, { status: to, expect: from });
  const r = (await adminApi("GET", `/reports?from=${today}&to=${today}`)).data;
  expect(r.placed).toBe(before.placed + 1);
  expect(r.delivered).toBe(before.delivered + 1);
  expect(r.revenue).toBe(before.revenue + (o.total ?? o.price));
  expect(r.cities.some((c) => /tanger/i.test(c.city))).toBe(true);
  expect(r.definitions.failRate).toMatch(/courier/);
  expect(r.days).toHaveLength(1);

  const log = (await adminApi("GET", "/audit?kind=orders&limit=10")).data;
  expect(log.rows.length).toBeGreaterThan(0);
  expect(log.rows.every((x) => x.action.startsWith("order."))).toBe(true);
  const all = (await adminApi("GET", "/audit?limit=10")).data;
  expect(all.next).toBeTruthy();
  const older = (await adminApi("GET", `/audit?limit=10&before=${all.next}`)).data;
  expect(older.rows[0].id).toBeLessThan(all.rows.at(-1).id + 1);
  expect((await adminApi("GET", `/audit?q=%23${o.id}`)).data.rows.length).toBeGreaterThan(0);

  // The screens open without errors.
  const { page: ap, context } = await adminPage(browser);
  const errors = [];
  ap.on("pageerror", (e) => errors.push(e.message));
  for (const h of ["reports", "audit", "products", "settings"]) { await ap.goto("/admin#" + h); await ap.reload(); await ap.waitForTimeout(400); }
  await expect(ap.locator("h1")).toContainText("Commerce");
  expect(errors).toEqual([]);
  await context.close();
});

test("Telegram alert kinds can be turned off one by one", async () => {
  const r = await adminApi("GET", "/alert-kinds");
  expect(Object.keys(r.data.kinds)).toContain("failed");
  await adminApi("PUT", "/alert-kinds", { off: ["review", "nonsense"] });
  expect((await adminApi("GET", "/alert-kinds")).data.off).toEqual(["review"]);
  await adminApi("PUT", "/alert-kinds", { off: [] });
});
