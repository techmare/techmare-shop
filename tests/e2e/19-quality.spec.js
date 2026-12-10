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

// Carousel: autoplay every 4 s (public/ui.js DELAY). Paused, it must stay on its slide longer than that.
const slideAt = (page) => page.locator(".pm-car").evaluate((c) => Math.round(c.scrollLeft / c.clientWidth));
const barOn = (page) => page.locator(".pm-bar").evaluateAll((bs) => bs.findIndex((b) => b.classList.contains("on")));

test("carousel: Pause holds the slide past the 4 s interval, Lecture resumes, names and preload are right", async ({ page }) => {
  await page.goto("/");
  test.skip((await page.locator(".pm-slide").count()) < 2, "needs two featured products");
  const car = page.locator(".pm-car");
  await expect(car).toHaveAttribute("role", "region");
  await expect(car).toHaveAttribute("aria-label", "À la une");
  expect(await page.locator(".pm-slide").first().getAttribute("aria-label")).toBeNull(); // named by its visible tag (WCAG 2.5.3)
  const toggle = page.getByRole("button", { name: "Pause" });
  await expect(toggle).toBeVisible();
  const box = await toggle.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(24);
  expect(box.width).toBeGreaterThanOrEqual(24);

  // Playing: it moves on within one interval (+ margin).
  await expect.poll(() => slideAt(page), { timeout: 6000 }).toBe(1);
  // Paused (keyboard, like a switch user): the slide stays put for 6 s, well over the 4 s interval.
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Lecture" })).toBeFocused(); // focus stays on the control
  await expect(page.locator(".pm-bars")).not.toHaveClass(/playing/);
  const held = await slideAt(page);
  await page.waitForTimeout(6000);
  expect(await slideAt(page)).toBe(held);
  // Swiping while paused moves the bars with the slide.
  await car.evaluate((c) => c.scrollTo({ left: 0, behavior: "instant" }));
  await expect.poll(() => barOn(page)).toBe(0);
  // Resumed: it moves on again within one interval.
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect(page.locator(".pm-bars")).toHaveClass(/playing/);
  await expect.poll(() => slideAt(page), { timeout: 6000 }).toBe(1);

  // Preload: one per layout, pointing at the image that layout shows.
  const pre = page.locator('link[rel=preload][as=image][media="(max-width: 819px)"]');
  await expect(pre).toHaveCount(1);
  expect(await pre.getAttribute("href")).toBe(await page.locator('.pm-slide img[data-lcp="phone"]').first().getAttribute("src"));
  await expect(page.locator('link[rel=preload][as=image][media="(min-width: 820px)"]')).toHaveCount(1);
  expect(await page.locator(".pm-sheet img").first().getAttribute("srcset")).toMatch(/\/t 480w/);
});

test("carousel keyboard: arrows move the slide and focus with it; focus inside stops autoplay", async ({ page }) => {
  await page.goto("/");
  test.skip((await page.locator(".pm-slide").count()) < 2, "needs two featured products");
  const first = page.locator(".pm-slide").first();
  await first.focus();
  await expect(page.locator(".pm-bars")).not.toHaveClass(/playing/); // focus inside = held
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".pm-slide").nth(1)).toBeFocused();
  await expect.poll(() => slideAt(page)).toBe(1);
  expect(await barOn(page)).toBe(1);
  // The focused slide is on screen, so Enter opens what the customer sees.
  const onScreen = async () => { const r = await page.locator(".pm-slide").nth(1).boundingBox(); return r.x >= -1 && r.x + r.width <= page.viewportSize().width + 1; };
  await expect.poll(onScreen).toBe(true); // once the smooth scroll settles
  const href = await page.locator(".pm-slide").nth(1).getAttribute("href");
  await page.keyboard.press("ArrowLeft");
  await expect(first).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$"));
});

test("carousel under reduced motion: never moves on its own, no Pause button, still swipeable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  test.skip((await page.locator(".pm-slide").count()) < 2, "needs two featured products");
  await expect(page.locator("[data-carousel-toggle]")).toBeHidden();
  await expect(page.locator(".pm-bars")).not.toHaveClass(/playing/);
  await page.waitForTimeout(5000);
  expect(await slideAt(page)).toBe(0);
  await page.locator(".pm-car").evaluate((c) => c.scrollTo({ left: c.clientWidth, behavior: "instant" }));
  await expect.poll(() => barOn(page)).toBe(1); // bars follow a swipe even when nothing plays
});
