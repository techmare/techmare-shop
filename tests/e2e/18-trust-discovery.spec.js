// Trust and discovery: search understands mounts and sensor sizes, checkout explains mistakes in French
// and sends once, every customer page has a breadcrumb, notes have contents and comparison tables.
import { test, expect } from "@playwright/test";
import { addToCart } from "./helpers.js";

const names = async (page, q) => {
  await page.goto(`/?q=${encodeURIComponent(q)}`);
  return page.locator(".card .name").allTextContents();
};

test("search: mounts and sensor sizes find the right gear, plain words still work", async ({ page }) => {
  const sonyE = (await names(page, "Sony E")).join(" | ");
  expect(sonyE).toMatch(/ZV-E10/);
  expect(sonyE).toMatch(/A7 IV/);
  expect(sonyE).not.toMatch(/Canon|Nikon/);
  for (const q of ["Canon RF", "monture RF", "RF mount"]) {
    const r = (await names(page, q)).join(" | ");
    expect(r, q).toMatch(/R6|RF 24-105/);
    expect(r, q).not.toMatch(/Sony|Nikon/);
  }
  const ff = await names(page, "plein format");
  expect(ff.length).toBeGreaterThan(1);
  expect((await names(page, "full-frame")).length).toBe(ff.length);
  expect((await names(page, "APS-C")).join(" | ")).not.toMatch(/A7 IV|R6/);
  expect((await names(page, "24-70")).join(" | ")).toMatch(/24-70/);
  expect((await names(page, "A7IV")).join(" | ")).toMatch(/A7 IV/);
});

test("checkout: empty or wrong fields get French messages next to them, no order is sent", async ({ page }) => {
  await addToCart(page, "sony-zv-e10-16-50mm");
  await page.goto("/panier");
  await page.locator("#pay").click();
  await expect(page).toHaveURL(/\/panier/);
  await expect(page.locator("#name-err")).toBeVisible();
  await expect(page.locator("#phone-err")).toBeVisible();
  await expect(page.locator("input[name=name]")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("input[name=name]")).toBeFocused();
  await page.locator("input[name=name]").fill("Client Test");
  await page.locator("input[name=phone]").fill("12345");
  await page.locator("#pay").click();
  await expect(page.locator("#name-err")).toBeHidden();
  await expect(page.locator("#phone-err")).toBeVisible();
  await expect(page.locator("input[name=phone]")).toBeFocused();
  await expect(page.locator("#pay")).toBeEnabled();
});

test("customer pages all carry a breadcrumb; compare page names its button in words", async ({ request }) => {
  for (const path of ["/favoris", "/avis", "/comparer", "/panier", "/guides"]) {
    expect(await (await request.get(path)).text(), path).toContain('class="crumbs"');
  }
  const cmp = await (await request.get("/comparer")).text();
  expect(cmp).not.toContain("▯▯");
});

test("notes: a long note opens with its contents and links to the next note", async ({ page }) => {
  await page.goto("/guides");
  await page.locator(".guide-grid a").first().click();
  const toc = page.locator(".note-toc a");
  if (await toc.count()) {
    const href = await toc.first().getAttribute("href");
    await expect(page.locator(`h2${href}`)).toHaveCount(1);
  }
  await expect(page.locator(".note-pager a").first()).toBeVisible();
});

test("phone: the help menu is one line that opens the full list", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/faq");
  const m = page.locator(".help-nav-m");
  await expect(m).toBeVisible();
  expect((await m.boundingBox()).height).toBeLessThan(70);
  await m.locator("summary").click();
  await expect(m.locator('a[href="/garantie"]')).toBeVisible();
});
