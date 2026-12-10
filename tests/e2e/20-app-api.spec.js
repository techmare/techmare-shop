// The TECHMARE Ops Android app: token sign-in on /api/app, then the same /api/admin routes with a bearer token.
import { test, expect } from "@playwright/test";
import { BASE, OWNER, adminApi } from "./helpers.js";

const APP = { "x-techmare-app": "1", "content-type": "application/json" };
const post = (path, body, headers = {}) => fetch(`${BASE}${path}`, { method: "POST", headers: { ...APP, ...headers }, body: JSON.stringify(body) });

test.describe("Android app API", () => {
  test("sign-in needs the app header", async () => {
    const r = await fetch(`${BASE}/api/app/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: OWNER.email, password: OWNER.password }) });
    expect(r.status).toBe(403);
  });

  test("wrong password is refused without a token", async () => {
    const r = await post("/api/app/login", { email: OWNER.email, password: "not-the-password" });
    expect(r.status).toBe(401);
    const d = await r.json();
    expect(d.token).toBeUndefined();
    expect(d.error).toMatch(/Incorrect/);
  });

  test("token works on the admin API without a CSRF token, and sign-out ends it", async () => {
    const r = await post("/api/app/login", { email: OWNER.email, password: OWNER.password }, { "x-app-device": "Pixel test" });
    expect(r.status).toBe(200);
    const { token, user } = await r.json();
    expect(token.length).toBeGreaterThan(30);
    expect(user.role).toBe("owner");
    const auth = { authorization: `Bearer ${token}` };

    const me = await fetch(`${BASE}/api/admin/me`, { headers: auth }).then((x) => x.json());
    expect(me.perms).toContain("orders");
    const today = await fetch(`${BASE}/api/admin/today`, { headers: auth });
    expect(today.status).toBe(200);
    // A write without the CSRF header works with the bearer token…
    const orders = await fetch(`${BASE}/api/admin/orders?status=open`, { headers: auth });
    expect(orders.status).toBe(200);
    // …and the session shows up in My security, named after the app.
    const sessions = await fetch(`${BASE}/api/admin/me/sessions`, { headers: auth }).then((x) => x.json());
    expect(sessions.find((s) => s.current).user_agent).toMatch(/TECHMARE Ops Android/);

    const out = await post("/api/app/logout", {}, auth);
    expect(out.status).toBe(200);
    expect((await fetch(`${BASE}/api/admin/me`, { headers: auth })).status).toBe(401);
  });

  test("the /admin pages never accept a bearer token (cookies only)", async () => {
    const { token } = await post("/api/app/login", { email: OWNER.email, password: OWNER.password }).then((x) => x.json());
    const page = await fetch(`${BASE}/admin`, { headers: { authorization: `Bearer ${token}` } }).then((x) => x.text());
    expect(page).not.toContain('"csrf"');
  });

  test("the app can preview the storefront draft with its token", async () => {
    const { token } = await post("/api/app/login", { email: OWNER.email, password: OWNER.password }).then((x) => x.json());
    const withToken = await fetch(`${BASE}/?apercu=1`, { headers: { authorization: `Bearer ${token}` } }).then((x) => x.text());
    expect(withToken).toContain("preview-bar");
    const without = await fetch(`${BASE}/?apercu=1`).then((x) => x.text());
    expect(without).not.toContain("preview-bar");
  });

  test("roles still apply to the app", async () => {
    const email = `content-${Date.now()}@e2e.test`, password = "content-role-pass-123";
    await adminApi("POST", "/users", { name: "Contenu", email, role: "content", password });
    const { token } = await post("/api/app/login", { email, password }).then((x) => x.json());
    const auth = { authorization: `Bearer ${token}` };
    // Temporary password: everything but /me and /me/password is refused until it changes.
    expect((await fetch(`${BASE}/api/admin/notes`, { headers: auth })).status).toBe(403);
    const ch = await fetch(`${BASE}/api/admin/me/password`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ current: password, password: "content-role-pass-456" }) });
    expect(ch.status).toBe(200);
    expect((await fetch(`${BASE}/api/admin/notes`, { headers: auth })).status).toBe(200);
    expect((await fetch(`${BASE}/api/admin/orders`, { headers: auth })).status).toBe(403);
  });
});
