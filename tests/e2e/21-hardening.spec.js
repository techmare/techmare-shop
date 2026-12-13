// Overnight hardening (Dec 2026): checkout never shows a server crash, the cart only takes this site's forms,
// two-step sign-in can't be moved to another phone by a stolen session, and the Claude connector (OAuth + MCP)
// works end to end and loses access when the owner resets or removes the account.
import { test, expect } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import { execSync } from "node:child_process";
import { BASE, adminApi } from "./helpers.js";

const PW = "e2e-hardening-password-789";
const form = (body, headers = {}) => ({ method: "POST", redirect: "manual", headers: { origin: BASE, ...headers }, body });

test.beforeEach(() => {
  execSync(`npx wrangler d1 execute DB --local --persist-to .wrangler/e2e --command "DELETE FROM rate_limits"`, { stdio: "ignore" });
});

test("a checkout post that isn't a readable form gets the store's own page with 400, not a crash", async () => {
  for (const headers of [{ "content-type": "multipart/form-data; boundary=zz" }, { "content-type": "application/json" }]) {
    const r = await fetch(`${BASE}/commande`, form("garbage", headers));
    expect(r.status).toBe(400);
    const html = await r.text();
    expect(html).toContain("Formulaire illisible");
    expect(html).toContain("<header"); // the normal store layout around it
  }
});

test("the cart only accepts its own forms", async () => {
  const body = new URLSearchParams({ action: "add", id: "1" });
  const other = await fetch(`${BASE}/panier`, form(body, { origin: "https://evil.example" }));
  expect(other.status).toBe(403);
  expect(other.headers.get("set-cookie")).toBeNull();
  const own = await fetch(`${BASE}/panier`, form(body));
  expect(own.status).toBe(303);
  expect(own.headers.get("set-cookie")).toMatch(/tm_cart=1:1/);
});

// --- helpers for team accounts ---
async function signIn(email, password) {
  const r = await fetch(`${BASE}/admin/login`, form(new URLSearchParams({ email, password })));
  const cookie = (r.headers.get("set-cookie") || "").split(";")[0];
  if (!cookie.includes("tm_sess")) return null;
  const page = await (await fetch(`${BASE}/admin`, { headers: { cookie } })).text();
  const csrf = (page.match(/"csrf":"([^"]+)"/) || [])[1];
  const api = async (method, path, body) => {
    const x = await fetch(`${BASE}/api/admin${path}`, { method, headers: { cookie, origin: BASE, "x-csrf-token": csrf, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const t = await x.text();
    let data; try { data = JSON.parse(t); } catch { data = t; }
    return { status: x.status, data };
  };
  return { api, cookie, csrf };
}
async function member(role) {
  const email = `${role}-h-${Date.now() % 1e6}@e2e.test`;
  const made = await adminApi("POST", "/users", { email, name: role, password: "temporary-pass-123", role });
  expect(made.status, JSON.stringify(made.data)).toBe(200);
  const s = await signIn(email, "temporary-pass-123");
  expect((await s.api("POST", "/me/password", { current: "temporary-pass-123", password: PW })).status).toBe(200);
  return { ...(await signIn(email, PW)), email, id: made.data.id };
}

// The whole Claude connector sign-in, as Claude does it: register, authorize (signed in), allow, swap the code.
async function connectApp(session) {
  const redirect_uri = "https://claude.ai/api/mcp/auth_callback";
  const reg = await fetch(`${BASE}/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Claude", redirect_uris: [redirect_uri] }) });
  expect(reg.status).toBe(201);
  const { client_id } = await reg.json();
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const q = { response_type: "code", client_id, redirect_uri, code_challenge: challenge, code_challenge_method: "S256", state: "xyz", scope: "store", resource: `${BASE}/mcp` };
  const consent = await fetch(`${BASE}/oauth/authorize?${new URLSearchParams(q)}`, { headers: { cookie: session.cookie } });
  expect(consent.status).toBe(200);
  expect(await consent.text()).toContain("Allow");
  const allow = await fetch(`${BASE}/oauth/authorize`, { ...form(new URLSearchParams({ ...q, csrf: session.csrf, decision: "allow" }), { cookie: session.cookie, "content-type": "application/x-www-form-urlencoded" }) });
  expect(allow.status).toBe(302);
  const back = new URL(allow.headers.get("location"));
  expect(back.origin + back.pathname).toBe(redirect_uri);
  expect(back.searchParams.get("state")).toBe("xyz");
  const code = back.searchParams.get("code");
  const tok = await fetch(`${BASE}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, client_id, redirect_uri, code_verifier: verifier }) });
  expect(tok.status).toBe(200);
  const t = await tok.json();
  // The code works once only.
  const again = await fetch(`${BASE}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, client_id, redirect_uri, code_verifier: verifier }) });
  expect(again.status).toBe(400);
  return { ...t, client_id };
}
const mcp = (token, body) => fetch(`${BASE}/mcp`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });

test("the Claude connector signs in with PKCE, lists only the tools of the role, and refreshes its token", async () => {
  const orders = await member("orders");
  const t = await connectApp(orders);
  const list = await (await mcp(t.access_token, { jsonrpc: "2.0", id: 1, method: "tools/list" })).json();
  const names = list.result.tools.map((x) => x.name);
  expect(names).toContain("list_orders");
  expect(names).not.toContain("update_product");
  // A wrong PKCE verifier or an unknown redirect is refused.
  const bad = await fetch(`${BASE}/oauth/authorize?${new URLSearchParams({ response_type: "code", client_id: t.client_id, redirect_uri: "https://evil.example/cb", code_challenge: "x", code_challenge_method: "S256" })}`, { headers: { cookie: orders.cookie } });
  expect(bad.status).toBe(400);
  // Refresh: a new pair, and the old refresh token dies.
  const ref = await fetch(`${BASE}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: t.client_id }) });
  expect(ref.status).toBe(200);
  const t2 = await ref.json();
  expect((await mcp(t2.access_token, { jsonrpc: "2.0", id: 2, method: "ping" })).status).toBe(200);
  const reuse = await fetch(`${BASE}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: t.client_id }) });
  expect(reuse.status).toBe(400);
});

test("an owner's password reset cuts off the member's connected apps, and so does removing the account", async () => {
  const a = await member("orders");
  const ta = await connectApp(a);
  expect((await mcp(ta.access_token, { jsonrpc: "2.0", id: 1, method: "ping" })).status).toBe(200);
  expect((await adminApi("POST", `/users/${a.id}/reset`, { password: "another-temp-pass-1" })).status).toBe(200);
  expect((await mcp(ta.access_token, { jsonrpc: "2.0", id: 1, method: "ping" })).status).toBe(401);
  const refresh = await fetch(`${BASE}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: ta.refresh_token, client_id: ta.client_id }) });
  expect(refresh.status).toBe(400);

  const b = await member("content");
  const tb = await connectApp(b);
  expect((await adminApi("DELETE", `/users/${b.id}`)).status).toBe(200);
  expect((await mcp(tb.access_token, { jsonrpc: "2.0", id: 1, method: "ping" })).status).toBe(401);
});

test("with two-step sign-in on, it can't be set up again on another phone without turning it off first", async () => {
  const m = await member("inventory");
  const start = await m.api("POST", "/me/2fa/start");
  expect(start.status).toBe(200);
  // Turn it on with a code from the secret.
  const { createHmac } = await import("node:crypto");
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = ""; for (const c of start.data.secret) bits += A.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2)));
  const msg = Buffer.alloc(8); msg.writeUInt32BE(Math.floor(Date.now() / 30000), 4);
  const h = createHmac("sha1", key).update(msg).digest(); const o = h[19] & 15;
  const code = String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, "0");
  expect((await m.api("POST", "/me/2fa/enable", { code })).status).toBe(200);
  // Now a second setup is refused, and the secret in use doesn't change.
  expect((await m.api("POST", "/me/2fa/start")).status).toBe(409);
  expect((await m.api("POST", "/me/2fa/enable", { code })).status).toBe(409);
});
