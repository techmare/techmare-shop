// Full-page screenshots of every store page type, light and dark, plus open menus and the backoffice.
import { test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { BASE, adminApi, adminState } from "../e2e/helpers.js";

const OUT = `.visual/${process.env.VISUAL_OUT || "run"}`;

async function urls() {
  const { data } = await adminApi("GET", "/products");
  const pick = (f) => data.find(f)?.slug;
  const res = await fetch(`${BASE}/`);
  const html = await res.text();
  const links = [...html.matchAll(/href="(\/[^"#?]*)"/g)].map((m) => m[1])
    .filter((u) => !/^\/(img|rimg|p|admin|fonts|favicon|style|demo)\b|\.\w+$/.test(u));
  return [...new Set([
    ...links,
    "/?q=sony", "/recherche?q=objectif", "/page-qui-n-existe-pas", "/favoris", "/panier",
    `/p/${pick((p) => p.condition === "occasion" && p.category === "boitier")}`,
    `/p/${pick((p) => p.condition === "occasion" && p.old_price > p.price && p.new_price)}`,
    `/p/${pick((p) => p.condition === "neuf" && p.stock > 0)}`,
    `/p/${pick((p) => p.category === "accessoire")}`,
  ])].sort();
}

const name = (u) => (u === "/" ? "home" : u.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "_"));

async function shoot(page, file) {
  await page.waitForLoadState("networkidle");
  // Lazy photos below the fold: load them all, and wait until each one is decoded.
  await page.evaluate(async () => {
    document.querySelectorAll("img[loading=lazy]").forEach((i) => (i.loading = "eager"));
    await Promise.all([...document.images].map((i) => (i.complete ? i.decode().catch(() => {}) : new Promise((r) => { i.onload = i.onerror = r; }).then(() => i.decode().catch(() => {})))));
    await document.fonts.ready;
  });
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${OUT}/${file}.png`, fullPage: true, animations: "disabled", caret: "hide" });
}

test("store pages", async ({ page }, info) => {
  mkdirSync(OUT, { recursive: true });
  const list = await urls();
  console.log(`${list.length} pages`);
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    for (const u of list) {
      await page.goto(u);
      await shoot(page, `${info.project.name}-${scheme}-${name(u)}`);
    }
  }
});

test("cart with an item, menus open", async ({ page }, info) => {
  mkdirSync(OUT, { recursive: true });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { data } = await adminApi("GET", "/products");
  const p = data.find((x) => x.condition === "neuf" && x.stock > 2);
  await page.goto(`/p/${p.slug}`);
  await page.locator(".details form.buy button[value=stay]").first().click();
  await page.goto("/panier");
  await shoot(page, `${info.project.name}-light-cart_full`);
  await page.goto("/");
  if (info.project.name === "phone") {
    await page.locator('a[href="#menu"]').first().click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/${info.project.name}-light-drawer.png`, animations: "disabled" });
  } else {
    for (const label of ["Boutique", "Occasions", "Marques", "Aide"]) {
      await page.locator(".mn-top", { hasText: label }).first().hover();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${OUT}/${info.project.name}-light-menu_${label}.png`, animations: "disabled" });
    }
  }
});

test("backoffice", async ({ browser }, info) => {
  mkdirSync(OUT, { recursive: true });
  const { cookie } = adminState();
  const i = cookie.indexOf("=");
  const ctx = await browser.newContext({ ...info.project.use, baseURL: BASE, reducedMotion: "reduce" });
  await ctx.addCookies([{ name: cookie.slice(0, i), value: cookie.slice(i + 1), url: "https://localhost:8799/", secure: true }]);
  const page = await ctx.newPage();
  await page.goto("/admin");
  await shoot(page, `${info.project.name}-admin-dashboard`);
  for (const tab of ["Orders", "Products"]) {
    await page.getByRole("button", { name: tab, exact: true }).click();
    await page.waitForTimeout(400);
    await shoot(page, `${info.project.name}-admin-${tab.toLowerCase()}`);
  }
  await page.locator("button.prod").first().click();
  await page.waitForTimeout(400);
  await shoot(page, `${info.project.name}-admin-editor`);
  await ctx.close();
});
