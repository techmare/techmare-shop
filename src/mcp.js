// MCP server (Streamable HTTP, stateless JSON) + the OAuth 2.1 sign-in Claude uses to connect.
//
// Connecting from Claude: add a custom connector with URL https://<your-site>/mcp.
// Claude registers itself (dynamic client registration), opens /oauth/authorize, you sign in to the
// backoffice (password + 2FA) and press "Allow". Claude then gets a short-lived access token
// (1 hour, refreshed automatically) tied to YOUR account and role. Revoke it anytime in
// Backoffice → Security → Connected apps.

import { can, roleLabel, permsOf, needs2fa, hidePrivate } from "./roles.js";
import * as db from "./db.js";
import * as auth from "./auth.js";
import { layout, esc } from "./views.js";
import { loadDemo, removeDemo } from "./demo.js";
import { rank } from "./search.js";
import { FAMILIES, TYPES, MOUNTS } from "./catalog.js";
import { CHECKLISTS, invRef } from "./inspection.js";

const ACCESS_TTL = 3600 * 1000; // 1 hour
const REFRESH_TTL = 30 * 86400 * 1000; // 30 days
const CODE_TTL = 5 * 60 * 1000;
const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const NEXT_COOKIE = "tm_next";

const STATUS_TO_DB = { new: "nouvelle", confirmed: "confirmée", shipped: "expédiée", delivered: "livrée", cancelled: "annulée", failed: "échec", returned: "retournée" };
const STATUS_FROM_DB = Object.fromEntries(Object.entries(STATUS_TO_DB).map(([k, v]) => [v, k]));

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Expose-Headers": "WWW-Authenticate",
};
// Short, readable log line: "id: 12, price: 3990, description" (long texts show only their field name).
const argSummary = (a = {}) =>
  Object.entries(a).map(([k, v]) => (v != null && typeof v === "object") || String(v).length > 30 ? k : `${k}: ${v}`).join(", ").slice(0, 200);
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS, ...headers } });
const pkce = async (verifier) => auth.b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));

// ======================================================================
// OAuth
// ======================================================================
export async function oauthRoutes(request, env, url) {
  const path = url.pathname;
  const method = request.method;
  const origin = url.origin;
  const DB = env.DB;

  if (method === "OPTIONS" && (path.startsWith("/.well-known/oauth") || path.startsWith("/oauth/")))
    return new Response(null, { status: 204, headers: CORS });

  if (path === "/.well-known/oauth-protected-resource" || path === "/.well-known/oauth-protected-resource/mcp")
    return json({ resource: `${origin}/mcp`, authorization_servers: [origin], scopes_supported: ["store"], bearer_methods_supported: ["header"] });

  if (path === "/.well-known/oauth-authorization-server" || path === "/.well-known/openid-configuration")
    return json({
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      registration_endpoint: `${origin}/oauth/register`,
      revocation_endpoint: `${origin}/oauth/revoke`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["store"],
    });

  // Dynamic client registration (RFC 7591). Public clients only; PKCE is mandatory.
  if (path === "/oauth/register" && method === "POST") {
    if (await auth.rateLimited(DB, `oauth-reg:${auth.clientIp(request)}`, 20, 3600)) return json({ error: "slow_down" }, 429);
    const body = await request.json().catch(() => ({}));
    const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.slice(0, 5).map(String) : [];
    if (!uris.length || !uris.every(validRedirect)) return json({ error: "invalid_redirect_uri" }, 400);
    const clientId = auth.randomToken(16);
    const name = String(body.client_name || "MCP client").slice(0, 60);
    await DB.prepare(`INSERT INTO oauth_clients (client_id, name, redirect_uris) VALUES (?, ?, ?)`).bind(clientId, name, JSON.stringify(uris)).run();
    return json({
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      redirect_uris: uris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }, 201);
  }

  if (path === "/oauth/authorize" && (method === "GET" || method === "POST")) {
    const params = method === "GET" ? url.searchParams : new URLSearchParams(await request.text());
    const q = Object.fromEntries(["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state", "scope", "resource"].map((k) => [k, params.get(k) || ""]));
    const client = await DB.prepare(`SELECT * FROM oauth_clients WHERE client_id = ?`).bind(q.client_id).first();
    // Never redirect to an unregistered URI: show an error page instead.
    if (!client || !JSON.parse(client.redirect_uris).includes(q.redirect_uri))
      return htmlPage(env, "Invalid request", `<p class="error">Unknown app or redirect address.</p>`, 400);
    const back = (p) => {
      const u = new URL(q.redirect_uri);
      for (const [k, v] of Object.entries(p)) u.searchParams.set(k, v);
      if (q.state) u.searchParams.set("state", q.state);
      u.searchParams.set("iss", origin);
      return Response.redirect(u.toString(), 302);
    };
    if (q.response_type !== "code") return back({ error: "unsupported_response_type" });
    if (!q.code_challenge || q.code_challenge_method !== "S256") return back({ error: "invalid_request", error_description: "PKCE S256 required" });

    const s = await auth.getSession(DB, request);
    if (!s) {
      // Send to the backoffice login, then come back here.
      const nextUrl = `/oauth/authorize?${new URLSearchParams(q)}`;
      return new Response(null, {
        status: 303,
        headers: { location: "/admin", "set-cookie": `${NEXT_COOKIE}=${encodeURIComponent(nextUrl)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600` },
      });
    }
    if (s.user.must_change) return htmlPage(env, "Change your password", `<p>Change your temporary password in the backoffice first, then try again.</p><a class="btn" href="/admin">Open backoffice</a>`);
    if (needs2fa(s.user, env) && !s.user.totp_enabled) return htmlPage(env, "Turn on two-step sign-in", `<p>Turn on two-step sign-in in Backoffice → My security first, then try again.</p><a class="btn" href="/admin">Open backoffice</a>`);

    if (method === "GET") {
      const res = htmlPage(env, "Allow access", `
<form class="order login" method="post" action="/oauth/authorize">
  <h2>Allow ${esc(client.name)} to manage your store?</h2>
  ${(() => {
    const host = new URL(q.redirect_uri).hostname;
    const trusted = /(^|\.)(claude\.ai|claude\.com|anthropic\.com)$/.test(host) || ["localhost", "127.0.0.1", "[::1]"].includes(host);
    return `<p class="fine left">Access will be sent to <b>${esc(host)}</b>.</p>${trusted ? "" : `<p class="error">⚠ This is not a Claude address. Only allow it if you started this connection yourself and recognise ${esc(host)}. If someone sent you this link, click Cancel.</p>`}`;
  })()}
  <p class="fine left">Signed in as <b>${esc(s.user.email)}</b> (${esc(roleLabel(s.user.role))}). Claude gets the same permissions as your role:</p>
  <ul class="points">${TOOLS.filter((t) => can(s.user, t.perm)).map((t) => `<li>${esc(t.title || t.name)}</li>`).join("")}</ul>
  <p class="fine left">It can't see your password or change security settings. You can disconnect it anytime in Backoffice → Security.</p>
  ${Object.entries(q).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join("")}
  <input type="hidden" name="csrf" value="${esc(s.session.csrf)}">
  <button type="submit" name="decision" value="allow">Allow</button>
  <button type="submit" name="decision" value="deny" class="btn ghost">Cancel</button>
</form>`);
      res.headers.set("X-Form-Action-Extra", new URL(q.redirect_uri).origin);
      return res;
    }
    // POST = the user's decision
    if (!auth.sameOrigin(request) || !auth.safeEqual(params.get("csrf") || "", s.session.csrf)) return new Response("Forbidden", { status: 403 });
    if (params.get("decision") !== "allow") return back({ error: "access_denied" });
    const code = auth.randomToken();
    await DB.prepare(`INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, expires_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(await auth.sha256(code), client.client_id, s.user.id, q.redirect_uri, q.code_challenge, Date.now() + CODE_TTL)
      .run();
    await auth.audit(DB, s.user, "app.connected", client.name, auth.clientIp(request));
    return back({ code });
  }

  if (path === "/oauth/token" && method === "POST") {
    const p = new URLSearchParams(await request.text());
    const grant = p.get("grant_type");
    if (grant === "authorization_code") {
      const hash = await auth.sha256(p.get("code") || "");
      const row = await DB.prepare(`SELECT * FROM oauth_codes WHERE code_hash = ?`).bind(hash).first();
      await DB.prepare(`DELETE FROM oauth_codes WHERE code_hash = ? OR expires_at < ?`).bind(hash, Date.now()).run(); // single use
      if (!row || row.expires_at < Date.now() || row.client_id !== p.get("client_id") || row.redirect_uri !== p.get("redirect_uri"))
        return json({ error: "invalid_grant" }, 400);
      if (!auth.safeEqual(await pkce(p.get("code_verifier") || ""), row.code_challenge)) return json({ error: "invalid_grant", error_description: "PKCE check failed" }, 400);
      return json(await issueTokens(DB, row.client_id, row.user_id));
    }
    if (grant === "refresh_token") {
      const hash = await auth.sha256(p.get("refresh_token") || "");
      const row = await DB.prepare(`SELECT * FROM oauth_tokens WHERE refresh_hash = ?`).bind(hash).first();
      if (!row || row.refresh_expires_at < Date.now() || row.client_id !== p.get("client_id")) return json({ error: "invalid_grant" }, 400);
      await DB.prepare(`DELETE FROM oauth_tokens WHERE id = ?`).bind(row.id).run(); // rotate: old refresh token dies
      return json(await issueTokens(DB, row.client_id, row.user_id));
    }
    return json({ error: "unsupported_grant_type" }, 400);
  }

  if (path === "/oauth/revoke" && method === "POST") {
    const p = new URLSearchParams(await request.text());
    const hash = await auth.sha256(p.get("token") || "");
    await DB.prepare(`DELETE FROM oauth_tokens WHERE token_hash = ? OR refresh_hash = ?`).bind(hash, hash).run();
    return new Response(null, { status: 200, headers: CORS });
  }

  return null;
}

function validRedirect(u) {
  try {
    const x = new URL(u);
    if (x.hash) return false;
    return x.protocol === "https:" || (x.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(x.hostname));
  } catch {
    return false;
  }
}

async function issueTokens(DB, clientId, userId) {
  const access = auth.randomToken();
  const refresh = auth.randomToken();
  await DB.prepare(
    `INSERT INTO oauth_tokens (token_hash, refresh_hash, client_id, user_id, expires_at, refresh_expires_at) VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(await auth.sha256(access), await auth.sha256(refresh), clientId, userId, Date.now() + ACCESS_TTL, Date.now() + REFRESH_TTL).run();
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL / 1000, refresh_token: refresh, scope: "store" };
}

function htmlPage(env, title, body, status = 200) {
  return new Response(layout(env, { title, body, lang: "en", noindex: true }), {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

// After a backoffice login, continue an OAuth authorization that was waiting.
export function pendingOauthRedirect(request) {
  const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)tm_next=([^;]+)/);
  if (!m) return null;
  const next = decodeURIComponent(m[1]);
  return next.startsWith("/oauth/authorize?") ? next : null;
}
export const clearNextCookie = `${NEXT_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

// ======================================================================
// MCP
// ======================================================================
async function bearerUser(request, DB) {
  const m = (request.headers.get("Authorization") || "").match(/^Bearer\s+([A-Za-z0-9_-]{20,})$/);
  if (!m) return null;
  const row = await DB.prepare(
    `SELECT t.id AS tid, t.expires_at, u.id, u.email, u.name, u.role, u.must_change, u.totp_enabled FROM oauth_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?`
  ).bind(await auth.sha256(m[1])).first();
  if (!row || row.expires_at < Date.now() || row.must_change) return null;
  return row;
}

export async function handleMcp(request, env, ctx) {
  const DB = env.DB;
  const origin = new URL(request.url).origin;
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  const user = await bearerUser(request, DB);
  if (!user)
    return json({ error: "unauthorized" }, 401, {
      "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
    });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
  if (await auth.rateLimited(DB, `mcp:${user.id}`, 120, 60)) return json({ error: "rate_limited" }, 429);
  ctx.waitUntil(DB.prepare(`UPDATE oauth_tokens SET last_used = datetime('now') WHERE id = ?`).bind(user.tid).run());

  let msg;
  try {
    msg = await request.json();
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }
  const ip = auth.clientIp(request);
  const batch = Array.isArray(msg);
  const out = [];
  for (const m of batch ? msg : [msg]) {
    const r = await rpc(m, { env, user, origin, ip });
    if (r) out.push(r);
  }
  if (!out.length) return new Response(null, { status: 202, headers: CORS });
  return json(batch ? out : out[0]);
}

async function rpc(m, c) {
  const { id, method, params = {} } = m || {};
  const isNotification = id === undefined || id === null;
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
  try {
    if (method === "initialize") {
      const v = PROTOCOL_VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOL_VERSIONS[0];
      return ok({
        protocolVersion: v,
        capabilities: { tools: {} },
        serverInfo: { name: "techmare-shop", title: `${c.env.SHOP_NAME || "TECHMARE"} store`, version: "1.0.0" },
        instructions:
          "Manage the TECHMARE online store (Morocco, cash on delivery, prices in DH). Customer-facing text such as product names and descriptions must be written in French. Order statuses: new → confirmed → shipped (out for delivery) → delivered; a failed delivery can be retried or returned; cancel before shipping. Photos can only be added in the web backoffice.",
      });
    }
    if (isNotification) return null; // notifications/initialized etc.
    if (method === "ping") return ok({});
    if (method === "tools/list") return ok({ tools: TOOLS.filter((t) => can(c.user, t.perm)).map(({ run, perm, ...t }) => t) });
    if (method === "tools/call") {
      const tool = TOOLS.find((t) => t.name === params.name);
      if (!tool) return fail(-32602, `Unknown tool: ${params.name}`);
      if (!can(c.user, tool.perm)) return ok(toolError("Your role in the store can't do this."));
      if (needs2fa(c.user, c.env) && !c.user.totp_enabled) return ok(toolError("Turn on two-step sign-in in Backoffice → My security first."));
      try {
        const data = hidePrivate(c.user, await tool.run(params.arguments || {}, c));
        if (!tool.annotations?.readOnlyHint) await auth.audit(c.env.DB, c.user, `mcp.${tool.name}`, argSummary(params.arguments), c.ip);
        return ok({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data });
      } catch (e) {
        return ok(toolError(e.message));
      }
    }
    return fail(-32601, `Method not found: ${method}`);
  } catch (e) {
    console.error(e);
    return isNotification ? null : fail(-32603, "Internal error");
  }
}

const toolError = (message) => ({ content: [{ type: "text", text: message }], isError: true });

// ---------- shaping data for Claude ----------
const productOut = (p, origin) => ({
  id: p.id,
  name: p.name,
  brand: p.brand,
  category: p.category,
  condition: p.condition === "neuf" ? "new" : "used",
  price_dh: p.price,
  old_price_dh: p.old_price,
  shutter_count: p.shutter_count,
  stock: p.stock,
  online: !!p.active,
  description: p.description,
  grade: p.grade || null,
  new_price_dh: p.new_price ?? null,
  notes: p.notes || "",
  specs: p.specs || "",
  type: p.type || null,
  mount: p.mount || null,
  sensor: p.sensor || null,
  compat: p.compat || "",
  photos: p.images ? p.images.length : p.cover ? 1 : 0,
  own_photos: p.own_photos ?? null,
  inventory_ref: p.condition === "occasion" ? invRef(p) : null,
  inspection: (() => { try { return JSON.parse(p.inspection || "null"); } catch { return null; } })(),
  url: `${origin}/p/${p.slug}`,
  demo: !!p.demo,
  created_at: p.created_at,
});
const orderOut = (o, origin) => ({
  ref: o.ref,
  status: STATUS_FROM_DB[o.status] || o.status,
  total_dh: o.total ?? o.price,
  delivery_fee_dh: o.delivery_fee ?? null,
  items: (o.items || []).map((i) => ({ product_id: i.product_id, name: i.name, qty: i.qty, price_dh: i.price })),
  customer: { name: o.customer_name, phone: o.phone, city: o.city, address: o.address || null },
  note: o.note || null,
  created_at: o.created_at,
  review_link: o.review_token ? `${origin}/avis/${o.review_token}` : null,
});
async function orderByRef(DB, ref) {
  const o = await db.getOrder(DB, String(ref || "").trim().toUpperCase());
  if (!o) throw new Error(`Order ${ref} not found`);
  o.items = await db.orderItems(DB, o);
  return o;
}
const toDbProduct = (a, base = {}) => ({
  ...base,
  ...a,
  condition: a.condition ? (a.condition === "new" ? "neuf" : a.condition === "used" ? "occasion" : a.condition) : base.condition,
  price: a.price_dh ?? a.price ?? base.price,
  old_price: a.old_price_dh !== undefined ? a.old_price_dh : base.old_price,
  new_price: a.new_price_dh !== undefined ? a.new_price_dh : base.new_price,
  active: a.online !== undefined ? a.online : base.active,
  images: undefined, // photos are only managed in the backoffice
});

const PRODUCT_FIELDS = {
  name: { type: "string", description: "Product name, in French" },
  brand: { type: "string" },
  category: { type: "string", enum: Object.keys(FAMILIES), description: "boitier = cameras (incl. action cams), objectif = lens, audio = microphones, eclairage = lighting, support = tripods and gimbals, accessoire = batteries, cards, bags, filters" },
  type: { type: ["string", "null"], enum: [...Object.keys(TYPES), null], description: "Subcategory, must belong to the category: " + Object.entries(TYPES).map(([k, t]) => `${k} (${t.cat})`).join(", ") + ". Leave empty to work it out from the name." },
  mount: { type: ["string", "null"], enum: [...Object.keys(MOUNTS), null], description: "Lens mount of a camera or lens. Leave empty to work it out." },
  sensor: { type: ["string", "null"], enum: ["ff", "apsc", null], description: "ff = full frame, apsc = APS-C (cameras and lenses)" },
  compat: { type: "string", description: "Batteries and similar: models it fits, e.g. 'A7 III, A7 IV, FX3'" },
  inspection: {
    type: ["object", "null"],
    description: "Used items only: what was checked on this unit. {date:'YYYY-MM-DD', checks:{<key>:[result, note]}} with result ok | defect | na; a defect needs a short French note. Keys by category: " +
      Object.entries(CHECKLISTS).map(([c, l]) => `${c}: ${l.map(([k]) => k).join(", ")}`).join("; ") + ". Replaces the whole record; omit to keep it.",
  },
  condition: { type: "string", enum: ["new", "used"] },
  price_dh: { type: "integer", minimum: 0 },
  old_price_dh: { type: ["integer", "null"], minimum: 0, description: "Optional struck-out price" },
  shutter_count: { type: ["integer", "null"], minimum: 0, description: "Used cameras only" },
  stock: { type: "integer", minimum: 0 },
  online: { type: "boolean", description: "Visible on the store" },
  description: { type: "string", description: "Shown to customers, in French" },
  grade: { type: ["string", "null"], enum: ["comme-neuf", "excellent", "bon", "use", null], description: "Used items only: cosmetic grade (like new, excellent, good, well used)" },
  new_price_dh: { type: ["integer", "null"], minimum: 0, description: "Used items: price of the same item new, to show how much the customer saves" },
  notes: { type: "string", description: "Used items: honest notes on this unit in French (small scratch, missing cap…)" },
  specs: { type: "string", description: "Spec sheet in French, one 'Label : valeur' per line" },
};

const TOOLS = [
  {
    name: "get_dashboard",
    perm: "orders",
    title: "Store dashboard",
    description: "Key numbers: orders waiting by status, revenue collected this month (delivered orders), products in stock, stock value, latest orders.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
    run: async (_, { env, origin }) => {
      const s = await db.stats(env.DB);
      return {
        orders_by_status: Object.fromEntries(Object.entries(s.byStatus).map(([k, v]) => [STATUS_FROM_DB[k] || k, v])),
        delivered_this_month: { count: s.month.n, revenue_dh: s.month.revenue },
        stock: { products_online: s.stock.products, in_stock: s.stock.in_stock, stock_value_dh: s.stock.stock_value },
        latest_orders: s.recent.map((o) => orderOut(o, origin)),
      };
    },
  },
  {
    name: "list_orders",
    perm: "orders",
    title: "List orders",
    description: "List orders, newest first. Filter by status and/or search by ref, customer name, phone or city.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: Object.keys(STATUS_TO_DB) },
        search: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
      },
    },
    annotations: { readOnlyHint: true },
    run: async (a, { env, origin }) => {
      const list = await db.listOrders(env.DB, { status: STATUS_TO_DB[a.status], q: String(a.search || "").slice(0, 40) });
      return { orders: list.slice(0, a.limit || 20).map((o) => orderOut(o, origin)) };
    },
  },
  {
    name: "get_order",
    perm: "orders",
    title: "Get an order",
    description: "Full details of one order by its reference (e.g. TM-AB12C).",
    inputSchema: { type: "object", properties: { ref: { type: "string" } }, required: ["ref"] },
    annotations: { readOnlyHint: true },
    run: async (a, { env, origin }) => orderOut(await orderByRef(env.DB, a.ref), origin),
  },
  {
    name: "update_order_status",
    perm: "orders.edit",
    title: "Update order status",
    description:
      "Move an order: new → confirmed → shipped (out for delivery) → delivered, or failed (delivery failed) → shipped again or returned. Cancel before shipping. Cancelling or returned puts the items back in stock. Marking delivered creates a review link to send to the customer. Moves that skip steps are refused.",
    inputSchema: {
      type: "object",
      properties: { ref: { type: "string" }, status: { type: "string", enum: Object.keys(STATUS_TO_DB) } },
      required: ["ref", "status"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (a, { env, origin, user }) => {
      const o = await orderByRef(env.DB, a.ref);
      await db.setOrderStatus(env.DB, o.id, STATUS_TO_DB[a.status], { who: user?.email ? `${user.email} (Claude)` : "Claude" });
      if (STATUS_TO_DB[a.status] === "échec") { const { notifyFailed } = await import("./notify.js"); await notifyFailed(env, o, "Marked by Claude", origin); }
      return orderOut(await orderByRef(env.DB, a.ref), origin);
    },
  },
  {
    name: "list_products",
    perm: "products",
    title: "List products",
    description: "List products (newest first, in-stock first). Optional search, category filter, and hidden products.",
    inputSchema: {
      type: "object",
      properties: {
        search: { type: "string" },
        category: PRODUCT_FIELDS.category,
        include_hidden: { type: "boolean", default: true },
      },
    },
    annotations: { readOnlyHint: true },
    run: async (a, { env, origin }) => {
      const list = await db.listProducts(env.DB, { cat: a.category, all: a.include_hidden !== false });
      const found = a.search ? rank(list, String(a.search).slice(0, 60)).results : list;
      return { products: found.map((p) => productOut(p, origin)) };
    },
  },
  {
    name: "get_product",
    perm: "products",
    title: "Get a product",
    description: "Full details of one product by id.",
    inputSchema: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] },
    annotations: { readOnlyHint: true },
    run: async (a, { env, origin }) => {
      const p = await db.getProduct(env.DB, { id: +a.id });
      if (!p) throw new Error(`Product ${a.id} not found`);
      return productOut(p, origin);
    },
  },
  {
    name: "create_product",
    perm: "products",
    title: "Create a product",
    description: "Add a product. Name and description must be in French. It goes online immediately unless online=false. Photos must be added afterwards in the web backoffice.",
    inputSchema: { type: "object", properties: PRODUCT_FIELDS, required: ["name", "category", "condition", "price_dh"] },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { env, origin }) => productOut(await db.createProduct(env.DB, toDbProduct(a, { stock: 1, active: true })), origin),
  },
  {
    name: "update_product",
    perm: "products",
    title: "Update a product",
    description: "Change any product fields (price, stock, description, online, …). Only the fields you pass are changed.",
    inputSchema: { type: "object", properties: { id: { type: "integer" }, ...PRODUCT_FIELDS }, required: ["id"] },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async ({ id, ...a }, { env, origin, user }) => {
      const cur = await db.getProduct(env.DB, { id: +id });
      if (!cur) throw new Error(`Product ${id} not found`);
      return productOut(await db.updateProduct(env.DB, +id, toDbProduct(a, cur), user?.email ? `${user.email} (Claude)` : "Claude"), origin);
    },
  },
  {
    name: "delete_product",
    perm: "delete",
    title: "Archive a product",
    description: "Archive a product: off the store and out of the product list, restorable in the backoffice. Owner only. Prefer update_product with online=false to just hide it.",
    inputSchema: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] },
    annotations: { readOnlyHint: false, destructiveHint: true },
    run: async (a, { env }) => {
      const p = await db.getProduct(env.DB, { id: +a.id });
      if (!p) throw new Error(`Product ${a.id} not found`);
      await db.archiveProduct(env.DB, p.id, true);
      return { archived: p.id, name: p.name };
    },
  },
  {
    name: "load_demo_products",
    perm: "commerce",
    title: "Load demo products",
    description: "Fill the store with 18 example products (cameras, lenses, video gear, accessories) with illustrations, flagged as demo. Owner only. Loads a few per call: call again until `remaining` is 0.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (_, { env, origin }) => loadDemo(env, origin, 3),
  },
  {
    name: "remove_demo_products",
    perm: "commerce",
    title: "Remove demo products",
    description: "Delete every demo product and its pictures. Real products are never touched. Owner only.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    run: async (_, { env }) => removeDemo(env),
  },
  {
    name: "list_buyin_requests",
    perm: "buyins",
    title: "List buy-in requests",
    description: "Requests from people who want to sell their gear to the store (from the 'Vendez votre matériel' page). Status: new, contacted, bought, declined.",
    inputSchema: { type: "object", properties: { status: { type: "string", enum: ["new", "contacted", "bought", "declined"] } } },
    annotations: { readOnlyHint: true },
    run: async (a, { env }) => ({ requests: await db.listSellRequests(env.DB, a.status || "") }),
  },
  {
    name: "update_buyin_request",
    perm: "buyins",
    title: "Update a buy-in request",
    description: "Change the status of a buy-in request by its id.",
    inputSchema: { type: "object", properties: { id: { type: "integer" }, status: { type: "string", enum: ["new", "contacted", "bought", "declined"] } }, required: ["id", "status"] },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (a, { env }) => {
      await db.setSellStatus(env.DB, +a.id, a.status);
      return { id: +a.id, status: a.status };
    },
  },
  {
    name: "set_delivery_fees",
    perm: "commerce",
    title: "Set delivery fees",
    description: "Owner only. Set delivery fees shown in the cart: default fee for all cities, optional free-delivery threshold, and per-city prices. Pass null/omit to leave a value unchanged; pass an empty cities list to clear per-city prices.",
    inputSchema: {
      type: "object",
      properties: {
        default_fee_dh: { type: ["integer", "null"], minimum: 0 },
        free_over_dh: { type: ["integer", "null"], minimum: 0 },
        cities: { type: "array", items: { type: "object", properties: { city: { type: "string" }, fee_dh: { type: "integer", minimum: 0 } }, required: ["city", "fee_dh"] } },
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (a, { env }) => {
      const v = {};
      if (a.default_fee_dh !== undefined) v.delivery_default = a.default_fee_dh === null ? "" : String(a.default_fee_dh);
      if (a.free_over_dh !== undefined) v.delivery_free_over = a.free_over_dh === null ? "" : String(a.free_over_dh);
      if (Array.isArray(a.cities)) v.delivery_cities = a.cities.map((c) => `${String(c.city).replace(/[=:\n]/g, " ").trim()} = ${Math.max(0, Math.round(+c.fee_dh))}`).join("\n");
      await db.saveSettings(env.DB, v);
      return db.deliveryRules(await db.getSettings(env.DB));
    },
  },
  {
    name: "list_reviews",
    perm: "reviews",
    title: "List reviews",
    description: "Customer reviews (only verified buyers can leave one). Filter by status: pending (waiting for moderation), approved (public), hidden.",
    inputSchema: { type: "object", properties: { status: { type: "string", enum: ["pending", "approved", "hidden"] } } },
    annotations: { readOnlyHint: true },
    run: async (a, { env }) => ({ reviews: await db.listReviews(env.DB, a.status || "") }),
  },
  {
    name: "moderate_review",
    perm: "reviews",
    title: "Moderate a review",
    description: "Approve (publish) or hide a review. Only hide reviews that are abusive, off-topic or contain personal data — not just because they are negative.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "integer" }, status: { type: "string", enum: ["approved", "hidden", "pending"] } },
      required: ["id", "status"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (a, { env }) => {
      await db.setReviewStatus(env.DB, +a.id, a.status);
      return { id: +a.id, status: a.status };
    },
  },
];
