// Price hierarchy (at most one crossed-out price) and text contrast on the red surfaces.
import { test, expect } from "@playwright/test";
import { adminApi } from "./helpers.js";

test("a used item on sale shows one crossed-out price; the new price is a plain comparison", async ({ page }) => {
  const { data } = await adminApi("GET", "/products");
  const p = data.find((x) => x.condition === "occasion" && x.old_price > x.price && x.new_price > x.price);
  await page.goto(`/p/${p.slug}`);
  const d = page.locator(".details");
  await expect(d.locator("s")).toHaveCount(1);
  await expect(d.locator("s")).toHaveText(new RegExp(String(p.old_price).replace(/\B(?=(\d{3})+(?!\d))/g, "\\s?")));
  await expect(d.locator(".saving")).toContainText("neuf");
  await expect(d.locator(".saving s")).toHaveCount(0);
});

// WCAG AA: 4.5:1 for normal text. Measures what the browser actually paints, opacity included.
const contrastOf = (loc) => loc.evaluate((el) => {
  const lum = (c) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const rgba = (s) => s.match(/[\d.]+/g).map(Number);
  const [r, g, b, a0 = 1] = rgba(getComputedStyle(el).color);
  let a = a0; for (let e = el; e; e = e.parentElement) a *= +getComputedStyle(e).opacity;
  let bg; for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if ((c[3] ?? 1) > 0.5) { bg = c; break; } }
  const fg = [r, g, b].map((x, i) => a * x + (1 - a) * bg[i]);
  const [l1, l2] = [lum(fg), lum(bg)];
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
});

test("text on paper, white and carbon surfaces (home, buy button) reaches 4.5:1", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("/");
    for (const sel of [".pm-lead", ".pm-lab span", ".pm-annot", ".pm-small", ".pm-journey .pm-annot", ".pm-journey li span:not(.pm-annot)", ".pm-tag", ".pm-door.dark .cond", ".pm-close .pm-lab span", ".pm-close h2 span"]) expect(await contrastOf(page.locator(sel).first()), `phone ${scheme} ${sel}`).toBeGreaterThanOrEqual(4.5);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    for (const sel of [".eh-lead", ".eh-plate span", ".eh-cap a", ".eh-pick .spec-rows dt", ".eh-list .annot", ".eh-service dt", ".eh-close-grid p", ".eh-close .eh-plate span"]) expect(await contrastOf(page.locator(sel).first()), `${scheme} ${sel}`).toBeGreaterThanOrEqual(4.5);
    await page.setViewportSize({ width: 412, height: 915 });
  }
  const { data } = await adminApi("GET", "/products");
  await page.goto(`/p/${data.find((x) => x.stock > 0 && x.active).slug}`);
  const small = page.locator(".buy .primary-btn small").first();
  if (await small.count()) expect(await contrastOf(small)).toBeGreaterThanOrEqual(4.5);
});
