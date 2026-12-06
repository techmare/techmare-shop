// Caching rules. Workers Caching (wrangler.jsonc) stores at Cloudflare's edge whatever is sent as cacheable:
// product photos must be, everything else must not (pages carry the cart and "in your cart" marks).
// The edge itself only exists on Cloudflare: after a deploy, check `cf-cache-status: HIT` on a photo.
import { test, expect } from "@playwright/test";
import { addToCart } from "./helpers.js";

async function firstImage(request) {
  const html = await (await request.get("/p/sony-fe-24-70mm-f-2-8-gm")).text();
  return html.match(/\/img\/\d+\/m/)[0];
}

test("product photos are real images, cacheable for a year by browsers and the edge", async ({ request }) => {
  const r = await request.get(await firstImage(request));
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toMatch(/^image\//);
  expect(r.headers()["cache-control"]).toMatch(/public/);
  expect(r.headers()["cache-control"]).toMatch(/max-age=31536000/);
  expect(r.headers()["set-cookie"]).toBeUndefined();
});

test("pages, search and missing photos are never cacheable at the edge", async ({ request }) => {
  for (const path of ["/", "/occasion", "/p/sony-fe-24-70mm-f-2-8-gm", "/api/search?q=sony", "/robots.txt", "/img/999999/m", "/admin"]) {
    const r = await request.get(path, { maxRedirects: 0 });
    expect(r.headers()["cache-control"], path).toMatch(/private|no-store/);
  }
});

test("a page showing the cart is private to its visitor", async ({ page }) => {
  await addToCart(page, "sony-batterie-np-fz100");
  const r = await page.goto("/p/sony-batterie-np-fz100");
  expect(r.headers()["cache-control"]).toMatch(/private|no-store/);
  await expect(page.locator(".cart-count:not(.fav-count)", { hasText: /\d/ }).first()).toBeVisible();
});

test("the stylesheet is one fingerprinted file, cached for a year; pages carry no inline copy", async ({ request }) => {
  const html = await (await request.get("/")).text();
  expect(html).not.toContain("<style");
  const href = html.match(/<link rel="stylesheet" href="(\/s\/[0-9a-z]+\.css)">/)[1];
  const r = await request.get(href);
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toMatch(/^text\/css/);
  expect(r.headers()["cache-control"]).toMatch(/public, max-age=31536000, immutable/);
  expect(r.headers()["set-cookie"]).toBeUndefined();
  expect((await r.text()).length).toBeGreaterThan(50000);
  // An old fingerprint (a page opened before a deploy) still gets styled, but that copy is never cached.
  const old = await request.get("/s/0ld.css");
  expect(old.status()).toBe(200);
  expect(old.headers()["cache-control"]).toMatch(/private, no-cache/);
});
