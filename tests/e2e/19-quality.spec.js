// Master quality pass (Dec 2026): one test per defect fixed, so none can come back.
import { test, expect } from "@playwright/test";
import { execSync } from "node:child_process";
import { isPhone } from "../../src/phone.js";
import { BASE, adminApi, addToCart, checkout, orderByRef, freshPhone, productBySlug } from "./helpers.js";

test("HEAD: same status and headers as GET, no body, sign-in walls and redirects unchanged, nothing written", async () => {
  for (const path of ["/", "/boutique", "/p/canon-eos-r6", "/faq", "/garantie", "/suivi", "/vendre", "/panier", "/sitemap.xml", "/robots.txt"]) {
    const [h, g] = await Promise.all([fetch(BASE + path, { method: "HEAD" }), fetch(BASE + path)]);
    expect(h.status, path).toBe(g.status);
    expect(h.status, path).toBe(200);
    for (const k of ["content-type", "content-security-policy", "x-content-type-options", "referrer-policy", "x-robots-tag", "cache-control"])
      expect(h.headers.get(k), `${path} ${k}`).toBe(g.headers.get(k));
    expect(await h.text(), path).toBe("");
  }
  expect((await fetch(BASE + "/page-inexistante", { method: "HEAD" })).status).toBe(404);
  // Redirects stay redirects (someone else's confirmation page → tracking).
  const r = await fetch(BASE + "/merci/TM-ZZZZZ", { method: "HEAD", redirect: "manual" });
  expect(r.status).toBe(303);
  expect(r.headers.get("location")).toContain("/suivi");
  // Protected routes stay protected.
  for (const p of ["/api/admin/orders", "/api/admin/commerce", "/mcp"]) expect((await fetch(BASE + p, { method: "HEAD" })).status, p).toBe(401);
  expect(await (await fetch(BASE + "/admin", { method: "HEAD" })).text()).toBe("");
  // A POST-only route is not run by HEAD.
  const before = (await adminApi("GET", "/orders")).data.length;
  expect((await fetch(BASE + "/commande", { method: "HEAD" })).status).not.toBe(303);
  expect((await adminApi("GET", "/orders")).data.length).toBe(before);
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

test("warranty remedy: empty means a neutral sentence; the owner's text shows on Garantie, FAQ and help, as text", async ({ request }) => {
  const before = (await adminApi("GET", "/commerce")).data;
  expect(before.com_warranty_remedy).toBe("");
  const neutral = "solution prévue par la garantie";
  const pages = ["/garantie", "/faq", "/aide"];
  try {
    for (const p of pages) expect(await (await request.get(p)).text(), p).toContain(neutral);
    // A placeholder that is obviously a test, never a commercial term.
    const text = "TEXTE DE TEST e2e — remède";
    expect((await adminApi("PUT", "/commerce", { com_warranty_remedy: text })).status).toBe(200);
    for (const p of pages) {
      const html = await (await request.get(p)).text();
      expect(html.split(text).length - 1, `${p} shows it`).toBeGreaterThanOrEqual(1);
      expect(html, p).not.toContain(neutral);
    }
    // Staff text is text: markup is escaped on the pages and inside the FAQ's structured data.
    expect((await adminApi("PUT", "/commerce", { com_warranty_remedy: 'TEST <script>alert(1)</script> "x" </script>' })).status).toBe(200);
    for (const p of pages) {
      const html = await (await request.get(p)).text();
      expect(html, p).not.toContain("<script>alert(1)");
      expect(html, p).toMatch(/TEST (&lt;|\\u003c)script/);
    }
    // Over the limit: cut, not refused, and never more than 600 characters.
    await adminApi("PUT", "/commerce", { com_warranty_remedy: "x".repeat(900) });
    expect((await adminApi("GET", "/commerce")).data.com_warranty_remedy.length).toBeLessThanOrEqual(600);
  } finally {
    // Restored even when an assertion above fails.
    await adminApi("PUT", "/commerce", { ...before, com_warranty_remedy: "" });
  }
  expect((await adminApi("GET", "/commerce")).data.com_warranty_remedy).toBe("");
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

test("phone check: the tracking form, the checkout form and the server agree on the same inputs", async ({ page }) => {
  const inputs = ["06 12 34 56 78", "+212 6 12 34 56 78", "212612345678", "00212 6 12 34 56 78", "06.12.34.56.78", "0812345678", "+33 6 12 34 56 78", "+212 06 12 34 56 78", "abc"];
  // Tracking form (public/ui.js): the reference is left empty so the form never sends.
  await page.goto("/suivi");
  for (const v of inputs) {
    await page.fill("input[name=phone]", v);
    await page.click(".track-form button[type=submit]");
    await expect(page.locator("input[name=phone]"), v).toHaveAttribute("aria-invalid", String(!isPhone(v)));
  }
  // Checkout form (public/shop.js) and the server: the address is left empty, so nothing is ever saved.
  await addToCart(page, "sandisk-carte-sd-extreme-pro-128-go");
  await page.goto("/panier");
  const form = await page.evaluate(() => Object.fromEntries(new FormData(document.querySelector("form[action='/commande']"))));
  for (const v of inputs) {
    await page.fill("input[name=phone]", v);
    await page.locator("input[name=phone]").blur();
    await expect(page.locator("input[name=phone]"), v).toHaveAttribute("aria-invalid", String(!isPhone(v)));
    const r = await page.request.post("/commande", { headers: { origin: BASE }, form: { ...form, name: "Parité", phone: v, city: "Agadir", address: "" }, maxRedirects: 0 });
    const body = await r.text();
    expect(r.status(), v).toBe(400);
    expect(/Vérifiez votre téléphone/.test(body), `server on ${v}`).toBe(!isPhone(v));
  }
});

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

// Homepage hero: one preload, the photo the page shows first; the arrivals stack steps by keyboard too.
test("homepage: the hero photo is preloaded, and the phone stack steps with its buttons and stops at the ends", async ({ page }) => {
  await page.goto("/");
  const pre = page.locator("link[rel=preload][as=image]");
  await expect(pre).toHaveCount(1);
  expect(await pre.getAttribute("href")).toBe(await page.locator('.h3-hero img[data-lcp="all"]').getAttribute("src"));
  const ctl = page.locator("[data-stack-ctl]");
  const n = await page.locator("#arrivages .card-wrap").count();
  test.skip(n < 2, "needs two arrivals");
  const next = ctl.locator("[data-stack-next]");
  await next.focus();
  for (let i = 1; i < n; i++) await page.keyboard.press("Enter");
  await expect(ctl.locator("[data-stack-pos]")).toHaveText(new RegExp(`^${String(n).padStart(2, "0")} /`));
  await expect(next).toBeDisabled();
});
