// Homepage refinement (Dec 2026): one delivery rule everywhere, used units only with their own photos.
import { test, expect } from "@playwright/test";
import { adminApi, productBySlug, addToCart } from "./helpers.js";

const NO_PHOTOS = "nikon-z6-ii"; // used, still a demo unit: no photos of its own (global-setup)

test("delivery reads the same on the homepage, a product page, the basket and the policy page", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".h3")).not.toContainText(/40\s?DH/); // the homepage names no fee: the basket does
  await addToCart(page, "gopro-hero12-black");
  await expect(page.locator(".deliv").first()).toContainText(/40\s?DH partout au Maroc/);
  await page.goto("/panier");
  await expect(page.locator("#fee")).toHaveText(/40\s?DH/); // before any city is chosen
  await expect(page.locator("#fee-note")).toBeHidden();
  await page.goto("/livraison-retours");
  await expect(page.locator("main")).toContainText("quelle que soit la ville");
  for (const path of ["/", "/livraison-retours", "/faq", "/p/gopro-hero12-black"]) {
    await page.goto(path);
    await expect(page.locator("main"), path).not.toContainText(/dépendent de votre ville|selon votre ville/);
  }
});

test("a used unit without its own photos shows no photo, cannot be ordered, and is not featured", async ({ page, request }) => {
  const p = await productBySlug(NO_PHOTOS);
  await page.goto(`/p/${NO_PHOTOS}`);
  await expect(page.locator(".gallery img")).toHaveCount(0);
  await expect(page.locator(".gallery .ph-soon")).toContainText("en préparation");
  await expect(page.locator("form.buy")).toHaveCount(0);
  await expect(page.locator(".buybar")).toHaveCount(0);
  await expect(page.locator(".soon-box a")).toHaveAttribute("href", /wa\.me/);
  // Posting it to the basket anyway: it is taken out with an explanation, and checkout is impossible.
  await page.evaluate((id) => { const f = document.createElement("form"); f.method = "post"; f.action = "/panier"; f.innerHTML = `<input name="id" value="${id}"><input name="action" value="add">`; document.body.append(f); f.submit(); }, p.id);
  await page.waitForURL(/\/panier$/);
  await expect(page.locator("main")).toContainText("attend ses photos");
  await expect(page.locator("#pay")).toHaveCount(0);
  // In listings: a labelled frame and "Photos à venir"; never in the hero, the Sélection or the contact sheet.
  await page.goto("/occasion");
  const card = page.locator(`#c${p.id}`);
  await expect(card.locator(".ph-soon")).toBeVisible();
  await expect(card.locator(".avail")).toHaveText("Photos à venir");
  await page.goto("/");
  for (const sel of [".h3-hero", ".h3-facts", ".h3-report"]) await expect(page.locator(`${sel} a[href="/p/${NO_PHOTOS}"]`), sel).toHaveCount(0);
  // Search suggestions give no photo for it.
  const s = await (await request.get("/api/search?q=z6")).json();
  const hit = (s.results || []).find((r) => r.slug === NO_PHOTOS);
  if (hit) expect(hit.cover).toBeNull();
});

test("on a phone the hero circle stays on screen and its tag opens the product", async ({ page }) => {
  await page.goto("/");
  const ring = await page.locator(".h3 .pick-ring").boundingBox();
  expect(ring.x).toBeGreaterThanOrEqual(0);
  expect(ring.x + ring.width).toBeLessThanOrEqual(page.viewportSize().width);
  await page.locator(".h3-tag a").click();
  await expect(page).toHaveURL(/\/p\//);
});
