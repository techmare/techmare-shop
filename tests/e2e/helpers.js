// Shared helpers: the local store's address and a backoffice session made by global-setup.
import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";

export const BASE = "http://localhost:8799";
export const STATE_FILE = ".wrangler/e2e-admin.json";
export const OWNER = { email: "owner@e2e.test", password: "e2e-owner-password-123", name: "Owner" };

// Session cookies are Secure; Node's fetch with an explicit Cookie header avoids cookie-jar rules on http://localhost.
export function adminState() {
  return JSON.parse(readFileSync(STATE_FILE, "utf8"));
}

export async function adminApi(method, path, body) {
  const { cookie, csrf } = adminState();
  const r = await fetch(`${BASE}/api/admin${path}`, {
    method,
    headers: { cookie, origin: BASE, "x-csrf-token": csrf, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data };
}

export async function productBySlug(slug) {
  const { data } = await adminApi("GET", "/products");
  const p = data.find((x) => x.slug === slug);
  if (!p) throw new Error(`No product ${slug}`);
  return p;
}

// Puts one product in this browser's cart through the real product-page button.
export async function addToCart(page, slug) {
  await page.goto(`/p/${slug}`);
  await page.locator(".details form.buy button[value=stay]").first().click();
  await expect(page).toHaveURL(new RegExp(`/p/${slug}\\?ajoute=1`));
}

// Fills and sends the checkout form on /panier. Returns the response page.
export async function checkout(page, { name = "Client Test", phone = "0612345678", city = "Marrakech", address = "Rue 1, Guéliz" } = {}) {
  await page.goto("/panier");
  await page.locator("input[name=name]").fill(name);
  await page.locator("input[name=phone]").fill(phone);
  await page.locator("select[name=city]").selectOption(city);
  await page.locator("[name=address]").fill(address);
  await page.locator("#pay").click();
}

// "12 900 DH" with any kind of space between thousands (the store uses a narrow no-break space).
export const priceRe = (n) => new RegExp(String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\\s?") + "\\s?DH");

// A fresh phone per order keeps the store's "2 open orders per phone" rule out of the way.
let n = 0;
export const freshPhone = () => `06${String(Date.now() % 1e6).padStart(6, "0")}${String(++n % 100).padStart(2, "0")}`;

// The order row for a reference, from the backoffice API.
export async function orderByRef(ref) {
  const { data } = await adminApi("GET", `/orders?q=${ref}`);
  return data.find((o) => o.ref === ref);
}

// A browser page signed in to the backoffice as the owner.
export async function adminPage(browser) {
  const { cookie } = adminState();
  const context = await browser.newContext({ baseURL: BASE });
  await context.addCookies(cookie.split(/;\s*/).map((c) => {
    const i = c.indexOf("=");
    return { name: c.slice(0, i), value: c.slice(i + 1), url: BASE.replace("http:", "https:") + "/", secure: true };
  }));
  return { context, page: await context.newPage() };
}
