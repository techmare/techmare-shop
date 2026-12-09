// Used-gear record: inventory reference, per-category inspection checklist, disclosed defects, own-photo warning.
import { test, expect } from "@playwright/test";
import { BASE, adminApi, adminState } from "./helpers.js";

async function usedProduct(category) {
  const { data } = await adminApi("GET", "/products");
  const p = data.find((x) => x.condition === "occasion" && (!category || x.category === category) && x.stock > 0 && x.active);
  if (!p) throw new Error(`No used ${category || ""} product in the demo catalogue`);
  return p;
}
const save = (p, changes) => adminApi("PUT", `/products/${p.id}`, { ...p, ...changes, version: undefined, images: undefined });
const ref = (p) => `TM-U${String(p.id).padStart(4, "0")}`;

test("an inspection saved in the backoffice shows on the product page, defects included", async ({ page }) => {
  const p = await usedProduct("boitier");
  const inspection = { date: "2026-12-01", checks: { sensor: ["ok", ""], shutter: ["ok", ""], screen: ["defect", "Micro-rayure en bas à gauche de l'écran"], battery: ["na", ""] } };
  const r = await save(p, { inspection: JSON.stringify(inspection) });
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  try {
    await page.goto(`/p/${p.slug}`);
    const report = page.locator(".cond-report");
    await expect(report).toContainText(`Réf. ${ref(p)}`);
    await expect(report).toContainText("Contrôlé le 1 décembre 2026");
    await expect(report).toContainText("1 défaut signalé");
    await expect(report.locator(".cr-checks li")).toHaveCount(3); // N/A is not shown
    await expect(report.locator(".cr-checks li.bad")).toContainText("Micro-rayure en bas à gauche");
    await expect(report.locator(".cr-checks li.ok").first()).toContainText("Capteur");
  } finally {
    await save(p, { inspection: "" });
  }
  await page.goto(`/p/${p.slug}`);
  await expect(page.locator(".cr-checks")).toHaveCount(0);
  await expect(page.locator(".cond-report")).toContainText("Testé avant l'envoi");
});

test("a defect without a description is refused, and checks of another category are dropped", async () => {
  const p = await usedProduct("boitier");
  const bad = await save(p, { inspection: JSON.stringify({ checks: { shutter: ["defect", "  "] } }) });
  expect(bad.status).toBe(400);
  expect(JSON.stringify(bad.data)).toContain("describe the defect");

  const ok = await save(p, { inspection: JSON.stringify({ checks: { fungus: ["ok", ""], sensor: ["ok", ""] } }) });
  expect(ok.status).toBe(200);
  try {
    const { data } = await adminApi("GET", "/products");
    const saved = JSON.parse(data.find((x) => x.id === p.id).inspection);
    expect(Object.keys(saved.checks)).toEqual(["sensor"]);
  } finally {
    await save(p, { inspection: "" });
  }
});

test("switching an item to new clears its inspection", async () => {
  const p = await usedProduct("objectif");
  await save(p, { inspection: JSON.stringify({ date: "2026-11-30", checks: { fungus: ["ok", ""] } }) });
  try {
    // Switching the item to new clears the record: new items carry no inspection.
    const r = await save(p, { condition: "neuf", inspection: JSON.stringify({ checks: { fungus: ["ok", ""] } }) });
    expect(r.status).toBe(200);
    const { data } = await adminApi("GET", "/products");
    expect(data.find((x) => x.id === p.id).inspection).toBeFalsy();
  } finally {
    await save(p, { condition: "occasion", inspection: "" });
  }
});

test("the backoffice warns when a used item has only illustration photos, and shows the checklist", async ({ browser }) => {
  // A used item listed with no photo at all: the warning must show (the save is still allowed).
  const base = await usedProduct("boitier");
  const { id, slug, images, ...fields } = base;
  const made = await adminApi("POST", "/products", { ...fields, name: `${base.name} e2e sans photo`, active: false, images: [] });
  expect(made.status, JSON.stringify(made.data)).toBe(200);
  const p = made.data;
  const { cookie } = adminState();
  const context = await browser.newContext({ baseURL: BASE });
  await context.addCookies(cookie.split(/;\s*/).map((c) => {
    const i = c.indexOf("=");
    return { name: c.slice(0, i), value: c.slice(i + 1), url: BASE.replace("http:", "https:") + "/", secure: true };
  }));
  const page = await context.newPage();
  await page.goto("/admin");
  // On a phone the pages are behind the « Menu » button.
  if (await page.locator("#menubtn").isVisible()) await page.locator("#menubtn").click();
  await page.locator('#tabs [data-tab="products"]').click();
  const link = page.locator(`button.prod[data-id="${p.id}"]`);
  await expect(page.locator("tr", { has: link })).toContainText("No own photos");
  await link.click();
  await expect(page.locator("#photo-warn")).toBeVisible();
  await expect(page.locator("#insp")).toContainText(ref(p));
  await expect(page.locator("#insp [data-ck]").first()).toBeVisible();
  // Picking "Defect" without a note is stopped in the form itself.
  await page.locator('#insp [data-ck="shutter"]').selectOption("defect");
  await page.locator("form button[type=submit]").last().click();
  await expect(page.locator(".toast.bad")).toContainText("Describe each defect");
  await context.close();
  await adminApi("DELETE", `/products/${p.id}`);
});
