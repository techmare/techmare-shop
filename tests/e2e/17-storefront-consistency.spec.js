// Storefront consistency: one frame for every help page, one source for every commercial promise,
// a support page with real channels only, order tracking built from the order's own history, no overflow.
import { test, expect } from "@playwright/test";
import { execSync } from "node:child_process";
import { adminApi, addToCart, checkout, freshPhone, orderByRef } from "./helpers.js";

const HELP = ["/aide", "/faq", "/suivi", "/livraison-retours", "/garantie", "/vendre"];

test("every help page has the breadcrumb, the help menu, the same support block and the full footer", async ({ request }) => {
  for (const path of HELP) {
    const html = await (await request.get(path)).text();
    expect(html, path).toContain('class="crumbs"');
    expect(html, path).toContain('class="help-nav"');
    expect(html, path).toMatch(new RegExp(`href="${path}" aria-current="page"`));
    if (path !== "/aide") expect(html, path).toContain("Toutes les façons de nous joindre");
    expect(html, path).toContain("07 80 89 90 22");
    for (const href of ["/aide", "/faq", "/suivi", "/livraison-retours", "/garantie", "/a-propos"]) expect(html, `${path} footer ${href}`).toContain(`<a href="${href}">`);
  }
  const about = await (await request.get("/a-propos")).text();
  expect(about).toContain('class="crumbs"');
  expect(about).not.toContain('class="help-nav"');
});

test("no old brand name and no stray promise on any customer page", async ({ request }) => {
  const st = (await adminApi("GET", "/commerce")).data;
  const routes = ["/", "/aide", "/faq", "/suivi", "/livraison-retours", "/garantie", "/a-propos", "/vendre", "/guides", "/boutique", "/occasion", "/panier"];
  for (const r of routes) {
    const html = await (await request.get(r)).text();
    expect(html, r).not.toMatch(/Techmare Camera/i);
    expect(html, r).not.toMatch(/24 ?(à|-|–) ?72|3 mois|7 jours|15 jours|garantie constructeur/i);
  }
  // The delay and the warranty are the ones set in Commerce, wherever they are written.
  for (const r of ["/", "/faq", "/livraison-retours", "/a-propos"]) expect(await (await request.get(r)).text(), r).toContain(st.com_delay);
  for (const r of ["/", "/faq", "/garantie", "/a-propos"]) expect(await (await request.get(r)).text(), r).toContain(`${st.site_warranty_used} mois`);
  // The homepage returns line is the Commerce text, not a copy.
  expect(await (await request.get("/")).text()).toContain(st.com_returns.slice(0, 40));
});

test("support page: five topics with ready WhatsApp messages; /contact leads there; FAQ grouped by intent", async ({ page, request }) => {
  const r = await request.get("/contact", { maxRedirects: 0 });
  expect(r.status()).toBe(301);
  expect(r.headers().location).toMatch(/\/aide$/);
  await page.goto("/aide");
  await expect(page.locator("h1")).toHaveText("Aide & contact");
  await expect(page.locator(".help-topic")).toHaveCount(5);
  const wa = await page.locator(".help-topic .wa-link").first().getAttribute("href");
  expect(wa).toMatch(/^https:\/\/wa\.me\/212780899022\?text=/);
  await page.goto("/faq");
  const groups = await page.locator(".faq-group h2").allTextContents();
  expect(groups).toEqual(expect.arrayContaining(["Commander", "Payer", "Livraison", "Retours", "Garantie", "Matériel neuf", "Matériel d'occasion", "Conseil"]));
  await page.locator('.faq-jump a', { hasText: "Garantie" }).click();
  await expect(page).toHaveURL(/#f-garantie$/);
});

test("tracking shows dated steps from the order's history; wrong phone and bad format are explained", async ({ page }) => {
  execSync(`npx wrangler d1 execute DB --local --persist-to .wrangler/e2e --command "DELETE FROM rate_limits WHERE key LIKE 'order:%' OR key LIKE 'track:%'"`, { stdio: "ignore" });
  const phone = freshPhone();
  await addToCart(page, "sandisk-carte-sd-extreme-pro-128-go");
  await checkout(page, { phone, city: "Agadir" });
  const o = await orderByRef(page.url().match(/TM-[A-Z0-9]+/)[0]);
  await adminApi("PATCH", `/orders/${o.id}`, { status: "confirmée", expect: "nouvelle" });

  await page.goto("/suivi");
  await page.fill("input[name=ref]", "XX");
  await page.click(".track-form button[type=submit]");
  await expect(page.locator("#ref-err")).toBeVisible(); // stopped in the page, nothing sent

  await page.fill("input[name=ref]", o.ref.toLowerCase());
  await page.fill("input[name=phone]", "0600000000");
  await page.click(".track-form button[type=submit]");
  await expect(page.locator(".track-form .error")).toContainText("Aucune commande trouvée");
  await expect(page.locator(".track-result")).toHaveCount(0);

  await page.fill("input[name=phone]", phone);
  await page.click(".track-form button[type=submit]");
  await expect(page.locator(".track-head h2")).toHaveText(`Commande ${o.ref}`);
  const done = page.locator(".timeline li.done");
  await expect(done).toHaveCount(2);
  await expect(done.nth(1)).toContainText("Confirmée");
  await expect(done.nth(1).locator(".annot")).toHaveText(/\d{2}\/\d{2}\/\d{4}/);
  await expect(page.locator(".track-result")).not.toContainText("Rue"); // no address shown

  // Delivery failed: shown as its own step, in words.
  await adminApi("PATCH", `/orders/${o.id}`, { status: "expédiée", expect: "confirmée" });
  await adminApi("PATCH", `/orders/${o.id}`, { status: "échec", expect: "expédiée", reason: "Absent" });
  await page.reload();
  if (await page.locator(".track-result").count() === 0) {
    await page.fill("input[name=ref]", o.ref);
    await page.fill("input[name=phone]", phone);
    await page.click(".track-form button[type=submit]");
  }
  await expect(page.locator(".timeline li.warn", { hasText: "Livraison échouée" })).toBeVisible();
  await expect(page.locator(".track-now")).toContainText("nouvelle livraison");
  await adminApi("PATCH", `/orders/${o.id}`, { status: "retournée", expect: "échec" });
});

test("warranty cards read clearly (no dark box) and nothing overflows from 360 px to desktop", async ({ browser }) => {
  for (const width of [360, 375, 390, 430, 768, 1280]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await ctx.newPage();
    for (const r of ["/", "/aide", "/faq", "/suivi", "/garantie", "/livraison-retours", "/a-propos", "/guides", "/vendre", "/panier"]) {
      await page.goto(r);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(over, `${r} at ${width}px`).toBeLessThanOrEqual(0);
    }
    await page.goto("/garantie");
    const bg = await page.locator(".infocard .cond").first().evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    await ctx.close();
  }
});

test("owner decisions: refusing the parcel is free; only used units are described as tested", async ({ request, page }) => {
  for (const r of ["/faq", "/livraison-retours"]) expect(await (await request.get(r)).text(), r).toContain("ni l'article, ni la livraison");
  await page.goto("/garantie");
  const cards = page.locator(".infocard");
  await expect(cards.filter({ hasText: "Occasion" })).toContainText("testé");
  await expect(cards.filter({ hasText: "Neuf" })).not.toContainText(/testé|vérifié/);
  for (const r of ["/boutique", "/appareils-photo", "/pour/premier-appareil"]) expect(await (await request.get(r)).text(), r).not.toMatch(/neufs et d'occasion vérifiés|testés avant l'envoi/);
});
