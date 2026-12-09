// TECHMARE Operations, phase 2: a used unit from intake to the store, gated on inspection, grade and its own photos.
import { test, expect } from "@playwright/test";
import { adminApi, adminPage } from "./helpers.js";

// A 1×1 PNG: enough to count as a photo the shop uploaded.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const photo = () => ({ data: PNG, thumb: PNG, mid: PNG, mime: "image/png" });
const ALL_OK = { sensor: ["ok", ""], shutter: ["ok", ""], screen: ["ok", ""], buttons: ["ok", ""], autofocus: ["ok", ""], battery: ["ok", ""] };

test("intake → inspection → grade → photos → publish; each missing step blocks publishing", async ({ request }) => {
  // A buy-in request from the website, linked at intake.
  const { data: buyins } = await adminApi("GET", "/sell");
  const made = await adminApi("POST", "/units", { brand: "Canon", name: "EOS R6 e2e unit", category: "boitier", price: 15900, cost: 12500, serial: "0123456", source: "Walk-in seller", accessories: "Battery, charger", buyin_id: buyins[0]?.id || "" });
  expect(made.status, JSON.stringify(made.data)).toBe(200);
  const id = made.data.id;
  let u = (await adminApi("GET", `/units/${id}`)).data;
  expect(u.ref).toBe(`TM-U${String(id).padStart(4, "0")}`);
  expect(u.active).toBe(0);
  expect(u.stage).toBe("awaiting");
  expect((await request.get(`/p/${u.slug}`)).status()).toBe(404); // not on the store
  if (buyins[0]) expect((await adminApi("GET", "/sell")).data.find((b) => b.id === buyins[0].id).status).toBe("bought");

  // Publishing now says everything that is missing.
  let r = await adminApi("POST", `/units/${id}/publish`, { on: true });
  expect(r.status).toBe(409);
  expect(r.data.error).toMatch(/No inspection.*No grade.*0 of 3 photos/);

  // « Not tested » needs a reason and still blocks.
  expect((await adminApi("PATCH", `/units/${id}`, { inspection: JSON.stringify({ checks: { ...ALL_OK, battery: ["nt", ""] } }) })).status).toBe(400);
  await adminApi("PATCH", `/units/${id}`, { inspection: JSON.stringify({ date: "2026-12-09", checks: { ...ALL_OK, battery: ["nt", "No charged battery"] } }) });
  u = (await adminApi("GET", `/units/${id}`)).data;
  expect(u.stage).toBe("inspecting");
  expect(u.problems.join()).toContain("1 check not tested");

  await adminApi("PATCH", `/units/${id}`, { inspection: JSON.stringify({ date: "2026-12-09", checks: { ...ALL_OK, buttons: ["defect", "Molette arrière : saute un cran sur 10"] } }), grade: "bon", grade_reason: "Grip worn" });
  u = (await adminApi("GET", `/units/${id}`)).data;
  expect(u.stage).toBe("photos");
  expect(u.problems).toEqual(["0 of 3 photos of the unit itself"]);

  // Three photos of the unit (uploaded, not credited): it can go live, and the store shows the disclosed defect.
  const p = (await adminApi("GET", `/products/${id}`)).data;
  await adminApi("PUT", `/products/${id}`, { ...p, images: [photo(), photo(), photo()], version: undefined });
  r = await adminApi("POST", `/units/${id}/publish`, { on: true });
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  expect(r.data.stage).toBe("live");
  const page = await request.get(`/p/${u.slug}`);
  expect(page.status()).toBe(200);
  const html = await page.text();
  expect(html).toContain("saute un cran sur 10");
  expect(html).not.toContain("Batterie et charge ✓");

  // Needs repair takes it off the store.
  await adminApi("PATCH", `/units/${id}`, { repair: true });
  u = (await adminApi("GET", `/units/${id}`)).data;
  expect(u.stage).toBe("repair");
  expect((await request.get(`/p/${u.slug}`)).status()).toBe(404);
  await adminApi("DELETE", `/products/${id}`);
});

test("a used unit can't be switched online from the product form without passing the same checks", async () => {
  const made = await adminApi("POST", "/units", { brand: "Sony", name: "A6400 e2e unit", category: "boitier", price: 6500 });
  const p = (await adminApi("GET", `/products/${made.data.id}`)).data;
  const r = await adminApi("PUT", `/products/${p.id}`, { ...p, active: 1, images: undefined, version: undefined });
  expect(r.status).toBe(409);
  expect(r.data.error).toMatch(/can't go on the store yet/);
  // Claude (or a script) creating a used product online: it is saved hidden instead.
  const c = await adminApi("POST", "/products", { name: "X-T3 e2e", brand: "Fujifilm", category: "boitier", condition: "occasion", price: 7000, stock: 1, active: true, images: [] });
  expect(c.data.active).toBe(0);
  await adminApi("DELETE", `/products/${p.id}`);
  await adminApi("DELETE", `/products/${c.data.id}`);
});

test("the Used units page: pipeline, intake form and the unit page", async ({ browser }) => {
  const { context, page } = await adminPage(browser);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/admin#units");
  await expect(page.locator(".ph h1")).toHaveText("Used units");
  await page.locator("#intake").click();
  await page.locator("[name=brand]").fill("Nikon");
  await page.locator("[name=name]").fill("Z50 e2e intake");
  await page.locator("[name=category]").selectOption("boitier");
  await page.locator("[name=price]").fill("5900");
  await page.locator("#save").click();
  await expect(page.locator(".ph h1")).toContainText("Nikon Z50 e2e intake");
  await expect(page.locator(".banner.wa")).toContainText("No inspection recorded yet");
  await page.locator('label:has(input[name="ck-sensor"][value="ok"])').click();
  await page.locator('label:has(input[name="ck-battery"][value="nt"])').click();
  await page.locator("#inspf button[type=submit]").click();
  await expect(page.locator(".toast.bad")).toContainText("say why it wasn't tested");
  await page.locator('[data-note="battery"]').fill("Pas de batterie chargée");
  await page.locator("#inspf button[type=submit]").click();
  await expect(page.locator("#inspf h2")).toContainText("2 of 6");
  expect(errors, errors.join("\n")).toEqual([]);
  await context.close();
});
