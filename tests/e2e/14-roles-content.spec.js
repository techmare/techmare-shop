// TECHMARE Operations, phase 3: roles checked by the server, two-step sign-in for admins,
// homepage / notes drafts with publish and restore, and the commerce rules every page reads.
import { test, expect } from "@playwright/test";
import { createHmac } from "node:crypto";
import { execSync } from "node:child_process";
import { BASE, adminApi } from "./helpers.js";

const PW = "e2e-staff-password-456";

// These tests sign in many times from one address: clear the sign-in rate limit first.
test.beforeEach(() => {
  execSync(`npx wrangler d1 execute DB --local --persist-to .wrangler/e2e --command "DELETE FROM rate_limits WHERE key LIKE 'login%' OR key LIKE 'fail:%'"`, { stdio: "ignore" });
});

// A second-factor code from a base32 secret (what a phone app would show).
function totp(secret, offset = 0) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secret) bits += A.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(Date.now() / 30000) + offset, 4);
  const h = createHmac("sha1", key).update(msg).digest();
  const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, "0");
}

// Signs in with the login form; returns an API caller for that session (or { error }).
async function signIn(email, password, code) {
  const form = new URLSearchParams({ email, password, ...(code ? { code } : {}) });
  const r = await fetch(`${BASE}/admin/login`, { method: "POST", body: form, redirect: "manual", headers: { origin: BASE } });
  const cookie = (r.headers.get("set-cookie") || "").split(";")[0];
  if (!cookie.includes("tm_sess")) return { error: r.status };
  const page = await (await fetch(`${BASE}/admin`, { headers: { cookie } })).text();
  const csrf = (page.match(/"csrf":"([^"]+)"/) || [])[1];
  const api = async (method, path, body) => {
    const x = await fetch(`${BASE}/api/admin${path}`, { method, headers: { cookie, origin: BASE, "x-csrf-token": csrf, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const t = await x.text();
    let data; try { data = JSON.parse(t); } catch { data = t; }
    return { status: x.status, data };
  };
  return { api, cookie };
}

// A new team member with a role, past the "change your temporary password" step.
async function member(role, tag = role) {
  const email = `${tag}-${Date.now() % 1e6}@e2e.test`;
  const made = await adminApi("POST", "/users", { email, name: tag, password: "temporary-pass-123", role });
  expect(made.status, JSON.stringify(made.data)).toBe(200);
  const s = await signIn(email, "temporary-pass-123");
  expect((await s.api("POST", "/me/password", { current: "temporary-pass-123", password: PW })).status).toBe(200);
  return { ...(await signIn(email, PW)), email, id: made.data.id };
}

test("each role only reaches its own part of the backoffice, and costs stay with Inventory", async () => {
  expect((await adminApi("POST", "/users", { email: "x@e2e.test", name: "x", password: "temporary-pass-123", role: "staff" })).status).toBe(400);

  const orders = await member("orders");
  expect((await orders.api("GET", "/orders")).status).toBe(200);
  for (const p of ["/units", "/products", "/settings", "/audit", "/users", "/storefront", "/commerce"]) expect((await orders.api("GET", p)).status, p).toBe(403);

  const inv = await member("inventory");
  expect((await inv.api("GET", "/units")).status).toBe(200);
  expect((await inv.api("GET", "/orders")).status).toBe(200);
  const someOrder = (await inv.api("GET", "/orders")).data[0];
  if (someOrder) expect((await inv.api("POST", `/orders/${someOrder.id}/events`, { kind: "note", note: "x" })).status).toBe(403);
  expect((await inv.api("DELETE", "/products/1")).status).toBe(403);
  const units = (await inv.api("GET", "/units")).data;
  expect(units.some((u) => "cost" in u)).toBe(true);

  const content = await member("content");
  expect((await content.api("GET", "/storefront")).status).toBe(200);
  expect((await content.api("GET", "/orders")).status).toBe(403);
  expect((await content.api("PUT", "/products/1", { price: 1 })).status).toBe(403);
  // Content can list products (to pick homepage items) but never sees costs or serials.
  const prods = (await content.api("GET", "/products")).data;
  expect(prods.length).toBeGreaterThan(0);
  expect(prods.some((p) => "cost" in p || "serial" in p)).toBe(false);

  // A role change signs the person out, so the new permissions apply at once.
  expect((await adminApi("PATCH", `/users/${orders.id}`, { role: "content" })).status).toBe(200);
  expect((await orders.api("GET", "/orders")).status).toBe(401);
  const again = await signIn(orders.email, PW);
  expect((await again.api("GET", "/orders")).status).toBe(403);
  expect((await again.api("GET", "/storefront")).status).toBe(200);
});

test("an admin must turn on two-step sign-in; recovery codes work once each", async () => {
  const a = await member("admin");
  const blocked = await a.api("GET", "/orders");
  expect(blocked.status).toBe(403);
  expect(blocked.data.error).toMatch(/two-step/);
  expect((await a.api("GET", "/me")).data.need_2fa).toBe(true);

  const { secret } = (await a.api("POST", "/me/2fa/start")).data;
  const on = await a.api("POST", "/me/2fa/enable", { code: totp(secret) });
  expect(on.status, JSON.stringify(on.data)).toBe(200);
  expect(on.data.recovery).toHaveLength(8);
  expect((await a.api("GET", "/orders")).status).toBe(200);
  // Admins can't turn it off.
  expect((await a.api("POST", "/me/2fa/disable", { password: PW, code: totp(secret, 1) })).status).toBe(400);

  // Password alone is not enough; a recovery code signs in once, then is used up.
  expect((await signIn(a.email, PW)).error).toBeTruthy();
  const rc = on.data.recovery[0];
  expect((await signIn(a.email, PW, rc)).api).toBeTruthy();
  expect((await signIn(a.email, PW, rc)).error).toBeTruthy();
});

test("homepage text is a draft until published; preview shows it; an older version can be restored", async ({ browser, request }) => {
  const quote = `Citation-e2e-${Date.now()}`; // one word: the store keeps the last two words of a quote together
  const start = (await adminApi("GET", "/storefront")).data;
  const original = start.values.site_founder_quote;

  let r = await adminApi("PUT", "/storefront", { site_founder_quote: quote });
  expect(r.data.draft).toBe(true);
  expect(r.data.changes).toContain("site_founder_quote");
  expect(await (await request.get("/")).text()).not.toContain(quote);

  // Preview: only for a signed-in session.
  const { cookie } = JSON.parse((await import("node:fs")).readFileSync(".wrangler/e2e-admin.json", "utf8"));
  const prev = await (await fetch(`${BASE}/?apercu=1`, { headers: { cookie } })).text();
  expect(prev).toContain(quote);
  expect(prev).toContain("preview-bar");
  expect(await (await request.get("/?apercu=1")).text()).not.toContain(quote);

  r = await adminApi("POST", "/storefront/publish");
  expect(r.status).toBe(200);
  expect(r.data.draft).toBe(false);
  expect(await (await request.get("/")).text()).toContain(quote);
  const published = r.data.history[0].id;

  // Change again, publish, then restore the previous version (it comes back as a draft first).
  await adminApi("PUT", "/storefront", { site_founder_quote: original });
  await adminApi("POST", "/storefront/publish");
  expect(await (await request.get("/")).text()).not.toContain(quote);
  r = await adminApi("POST", `/storefront/restore/${published}`);
  expect(r.data.values.site_founder_quote).toBe(quote);
  expect(await (await request.get("/")).text()).not.toContain(quote);
  await adminApi("DELETE", "/storefront/draft");
  expect((await adminApi("GET", "/storefront")).data.draft).toBe(false);
});

test("notes: write in the text format, publish, hide; nothing typed can run on the store", async ({ request }) => {
  const made = await adminApi("POST", "/notes", { title: "Note e2e trépied", teaser: "Choisir un trépied", body: "## Hauteur\n\nUn **bon** trépied <script>alert(1)</script>.\n\n- léger\n- stable\n\n[Supports](/supports)", links: "Supports | /supports\nMauvais | javascript:alert(1)" });
  expect(made.status, JSON.stringify(made.data)).toBe(200);
  const slug = made.data.slug;
  expect(slug).toBe("note-e2e-trepied");
  expect((await request.get(`/guides/${slug}`)).status()).toBe(404); // draft only

  const pub = await adminApi("POST", `/notes/${slug}/publish`);
  expect(pub.status).toBe(200);
  const html = await (await request.get(`/guides/${slug}`)).text();
  expect(html).toMatch(/<h2[^>]*>Hauteur<\/h2>/);
  expect(html).toContain("<b>bon</b>");
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toContain("<script>alert");
  expect(html).not.toContain("javascript:");
  expect(await (await request.get("/guides")).text()).toContain("Note e2e trépied");

  // Built-in notes open in the editor in the same text format and can be hidden and shown.
  const g = (await adminApi("GET", "/notes/acheter-occasion")).data;
  expect(g.body).toMatch(/^.+\n\n## /);
  await adminApi("POST", "/notes/acheter-occasion/hide");
  expect((await request.get("/guides/acheter-occasion")).status()).toBe(404);
  await adminApi("POST", "/notes/acheter-occasion/show");
  expect((await request.get("/guides/acheter-occasion")).status()).toBe(200);
  await adminApi("POST", `/notes/${slug}/hide`);
  expect((await request.get(`/guides/${slug}`)).status()).toBe(404);
});

test("commerce rules: one change shows on the FAQ, delivery and warranty pages", async ({ request }) => {
  const before = (await adminApi("GET", "/commerce")).data;
  const r = await adminApi("PUT", "/commerce", { com_returns: "Texte retours e2e : tout se vérifie devant le livreur.", com_warranty_excl: "Exclusion e2e une\nExclusion e2e deux", site_wa_hours: "7j/7" });
  expect(r.status).toBe(200);
  expect(await (await request.get("/faq")).text()).toContain("Texte retours e2e");
  expect(await (await request.get("/livraison-retours")).text()).toContain("Texte retours e2e");
  const w = await (await request.get("/garantie")).text();
  expect(w).toContain("Exclusion e2e deux");
  expect(w).toContain("7j/7"); // in the support block of every help page
  expect((await adminApi("PUT", "/commerce", { com_returns: "" })).status).toBe(400);
  await adminApi("PUT", "/commerce", before);
  expect(await (await request.get("/faq")).text()).not.toContain("Texte retours e2e");
});
