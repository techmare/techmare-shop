import * as db from "./db.js";
import * as views from "./views.js";
import * as auth from "./auth.js";
import { notifyNewOrder } from "./notify.js";
import { infoPage, INFO_PAGES } from "./pages.js";

// Hash of the inlined CSS, so the CSP allows exactly that <style> block and nothing else.
let cssHash;
async function getCssHash() {
  if (!cssHash) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(views.CSS));
    cssHash = `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`;
  }
  return cssHash;
}

// Security headers added to every response.
const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin",
};

const html = (body, status = 200, headers = {}) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", ...headers } });
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const redirect = (to, headers = {}) => new Response(null, { status: 303, headers: { location: to, ...headers } });
const NO_STORE = { "cache-control": "no-store" };

const STATUS_EN = { nouvelle: "New", "confirmée": "Confirmed", "expédiée": "Shipped", "livrée": "Delivered", "annulée": "Cancelled" };

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export default {
  async fetch(request, env, ctx) {
    const res = await route(request, env, ctx);
    const out = new Response(res.body, res);
    out.headers.set(
      "Content-Security-Policy",
      `default-src 'self'; img-src 'self' data: blob:; style-src 'self' ${await getCssHash()}; script-src 'self'; connect-src 'self'; ` +
        "form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"
    );
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!out.headers.has(k)) out.headers.set(k, v);
    return out;
  },
};

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  await db.ensureSchema(env.DB);

  try {
    // ---------- Storefront ----------
    if (path === "/" && method === "GET") {
      const filters = {
        cat: url.searchParams.get("cat") || "",
        cond: url.searchParams.get("cond") || "",
        q: (url.searchParams.get("q") || "").trim().slice(0, 60),
      };
      return html(views.homePage(env, await db.listProducts(env.DB, filters), filters, url.origin));
    }

    let m;
    if ((m = path.match(/^\/p\/([a-z0-9-]+)$/)) && method === "GET") {
      const p = await db.getProduct(env.DB, { slug: m[1] });
      if (!p || !p.active) return views.messagePage(env, "Produit introuvable", "Ce produit n'existe pas ou n'est plus en ligne.", 404);
      return html(views.productPage(env, p, url.origin));
    }

    if ((m = path.match(/^\/img\/(\d+)(\/t)?$/)) && method === "GET") {
      const img = await db.getImage(env.DB, +m[1], !!m[2]);
      if (!img || !db.IMAGE_MIMES.includes(img.mime)) return new Response("Not found", { status: 404 });
      const bytes = Uint8Array.from(atob(img.data), (c) => c.charCodeAt(0));
      return new Response(bytes, {
        headers: { "content-type": img.mime, "cache-control": "public, max-age=31536000, immutable" },
      });
    }

    if (INFO_PAGES.includes(path) && method === "GET") return html(infoPage(env, url.origin, path));

    if (path === "/commande" && method === "POST") return placeOrder(request, env, ctx, url);

    if ((m = path.match(/^\/merci\/(TM-[A-Z0-9]{5})$/)) && method === "GET") {
      const order = await db.getOrder(env.DB, m[1]);
      if (!order) return views.messagePage(env, "Commande introuvable", "Vérifiez le lien ou contactez-nous sur WhatsApp.", 404);
      return html(views.thanksPage(env, order), 200, NO_STORE);
    }

    if (path === "/robots.txt")
      return new Response(`User-agent: *\nDisallow: /admin\nDisallow: /api\nDisallow: /merci\n\nSitemap: ${url.origin}/sitemap.xml\n`, {
        headers: { "content-type": "text/plain; charset=utf-8" },
      });

    if (path === "/sitemap.xml") {
      const rows = await db.sitemapRows(env.DB);
      const urls = [`<url><loc>${url.origin}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`]
        .concat(INFO_PAGES.map((p) => `<url><loc>${url.origin}${p}</loc><changefreq>monthly</changefreq></url>`))
        .concat(rows.map((r) => `<url><loc>${url.origin}/p/${r.slug}</loc><lastmod>${r.created_at.slice(0, 10)}</lastmod></url>`));
      return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`, {
        headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" },
      });
    }

    // ---------- Backoffice ----------
    if (path === "/admin" || path.startsWith("/admin/") || path.startsWith("/api/")) {
      return await backoffice(request, env, url, path, method);
    }

    return env.ASSETS.fetch(request);
  } catch (e) {
    const status = e.status || 400;
    if (status >= 500 || !e.status) console.error(e);
    if (path.startsWith("/api/")) return json({ error: e.message }, status);
    return views.messagePage(env, "Oups", "Une erreur est survenue. Réessayez ou contactez-nous sur WhatsApp.", 500);
  }
}

async function placeOrder(request, env, ctx, url) {
  if (!auth.sameOrigin(request)) return new Response("Forbidden", { status: 403 });
  const f = await request.formData();
  const get = (k, max) => String(f.get(k) || "").trim().slice(0, max);
  if (get("website", 100)) return redirect("/"); // spam bot filled the hidden field
  const p = await db.getProduct(env.DB, { id: +f.get("product_id") });
  if (!p || !p.active) return views.messagePage(env, "Produit introuvable", "Ce produit n'est plus disponible.", 404);

  const form = { name: get("name", 80), phone: get("phone", 20), city: get("city", 60), address: get("address", 200), note: get("note", 300) };
  const digits = form.phone.replace(/\D/g, "");
  const validPhone = /^0[5-7]\d{8}$/.test(digits) || /^212[5-7]\d{8}$/.test(digits);
  if (!form.name || !form.city || !validPhone) {
    return html(views.productPage(env, p, url.origin, "Vérifiez votre nom, ville et numéro de téléphone (ex : 06 12 34 56 78)."), 400);
  }
  // Max 5 orders per hour from the same connection: stops fake-order spam from emptying stock.
  if (await auth.rateLimited(env.DB, `order:${auth.clientIp(request)}`, 5, 3600)) {
    return views.messagePage(env, "Trop de commandes", "Merci de nous contacter directement sur WhatsApp.", 429);
  }
  const ref = await db.createOrder(env.DB, p, form);
  if (!ref) return views.messagePage(env, "Article déjà vendu", "Désolé, quelqu'un vient de le commander. Écrivez-nous sur WhatsApp.", 409);
  const order = await db.getOrder(env.DB, ref);
  ctx.waitUntil(notifyNewOrder(env, order, url.origin));
  return redirect(`/merci/${ref}`);
}

async function backoffice(request, env, url, path, method) {
  const ip = auth.clientIp(request);
  const DB = env.DB;

  // First run: create the owner account (needs the SETUP_KEY secret).
  if (path === "/admin/setup") {
    if ((await auth.countUsers(DB)) > 0) return redirect("/admin");
    if (method === "GET") return html(views.setupPage(env), 200, NO_STORE);
    if (method === "POST") {
      if (!auth.sameOrigin(request)) return new Response("Forbidden", { status: 403 });
      if (await auth.rateLimited(DB, `setup:${ip}`, 5, 3600)) return html(views.setupPage(env, "Too many attempts."), 429);
      const f = await request.formData();
      if (!env.SETUP_KEY || !auth.safeEqual(await auth.sha256(String(f.get("setup_key") || "")), await auth.sha256(env.SETUP_KEY)))
        return html(views.setupPage(env, "Incorrect setup key."), 403);
      try {
        const user = await auth.createUser(DB, { email: f.get("email"), name: f.get("name"), password: f.get("password"), role: "owner" });
        await auth.audit(DB, user, "setup.owner_created", "", ip);
        return redirect("/admin", { "set-cookie": await auth.startSession(DB, user, request) });
      } catch (e) {
        return html(views.setupPage(env, e.message), 400);
      }
    }
  }

  if (path === "/admin/login" && method === "POST") {
    if (!auth.sameOrigin(request)) return new Response("Forbidden", { status: 403 });
    const f = await request.formData();
    const creds = { email: f.get("email"), password: f.get("password"), code: f.get("code"), challenge: f.get("challenge") };
    const r = await auth.login(DB, creds, ip);
    if (r.challenge) return html(views.codePage(env, { challenge: r.challenge, error: r.error }), r.error ? 401 : 200, NO_STORE);
    if (r.error) return html(views.loginPage(env, { error: r.error, email: String(creds.email || "") }), 401, NO_STORE);
    return redirect("/admin", { "set-cookie": await auth.startSession(DB, r.user, request) });
  }

  const s = await auth.getSession(DB, request);

  if (path === "/admin/logout" && method === "POST") {
    const f = await request.formData();
    if (s && auth.safeEqual(String(f.get("csrf") || ""), s.session.csrf)) {
      await auth.endSession(DB, request);
      await auth.audit(DB, s.user, "logout", "", ip);
    }
    return redirect("/admin", { "set-cookie": auth.clearCookie });
  }

  if (path === "/admin" && method === "GET") {
    if (!s) {
      if ((await auth.countUsers(DB)) === 0) return redirect("/admin/setup");
      return html(views.loginPage(env), 200, NO_STORE);
    }
    return html(views.adminPage(env, s.user, s.session.csrf), 200, NO_STORE);
  }

  if (path.startsWith("/api/admin/")) {
    if (!s) throw new HttpError(401, "Not signed in");
    // CSRF: every API call must carry the session's token in a header (other sites can't read or set it).
    if (!auth.safeEqual(request.headers.get("X-CSRF-Token") || "", s.session.csrf)) throw new HttpError(403, "Invalid security token");
    if (+(request.headers.get("Content-Length") || 0) > 12_000_000) throw new HttpError(413, "Upload too large");
    return adminApi(request, env, path.slice("/api/admin".length), method, s, ip);
  }

  return new Response("Not found", { status: 404 });
}

async function adminApi(request, env, path, method, { user, session }, ip) {
  const DB = env.DB;
  const body = method === "GET" || method === "DELETE" ? {} : await request.json().catch(() => ({}));
  const ownerOnly = () => { if (user.role !== "owner") throw new HttpError(403, "Owner only"); };
  const log = (action, detail) => auth.audit(DB, user, action, detail, ip);
  const url = new URL(request.url);
  let m;

  // Accounts with a temporary password must change it before anything else.
  if (user.must_change && !["/me", "/me/password"].includes(path)) throw new HttpError(403, "Change your password first");

  // --- me / security ---
  if (path === "/me" && method === "GET") return json(user);
  if (path === "/me/password" && method === "POST") {
    const row = await DB.prepare(`SELECT * FROM users WHERE id = ?`).bind(user.id).first();
    const check = await auth.login(DB, { email: row.email, password: body.current, code: body.code }, ip, { silent: true });
    if (check.error) throw new HttpError(400, check.need2fa ? "2FA code required or incorrect" : "Current password is incorrect");
    const problem = auth.passwordProblem(body.password);
    if (problem) throw new HttpError(400, problem);
    await DB.batch([
      DB.prepare(`UPDATE users SET pass_hash = ?, must_change = 0 WHERE id = ?`).bind(await auth.hashPassword(body.password), user.id),
      DB.prepare(`DELETE FROM sessions WHERE user_id = ? AND id != ?`).bind(user.id, session.id), // log out other devices
    ]);
    await log("password.changed");
    return json({ ok: true });
  }
  if (path === "/me/2fa/start" && method === "POST") {
    const secret = auth.newTotpSecret();
    await DB.prepare(`UPDATE users SET totp_pending = ? WHERE id = ?`).bind(secret, user.id).run();
    return json({ secret, uri: auth.totpUri(secret, user.email, env.SHOP_NAME || "Techmare") });
  }
  if (path === "/me/2fa/enable" && method === "POST") {
    const row = await DB.prepare(`SELECT totp_pending FROM users WHERE id = ?`).bind(user.id).first();
    const step = row.totp_pending && (await auth.checkTotp(row.totp_pending, body.code));
    if (!step) throw new HttpError(400, "Incorrect code. Check that your phone's clock is correct.");
    await DB.prepare(`UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_enabled = 1, totp_last_step = ? WHERE id = ?`).bind(step, user.id).run();
    await log("2fa.enabled");
    return json({ ok: true });
  }
  if (path === "/me/2fa/disable" && method === "POST") {
    const row = await DB.prepare(`SELECT email FROM users WHERE id = ?`).bind(user.id).first();
    const check = await auth.login(DB, { email: row.email, password: body.password, code: body.code }, ip, { silent: true });
    if (check.error) throw new HttpError(400, "Incorrect password or code");
    await DB.prepare(`UPDATE users SET totp_enabled = 0, totp_secret = NULL WHERE id = ?`).bind(user.id).run();
    await log("2fa.disabled");
    return json({ ok: true });
  }
  if (path === "/me/sessions" && method === "GET") {
    const { results } = await DB.prepare(`SELECT id, ip, user_agent, created_at FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY id DESC`).bind(user.id, Date.now()).all();
    return json(results.map((r) => ({ ...r, current: r.id === session.id })));
  }
  if ((m = path.match(/^\/me\/sessions\/(\d+)$/)) && method === "DELETE") {
    await DB.prepare(`DELETE FROM sessions WHERE id = ? AND user_id = ?`).bind(+m[1], user.id).run();
    await log("session.revoked", m[1]);
    return json({ ok: true });
  }

  // --- dashboard ---
  if (path === "/stats" && method === "GET") return json(await db.stats(DB));

  // --- products ---
  if (path === "/products" && method === "GET") return json(await db.listProducts(DB, { all: true }));
  if (path === "/products" && method === "POST") {
    const p = await db.createProduct(DB, body);
    await log("product.created", `${p.id} ${p.name}`);
    return json(p);
  }
  if ((m = path.match(/^\/products\/(\d+)$/))) {
    const id = +m[1];
    if (method === "GET") return json(await db.getProduct(DB, { id }));
    if (method === "PUT") {
      const p = await db.updateProduct(DB, id, body);
      await log("product.updated", `${id} ${p.name} · ${p.price} DH · stock ${p.stock}`);
      return json(p);
    }
    if (method === "DELETE") {
      ownerOnly();
      await db.deleteProduct(DB, id);
      await log("product.deleted", String(id));
      return json({ ok: true });
    }
  }

  // --- orders ---
  if (path === "/orders" && method === "GET")
    return json(await db.listOrders(DB, { status: url.searchParams.get("status"), q: (url.searchParams.get("q") || "").slice(0, 40) }));
  if ((m = path.match(/^\/orders\/(\d+)$/)) && method === "PATCH") {
    await db.setOrderStatus(DB, +m[1], body.status);
    await log("order.status", `#${m[1]} → ${STATUS_EN[body.status] || body.status}`);
    return json({ ok: true });
  }

  // --- team (owner only) ---
  if (path === "/users" && method === "GET") {
    ownerOnly();
    const { results } = await DB.prepare(`SELECT id, email, name, role, totp_enabled, must_change, last_login, locked_until, created_at FROM users ORDER BY id`).all();
    return json(results);
  }
  if (path === "/users" && method === "POST") {
    ownerOnly();
    const u = await auth.createUser(DB, { email: body.email, name: body.name, password: body.password, role: body.role, mustChange: true });
    await log("user.created", `${u.email} (${u.role})`);
    return json(u);
  }
  if ((m = path.match(/^\/users\/(\d+)$/)) && method === "DELETE") {
    ownerOnly();
    if (+m[1] === user.id) throw new HttpError(400, "You can't remove your own account");
    const target = await DB.prepare(`SELECT email FROM users WHERE id = ?`).bind(+m[1]).first();
    await DB.batch([
      DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(+m[1]),
      DB.prepare(`DELETE FROM users WHERE id = ?`).bind(+m[1]),
    ]);
    await log("user.deleted", target?.email || m[1]);
    return json({ ok: true });
  }
  if ((m = path.match(/^\/users\/(\d+)\/reset$/)) && method === "POST") {
    ownerOnly();
    const problem = auth.passwordProblem(body.password);
    if (problem) throw new HttpError(400, problem);
    await DB.batch([
      DB.prepare(`UPDATE users SET pass_hash = ?, must_change = 1, failed_count = 0, locked_until = NULL, totp_enabled = 0, totp_secret = NULL WHERE id = ?`).bind(await auth.hashPassword(body.password), +m[1]),
      DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(+m[1]),
    ]);
    await log("user.reset", m[1]);
    return json({ ok: true });
  }

  // --- audit log (owner only) ---
  if (path === "/audit" && method === "GET") {
    ownerOnly();
    const { results } = await DB.prepare(`SELECT * FROM audit_log ORDER BY id DESC LIMIT 200`).all();
    return json(results);
  }

  throw new HttpError(404, "Not found");
}
