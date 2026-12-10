// Master quality pass (Dec 2026): one test per defect fixed, so none can come back.
import { test, expect } from "@playwright/test";
import { execSync } from "node:child_process";
import { BASE, adminApi, addToCart, checkout, orderByRef, freshPhone, productBySlug } from "./helpers.js";

test("HEAD requests are answered like GET, without a body (monitors and link checkers got 404)", async () => {
  for (const path of ["/", "/boutique", "/p/canon-eos-r6", "/faq", "/garantie"]) {
    const r = await fetch(BASE + path, { method: "HEAD" });
    expect(r.status, path).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/html");
    expect(r.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(await r.text()).toBe("");
  }
  expect((await fetch(BASE + "/page-inexistante", { method: "HEAD" })).status).toBe(404);
});

test("search: « objectif pour r6 » lists only lenses on the R6's mount, and the sensor size keeps its spelling", async ({ page }) => {
  await page.goto("/?q=objectif+pour+r6");
  await expect(page.locator(".notice, .search-note, p").filter({ hasText: "Objectifs compatibles avec le Canon EOS R6" }).first()).toBeVisible();
  const names = await page.locator(".grid .name, .card .name").allTextContents();
  expect(names.length).toBeGreaterThan(0);
  for (const n of names) expect(n).toMatch(/^RF /);
  await page.goto("/?q=aps-c");
  await expect(page.getByText("Boîtiers et objectifs : APS-C.")).toBeVisible();
});

test("warranty remedy: empty means a neutral sentence; the owner's text shows on Garantie, FAQ and help", async ({ request }) => {
  const before = (await adminApi("GET", "/commerce")).data;
  expect(before.com_warranty_remedy).toBe("");
  const neutral = "solution prévue par la garantie";
  for (const p of ["/garantie", "/faq", "/aide"]) expect(await (await request.get(p)).text(), p).toContain(neutral);

  const text = "Remède e2e : réparation, sinon échange.";
  expect((await adminApi("PUT", "/commerce", { com_warranty_remedy: text })).status).toBe(200);
  for (const p of ["/garantie", "/faq", "/aide"]) {
    const html = await (await request.get(p)).text();
    expect(html, p).toContain("Remède e2e");
    expect(html, p).not.toContain(neutral);
  }
  // Staff text is shown as text, never as markup.
  await adminApi("PUT", "/commerce", { com_warranty_remedy: "Réparation <script>alert(1)</script>" });
  for (const p of ["/garantie", "/faq", "/aide"]) expect(await (await request.get(p)).text(), p).not.toContain("<script>alert(1)");
  await adminApi("PUT", "/commerce", { ...before, com_warranty_remedy: "" });
  expect(await (await request.get("/garantie")).text()).toContain(neutral);
});

test("phone numbers typed as 00212… are accepted at checkout and find the order in tracking", async ({ page }) => {
  execSync(`npx wrangler d1 execute DB --local --persist-to .wrangler/e2e --command "DELETE FROM rate_limits WHERE key LIKE 'order:%' OR key LIKE 'track:%'"`, { stdio: "ignore" });
  const local = freshPhone();
  const intl = "00212 " + local.slice(1);
  await addToCart(page, "sandisk-carte-sd-extreme-pro-128-go");
  await checkout(page, { phone: intl, city: "Agadir" });
  await expect(page).toHaveURL(/\/merci\/TM-/);
  const ref = page.url().match(/TM-[A-Z0-9]+/)[0];
  const o = await orderByRef(ref);
  expect(o.phone).toBe(local); // saved in one form: staff search, WhatsApp links and "other orders" match it

  await page.goto("/suivi");
  await page.fill("input[name=ref]", ref);
  await page.fill("input[name=phone]", local); // the same number, typed the local way
  await page.click(".track-form button[type=submit]");
  await expect(page.locator(".track-head h2")).toHaveText(`Commande ${ref}`);
  // Privacy unchanged: a different phone still finds nothing.
  await page.fill("input[name=phone]", "0699999999");
  await page.click(".track-form button[type=submit]");
  await expect(page.locator(".track-result")).toHaveCount(0);
  await adminApi("PATCH", `/orders/${o.id}`, { status: "annulée", expect: "nouvelle" });
});

const post = (path, fields) => fetch(BASE + path, { method: "POST", redirect: "manual", headers: { origin: BASE, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields) });

test("restock alerts: 00212 is accepted, saved as 06…, and the same person typed two ways is one alert", async () => {
  execSync(`npx wrangler d1 execute DB --local --persist-to .wrangler/e2e --command "DELETE FROM rate_limits WHERE key LIKE 'alert:%'"`, { stdio: "ignore" });
  const p = await productBySlug("godox-panneau-led-sl60w");
  const local = freshPhone();
  expect((await post("/alerte", { product_id: p.id, name: "Alerte e2e", phone: "00212 " + local.slice(1) })).status).toBe(303);
  expect((await post("/alerte", { product_id: p.id, name: "Alerte e2e", phone: local })).status).toBe(303);
  const mine = (await adminApi("GET", `/alerts?product=${p.id}`)).data.filter((a) => a.name === "Alerte e2e");
  expect(mine.map((a) => a.phone)).toEqual([local]);
  expect((await post("/alerte", { product_id: p.id, name: "x", phone: "00212 812345678" })).status).toBe(400);
});

test("buy-in form: 00212 is accepted and saved as 06…; a foreign number is refused", async () => {
  execSync(`npx wrangler d1 execute DB --local --persist-to .wrangler/e2e --command "DELETE FROM rate_limits WHERE key LIKE 'sell:%'"`, { stdio: "ignore" });
  const local = freshPhone();
  const form = { name: "Vendeur e2e", city: "Fès", category: "boitier", model: "Modèle e2e", condition: "bon" };
  const ok = await post("/vendre", { ...form, phone: "00212 " + local.slice(1) });
  expect(ok.status).toBe(200);
  expect(await ok.text()).toMatch(/VR-[A-Z0-9]{5}/);
  const row = (await adminApi("GET", "/sell")).data.find((r) => r.model === "Modèle e2e");
  expect(row.phone).toBe(local);
  expect((await post("/vendre", { ...form, phone: "+33 6 12 34 56 78" })).status).toBe(400);
});

test("phone homepage: hero slides are named by what they show, the carousel can be paused, the hero photo is preloaded", async ({ page }) => {
  await page.goto("/");
  const slide = page.locator(".pm-slide").first();
  expect(await slide.getAttribute("aria-label")).toBeNull(); // name comes from the visible tag (WCAG 2.5.3)
  const toggle = page.locator("[data-carousel-toggle]");
  if (await page.locator(".pm-slide").count() > 1) {
    await expect(toggle).toBeVisible();
    const box = await toggle.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(24);
    await toggle.click();
    await expect(toggle).toHaveText("Lecture");
    await expect(page.locator(".pm-bars")).not.toHaveClass(/playing/);
    await toggle.click();
    await expect(toggle).toHaveText("Pause");
  }
  const pre = page.locator('link[rel=preload][as=image][media="(max-width: 819px)"]');
  await expect(pre).toHaveCount(1);
  expect(await pre.getAttribute("href")).toBe(await page.locator('.pm-slide img[data-lcp="phone"]').first().getAttribute("src"));
  await expect(page.locator('link[rel=preload][as=image][media="(min-width: 820px)"]')).toHaveCount(1);
  // Small slots take the small rendition.
  expect(await page.locator(".pm-sheet img").first().getAttribute("srcset")).toMatch(/\/t 480w/);
});
