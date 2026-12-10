// TECHMARE Operations, phase 5: CSV import with a dry run and undo; media library; photos served from storage.
import { test, expect } from "@playwright/test";
import { adminApi, adminPage } from "./helpers.js";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const photo = () => ({ data: PNG, thumb: PNG, mid: PNG, mime: "image/png" });
const ALL_OK = { sensor: ["ok", ""], shutter: ["ok", ""], screen: ["ok", ""], buttons: ["ok", ""], autofocus: ["ok", ""], battery: ["ok", ""] };
const imp = (csv, apply) => adminApi("POST", "/import/products", { csv, apply });

test("import: an exported file comes back with changes; the dry run shows them, errors block, undo restores", async () => {
  const p = (await adminApi("POST", "/products", { name: "Import cible", brand: "E2E", category: "accessoire", condition: "neuf", price: 1000, stock: 4, active: true, description: "x" })).data;
  const exported = (await adminApi("GET", "/export/products.csv")).data;
  const lines = exported.split("\r\n");
  const head = lines[0].split(",");
  const col = (name) => head.indexOf(name);
  const mine = lines.find((l) => l.startsWith(`${p.id},`)).split(",");
  mine[col("Price (DH)")] = "1200";
  mine[col("Stock")] = "6";
  const newRow = head.map((h) => ({ Brand: "E2E", Name: "Import nouveau", Category: "Audio", Condition: "neuf", "Price (DH)": "450", Stock: "2", "On the store": "no" })[h] ?? "");
  const csv = [lines[0], mine.join(","), newRow.join(",")].join("\r\n");

  const dry = await imp(csv);
  expect(dry.status, JSON.stringify(dry.data)).toBe(200);
  expect(dry.data.counts).toMatchObject({ create: 1, update: 1, error: 0 });
  const upd = dry.data.rows.find((r) => r.id === p.id);
  expect(upd.changes).toEqual(expect.arrayContaining([["price", 1000, 1200], ["stock", 4, 6]]));
  expect((await adminApi("GET", `/products/${p.id}`)).data.price).toBe(1000); // dry run saved nothing

  // One bad cell: the whole file is refused.
  const bad = csv.replace(",1200,", ",12OO,");
  const badDry = (await imp(bad)).data;
  expect(badDry.counts.error).toBe(1);
  expect(badDry.rows.find((r) => r.action === "error").errors[0]).toMatch(/not a number/);
  expect((await imp(bad, true)).status).toBe(400);

  const done = await imp(csv, true);
  expect(done.status, JSON.stringify(done.data)).toBe(200);
  expect(done.data).toMatchObject({ created: 1, updated: 1 });
  const after = (await adminApi("GET", `/products/${p.id}`)).data;
  expect(after.price).toBe(1200);
  expect(after.stock).toBe(6);
  const moves = (await adminApi("GET", `/stock/moves?product=${p.id}`)).data;
  expect(JSON.stringify(moves)).toContain("CSV import");
  const created = (await adminApi("GET", "/products")).data.find((x) => x.name === "Import nouveau");
  expect(created).toMatchObject({ price: 450, stock: 2, active: 0, category: "audio" });

  // Undo: price back, created product archived (stock correction stays in the ledger).
  const undo = await adminApi("POST", `/products-bulk/${done.data.op}/undo`);
  expect(undo.data.restored).toBe(2);
  expect((await adminApi("GET", `/products/${p.id}`)).data.price).toBe(1000);
  expect((await adminApi("GET", "/products")).data.some((x) => x.id === created.id)).toBe(false);
  await adminApi("DELETE", `/products/${p.id}`);
});

test("import: French Excel files (;) work; used units and unknown IDs are refused with a reason", async () => {
  const r = (await imp("Name;Brand;Price (DH);Condition;Category\r\nTrépied test;E2E;\"1 290\";new;Tripods & gimbals\r\nBoîtier occasion;E2E;5000;used;Cameras\r\n")).data;
  expect(r.rows[0]).toMatchObject({ action: "create" });
  expect(r.rows[0].after).toMatchObject({ price: 1290, category: "support", active: 0 });
  expect(r.rows[1].errors[0]).toMatch(/Used units/);
  const r2 = (await imp("ID,Price (DH)\r\n999999,100\r\n")).data;
  expect(r2.rows[0].errors[0]).toMatch(/No product with ID/);
  expect((await imp("hello,world\r\n1,2\r\n")).status).toBe(400);
});

test("media: every photo has a kind and a storage place; a used unit on the store keeps its 3 photos", async ({ request, browser }) => {
  const made = (await adminApi("POST", "/units", { brand: "Sony", name: "A7C media e2e", category: "boitier", price: 9900 })).data;
  const id = made.id;
  await adminApi("PATCH", `/units/${id}`, { inspection: JSON.stringify({ date: "2026-12-09", checks: ALL_OK }), grade: "excellent", grade_reason: "Clean" });
  const p = (await adminApi("GET", `/products/${id}`)).data;
  await adminApi("PUT", `/products/${id}`, { ...p, images: [photo(), photo(), photo()], version: undefined });
  expect((await adminApi("POST", `/units/${id}/publish`, { on: true })).status).toBe(200);

  const lib = (await adminApi("GET", "/media?kind=unit&q=A7C media")).data;
  // With the PHOTOS bucket bound (wrangler.jsonc), photos are moved to R2 right after the save.
  expect(lib.r2).toBe(true);
  expect(lib.rows).toHaveLength(3);
  expect(lib.rows.every((x) => x.kind === "unit" && x.store === "r2" && x.bytes > 0)).toBe(true);
  expect(lib.totals.some((t) => t.kind === "demo")).toBe(true);

  // Photos are served from R2, and only as pictures.
  const img = await request.get(`/img/${lib.rows[0].id}/t`);
  expect(img.status()).toBe(200);
  expect(img.headers()["content-type"]).toBe("image/png");

  // Deleting one would leave the live unit with 2 photos of itself: refused.
  const del = await adminApi("DELETE", `/media/${lib.rows[0].id}`);
  expect(del.status).toBe(409);
  await adminApi("POST", `/units/${id}/publish`, { on: false });
  expect((await adminApi("DELETE", `/media/${lib.rows[0].id}`)).status).toBe(200);
  expect((await request.get(`/img/${lib.rows[0].id}`)).status()).toBe(404);
  expect((await adminApi("POST", "/media/move")).data).toMatchObject({ r2: true, left: 0 });

  const { page, context } = await adminPage(browser);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/admin#media");
  await expect(page.locator("h1")).toContainText("Media");
  await expect(page.locator(".mcard").first()).toBeVisible();
  await page.goto("/admin#products");
  await page.locator("#pimp").click();
  await expect(page.locator("h1")).toContainText("Import products");
  expect(errors).toEqual([]);
  await context.close();
  await adminApi("DELETE", `/products/${id}`);
});
