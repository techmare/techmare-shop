import * as db from "./db.js";
import * as views from "./views.js";
import * as auth from "./auth.js";
import { notifyNewOrder, notifySoldOut, notifyFailed, ALERT_KINDS, fmt } from "./notify.js";
import * as media from "./media.js";
import { importPlan, importApply } from "./importer.js";
import { BULK_ACTIONS, bulkPlan, bulkApply, bulkUndo, bulkHistory, exportCsv, report, auditSearch, LOG_KINDS } from "./ops4.js";
import { infoPage, INFO_PAGES } from "./pages.js";
import { can, permsOf, roleLabel, needs2fa, hidePrivate, ROLES, PERMS } from "./roles.js";
import * as cart from "./cart.js";
import { isPhone, localPhone } from "./phone.js";
import { loadDemo, removeDemo } from "./demo.js";
import { faqPage, trackPage, sellPage, searchPage } from "./pages2.js";
import { helpHome } from "./help.js";
import { rank } from "./search.js";
import { flatFee } from "./policy.js";
import { enrich, FAMILIES, TYPES, MOUNTS, SENSORS, familyBySlug, typeBySlug, familyUrl, typeUrl, brandSlug, shownCover } from "./catalog.js";
import { findCandidates, fetchForImport } from "./commons.js";
import { guidesIndex, guidePage } from "./guides.js";
import { readSite, cleanSite, siteForm, commerceForm, SECTIONS, SITE_KEYS, COMMERCE_KEYS, warrantyUsed } from "./site.js";
import { notesAdmin, noteForm, noteOrder, cleanNote, slugify } from "./content.js";
import { handleMcp, oauthRoutes, pendingOauthRedirect, clearNextCookie } from "./mcp.js";
import { designShowcase } from "./showcase.js";

// In-memory copies below are dropped as soon as any instance writes (shared stamp, see db.bump). The stamp is read
// at most every STAMP_EVERY ms per instance; the long TTLs are only a safety net.
const STAMP_EVERY = 3000, SAFETY_TTL = 10 * 60000;
// The stamp, the storefront settings and the Google switch all live in the settings table, so one read refreshes
// all three. A fresh instance used to make four reads one after the other (schema, stamp, settings, Google switch)
// before it could start on the page; now it makes one.
async function syncCaches(env) {
  if (Date.now() - db.stamp.checked < STAMP_EVERY) return;
  try {
    let st = await db.getSettings(env.DB).catch(() => null);
    if (!db.schemaReadyFrom(st)) { await db.ensureSchema(env.DB); st = await db.getSettings(env.DB); }
    const v = st.cache_v || "0";
    if (v !== db.stamp.v) { db.stamp.v = v; NAV.at = 0; }
    const now = Date.now();
    siteCache = { at: now, st };
    indexCache = { at: now, on: st.indexing === "on" };
    db.stamp.checked = now;
  } catch {}
}

// While the store is a concept, search engines are told not to index it (Settings → "Show in Google").
let indexCache = { at: 0, on: false };
async function indexingOn(env) {
  if (Date.now() - indexCache.at > SAFETY_TTL) {
    try {
      await db.ensureSchema(env.DB);
      const r = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'indexing'`).first();
      indexCache = { at: Date.now(), on: r?.value === "on" };
    } catch { indexCache = { at: Date.now(), on: false }; }
  }
  return indexCache.on;
}

// Storefront settings (Backoffice → Storefront), kept in memory and handed to every page as env.SITE.
let siteCache = { at: 0, st: null };
// With preview (staff who can edit content, ?apercu=1), the homepage draft replaces the published text.
async function withSite(env, { preview = false } = {}) {
  if (!siteCache.st || Date.now() - siteCache.at > SAFETY_TTL) {
    try { await db.ensureSchema(env.DB); siteCache = { at: Date.now(), st: await db.getSettings(env.DB) }; }
    catch { siteCache = { at: Date.now(), st: siteCache.st || {} }; }
  }
  let st = siteCache.st;
  if (preview) { try { st = { ...st, ...JSON.parse(st.site_draft || "{}") }; } catch {} }
  const SITE = readSite(st, env, { preview });
  // SETTINGS: the published settings (never the draft), for pages that show delivery rules. Checkout still reads
  // the database itself.
  return { ...env, SITE, SETTINGS: siteCache.st, DELIVERY_DELAY: SITE.delay };
}

// Settings for a page that only shows them: the in-memory copy (kept current by syncCaches), else the database.
const pageSettings = (env) => (env.SETTINGS ? Promise.resolve(env.SETTINGS) : db.getSettings(env.DB));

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
const MAX_UNITS_PER_ORDER = 5;

const STATUS_EN = { nouvelle: "New", "confirmée": "Confirmed", "expédiée": "Out for delivery", "livrée": "Delivered", "annulée": "Cancelled", "échec": "Delivery failed", "retournée": "Returned" };

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const worker = {
  async fetch(request, env, ctx) {
    // HEAD (uptime monitors, link checkers, crawlers) is answered like GET, without the body. Before this,
    // every page answered HEAD with 404 because the router only matches GET.
    if (request.method === "HEAD") {
      const res = await worker.fetch(new Request(request, { method: "GET" }), env, ctx);
      return new Response(null, res);
    }
    await syncCaches(env);
    const u0 = new URL(request.url);
    let preview = false;
    if (u0.searchParams.get("apercu") === "1" && request.method === "GET" && !u0.pathname.startsWith("/admin") && !u0.pathname.startsWith("/api/")) {
      const s0 = await auth.getSession(env.DB, request, { bearer: true }).catch(() => null);
      preview = !!(s0 && !s0.user.must_change && can(s0.user, "content"));
    }
    env = await withSite(env, { preview });
    let res = await route(request, env, ctx);
    // Fill in the cart badge in the header (pages are rendered without knowing the cookie).
    if ((res.headers.get("content-type") || "").startsWith("text/html")) {
      const n = cart.cartCount(cart.readCart(request));
      let text = await res.text();
      text = text.replace("<!--CARTN-->", String(n)).replace("<!--CARTCOUNT-->", n ? `<span class="cart-count">${n}</span>` : "").replace("<!--CARTCOUNT2-->", n ? `<span class="cart-count" aria-label="${n} article${n > 1 ? "s" : ""}">${n}</span>` : "");
      // Menu (desktop dropdowns + phone drawer), built from what's in stock right now.
      if (text.includes("<!--NAV-->") || text.includes("<!--DRAWER-->")) {
        let nav = { desktop: "", drawer: "" };
        try { nav = views.navHtml(await navSnapshot(env), { path: new URL(request.url).pathname, wa: env.WHATSAPP, site: env.SITE }); } catch (e) { console.error(e); }
        text = text.replace("<!--NAV-->", nav.desktop).replace("<!--DRAWER-->", nav.drawer);
      }
      if (preview) text = text.replace(/<body([^>]*)>/, `<body$1><div class="preview-bar" role="status">Aperçu du brouillon — pas encore publié. <a href="/admin#home">Retour au backoffice</a></div>`);
      res = new Response(text, res);
    }
    const out = new Response(res.body, res);
    // The OAuth consent form redirects to the app's callback (e.g. claude.ai), so that origin must be allowed for this page only.
    const extraFormAction = out.headers.get("X-Form-Action-Extra") || "";
    out.headers.delete("X-Form-Action-Extra");
    if (!(await indexingOn(env))) out.headers.set("X-Robots-Tag", "noindex, nofollow");
    out.headers.set(
      "Content-Security-Policy",
      `default-src 'self'; img-src 'self' data: blob: https://upload.wikimedia.org https://thumb.wikimedia.org; style-src 'self'; script-src 'self' https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com; ` +
        `form-action 'self'${extraFormAction ? " " + extraFormAction : ""}; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`
    );
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!out.headers.has(k)) out.headers.set(k, v);
    // Workers Caching (wrangler.jsonc → "cache") keeps cacheable responses at Cloudflare's edge.
    // Only product and review photos may be shared: every other response (pages carry the cart count,
    // "in your cart" marks, recently viewed items) is marked private so the edge never stores it.
    const path = new URL(request.url).pathname;
    const sharable = out.status === 200 && (/^\/r?img\/\d+(\/[tm])?$/.test(path) || path === views.CSS_URL || path === views.STORE_CSS_URL);
    if (!sharable && !/\b(private|no-store)\b/.test(out.headers.get("cache-control") || ""))
      out.headers.set("cache-control", "private, no-cache");
    return out;
  },
};
export default worker;

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  // The stylesheet. The current fingerprint is cached for a year; any other one (a page opened before a deploy)
  // still gets today's CSS, but not cached, so it never sticks.
  if (/^\/s\/[0-9a-z]+\.css$/.test(path)) {
    // Two stylesheets: the store's (store.css) and the backoffice's (style.css). An unknown fingerprint gets the store's.
    const admin = path === views.CSS_URL;
    const current = admin || path === views.STORE_CSS_URL;
    return new Response(admin ? views.CSS : views.STORE_CSS, { headers: { "content-type": "text/css; charset=utf-8", "cache-control": current ? "public, max-age=31536000, immutable" : "no-cache" } });
  }
  await db.ensureSchema(env.DB);

  try {
    // ---------- Storefront ----------
    if (path === "/" && method === "GET") {
      const sp = url.searchParams;
      // Old addresses (/?cat=…, /?cond=occasion) move to the real category pages.
      if (sp.get("cat") || (sp.get("cond") === "occasion" && !sp.get("q"))) {
        const cat = sp.get("cat") === "video" ? "boitier" : sp.get("cat");
        const to = new URLSearchParams(sp);
        to.delete("cat");
        let dest = FAMILIES[cat] ? familyUrl(cat) : "/";
        if (!FAMILIES[cat] && sp.get("cond") === "occasion") { dest = "/occasion"; to.delete("cond"); }
        const qs = to.toString();
        return new Response(null, { status: 301, headers: { location: dest + (qs ? `?${qs}` : "") } });
      }
      const f = readFilters(sp);
      const plain = !f.q && !f.cond && !f.brand && !f.price && !f.grade && !f.mount && !f.type && !f.sensor && f.sort === "recent";
      const [all, reviews, summary, sold, featured, covers, photos, snap, settings] = await Promise.all([
        activeProducts(env),
        db.approvedReviews(env.DB, { limit: 6 }),
        db.reviewSummary(env.DB),
        plain ? db.soldProducts(env.DB, 4) : [],
        plain ? db.featuredProduct(env.DB) : null,
        db.categoryCovers(env.DB),
        plain ? db.photoReviews(env.DB, 8) : [],
        navSnapshot(env),
        plain ? pageSettings(env) : {},
      ]);
      let base = plain ? all.filter((p) => p.stock > 0) : all, partial = false, searchNote = "";
      if (f.q) {
        const r = rank(all, f.q);
        partial = r.partial;
        base = r.results;
        if (r.note) searchNote = `<p class="notice">${views.esc(r.note)}</p>`;
      }
      const products = f.q && f.sort === "recent" ? applyFilters(base, f) : sortList(applyFilters(base, f), f.sort);
      const seenM = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)tm_seen=([0-9,]*)/);
      const seen = plain && seenM ? await db.productsByIds(env.DB, seenM[1].split(",").map(Number).reverse().slice(0, 8)) : [];
      let home = null;
      if (plain) {
        const site = env.SITE, list = snap.list; // in stock, newest first
        const byId = (id) => list.find((p) => p.id === id) || all.find((p) => p.id === id && p.stock > 0);
        // Best sellers only from real orders (90 days); otherwise the owner's own picks, named as such; otherwise hidden.
        const bySales = list.filter((p) => p.sold90 > 0).sort((a, b) => b.sold90 - a.sold90);
        const picks = site.featured.map(byId).filter(Boolean);
        const best = bySales.length >= 3 ? { title: "Meilleures ventes", sub: "Les articles les plus commandés ces 90 derniers jours.", list: bySales.slice(0, 12) }
          : picks.length ? { title: "Notre sélection", sub: "Les articles que nous recommandons en ce moment.", list: picks } : null;
        const heroPick = site.heroProduct ? byId(site.heroProduct) : null;
        const brandCounts = Object.entries(snap.brands);
        const rankOf = (b) => { const i = site.brands.findIndex((x) => x.toLowerCase() === b.toLowerCase()); return i < 0 ? 999 : i; };
        home = {
          // Automatic hero photo: only a product you added yourself (never a demo item with a drawn placeholder).
          // A product picked in Backoffice → Storefront is always used.
          hero: { product: heroPick?.cover ? heroPick : (featured && featured.cover && !featured.demo ? featured : list.find((p) => p.cover && !p.demo)) || null, occ: snap.occ },
          fams: Object.keys(FAMILIES).filter((k) => snap.fam[k]?.n),
          covers, cards: snap.fam.accessoire?.types?.carte || 0, cardsCover: list.find((p) => p.type === "carte" && p.cover)?.cover || null,
          best,
          used: list.filter((p) => p.condition === "occasion").slice(0, 12), occCount: snap.occ,
          fresh: list.slice(0, 12), total: list.length,
          // For the counter (intents with live counts), the rayons and the camera systems.
          list, mounts: snap.mounts, famSnap: snap.fam, deals: snap.deals, occ: snap.occ,
          promoImg: site.promo.on && site.promo.product ? byId(site.promo.product)?.cover || null : null,
          brands: brandCounts.sort((a, b) => rankOf(a[0]) - rankOf(b[0]) || b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12),
          guideList: env.SITE.notes.map((g) => ({ slug: g.slug, title: g.title, description: g.description })),
          picks,
        };
      }
      return html(views.homePage(env, products, f, url.origin, {
        reviews, summary, sold, partial, photos, seen, searchNote,
        total: products.length,
        rules: plain ? db.deliveryRules(settings) : null,
        home,
        facets: facetsOf(base), live: liveData(base),
      }));
    }

    if (method === "GET") {
      const page = await catalogueRoute(request, env, url, path);
      if (page) return page;
    }

    // The old "Mon appareil" picker is gone: keep the address working (old links, bookmarks) and forget the saved choice.
    if (path === "/mon-appareil" && method === "GET") {
      const back = url.searchParams.get("back") || "/";
      const safe = /^\/(?!\/)[\w\-./?=&%+]*$/.test(back) ? back : "/";
      return redirect(safe, { "set-cookie": "tm_sys=; Path=/; Max-Age=0; SameSite=Lax; Secure", "cache-control": "no-store" });
    }

    let m;
    if ((m = path.match(/^\/p\/([a-z0-9-]+)$/)) && method === "GET") {
      const p = await db.getProduct(env.DB, { slug: m[1] });
      if (!p || !p.active) return views.messagePage(env, "Produit introuvable", "Ce produit n'existe pas ou n'est plus en ligne.", 404);
      enrich(p);
      const [reviews, summary, similar, kitRaw, settings, snap] = await Promise.all([
        db.approvedReviews(env.DB, { productId: p.id, limit: 10 }),
        db.reviewSummary(env.DB, p.id),
        db.similarProducts(env.DB, p),
        p.stock > 0 ? db.kitSuggestions(env.DB, p) : [],
        pageSettings(env),
        navSnapshot(env),
      ]);
      // Thin categories (a mic, a light…): suggest what people buy with it from other families.
      let kit = kitRaw, kitTitle = p.category === "boitier" ? "Compatible et utile avec cet appareil" : "";
      if (!kit.length && p.stock > 0) {
        const order = ["boitier", "support", "accessoire", "audio", "eclairage", "objectif"].filter((c) => c !== p.category);
        const pool = snap.list.filter((x) => x.id !== p.id && x.category !== p.category && x.category !== "objectif");
        const seenCats = new Set();
        kit = order.flatMap((c) => pool.filter((x) => x.category === c).sort((a, b) => a.price - b.price).slice(0, 1)).filter((x) => !seenCats.has(x.category) && seenCats.add(x.category)).slice(0, 4);
        kitTitle = "Souvent achetés avec";
      }
      const kitIds = new Set(kit.map((k) => k.id));
      const rules = db.deliveryRules(settings);
      const cityM = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)tm_city=([^;]{1,120})/);
      let city = "";
      try { city = cityM ? decodeURIComponent(cityM[1]).slice(0, 60) : ""; } catch {}
      const fees = [rules.default, ...rules.cities.map((c) => c.fee)].filter((x) => x != null);
      const flat = flatFee(rules);
      const delivery = rules.freeOver !== null && p.price >= rules.freeOver ? { fee: 0, city }
        : flat !== null ? { fee: flat, flat: true, freeOver: rules.freeOver }
        : city && (rules.default !== null || rules.cities.length) ? { fee: db.deliveryFee(rules, city, p.price), city, freeOver: rules.freeOver }
        : { fee: null, inCart: fees.length > 0 }; // the fee is only shown once the customer gives a city
      const related = p.mount ? snap.list.filter((x) => x.id !== p.id && x.mount === p.mount && x.category === (p.category === "objectif" ? "boitier" : p.category === "boitier" ? "objectif" : "-")) : [];
      const hasFF = p.mount ? snap.list.some((x) => x.category === "boitier" && x.mount === p.mount && x.sensor === "ff") : false;
      return html(views.productPage(env, p, url.origin, {
        reviews, summary, kit, kitTitle, delivery, related, hasFF,
        similar: similar.filter((x) => !kitIds.has(x.id)),
        added: url.searchParams.has("ajoute"),
        kitAdded: url.searchParams.has("kit"),
        inCart: new Set(cart.readCart(request).keys()),
        alerted: url.searchParams.has("alerte"),
      }));
    }

    if ((m = path.match(/^\/rimg\/(\d+)$/)) && method === "GET") {
      const r = await db.reviewPhoto(env.DB, +m[1]);
      if (!r || !db.IMAGE_MIMES.includes(r.photo_mime)) return new Response("Not found", { status: 404 });
      return new Response(Uint8Array.from(atob(r.photo), (c) => c.charCodeAt(0)), { headers: { "content-type": r.photo_mime, "cache-control": "public, max-age=86400" } });
    }

    if ((m = path.match(/^\/img\/(\d+)(\/t|\/m)?$/)) && method === "GET") {
      const size = m[2] === "/t" ? "thumb" : m[2] === "/m" ? "mid" : "full";
      return (await media.serveImage(env, ctx, +m[1], size)) || new Response("Not found", { status: 404 });
    }

    if (INFO_PAGES.includes(path) && method === "GET") return html(infoPage(env, url.origin, path, db.deliveryRules(await pageSettings(env))));
    if (path === "/aide" && method === "GET") return html(helpHome(env, url.origin));
    if (path === "/contact" || path === "/support") return Response.redirect(`${url.origin}/aide`, 301);
    if (path === "/faq" && method === "GET") return html(faqPage(env, url.origin, db.deliveryRules(await pageSettings(env))));
    if (path === "/recherche" && method === "GET") return html(searchPage(env));
    if (path === "/guides" && method === "GET") return html(guidesIndex(env, url.origin));
    if ((m = path.match(/^\/guides\/([a-z0-9-]+)$/)) && method === "GET") {
      const page = guidePage(env, url.origin, m[1]);
      if (page) return html(page);
    }

    // Instant suggestions while typing (public, read-only, cached briefly).
    if (path === "/api/search" && method === "GET") {
      const q = (url.searchParams.get("q") || "").slice(0, 60);
      const { results } = rank(await db.listProducts(env.DB, {}), q);
      return new Response(
        JSON.stringify({
          q,
          results: (q.trim() ? results : []).slice(0, 6).map((p) => ({ name: p.name, brand: p.brand, price: p.price, slug: p.slug, cover: shownCover(p), sold: p.stock <= 0, used: p.condition === "occasion", ref: p.condition === "occasion" ? `TM-U${String(p.id).padStart(4, "0")}` : "", cat: FAMILIES[p.category]?.label || "" })),
        }),
        { headers: { "content-type": "application/json", "cache-control": "public, max-age=60" } }
      );
    }

    // "Prévenez-moi" when a sold item (or a similar one) is back.
    if (path === "/alerte" && method === "POST") {
      if (!auth.sameOrigin(request)) return new Response("Forbidden", { status: 403 });
      const f = await request.formData();
      if (String(f.get("website") || "")) return redirect("/");
      const p = await db.getProduct(env.DB, { id: +f.get("product_id") });
      if (!p || !p.active) return redirect("/");
      const phone = String(f.get("phone") || "").trim().slice(0, 20);
      const name = String(f.get("name") || "").trim().slice(0, 60);
      const digits = phone.replace(/\D/g, "");
      if (!isPhone(digits))
        return html(views.productPage(env, p, url.origin, { alertError: "Numéro invalide (ex : 06 12 34 56 78)." }), 400, NO_STORE);
      if (await auth.rateLimited(env.DB, `alert:${auth.clientIp(request)}`, 10, 3600))
        return html(views.productPage(env, p, url.origin, { alertError: "Trop de demandes, réessayez plus tard." }), 429, NO_STORE);
      if (await db.addStockAlert(env.DB, p.id, name, localPhone(phone))) {
        const { sendTelegram } = await import("./notify.js");
        ctx.waitUntil(sendTelegram(env, `🔔 Restock request: ${p.brand} ${p.name}\n👤 ${name || "—"} · ${phone}\nBackoffice: ${url.origin}/admin#products`, "restock"));
      }
      return redirect(`/p/${p.slug}?alerte=1#alerte`);
    }

    if (path === "/suivi") {
      // ?ref= only fills the field (from the confirmation page); nothing is looked up without the phone.
      if (method === "GET") return html(trackPage(env, { ref: (url.searchParams.get("ref") || "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 12) }), 200, NO_STORE);
      if (method === "POST") {
        if (!auth.sameOrigin(request)) return new Response("Forbidden", { status: 403 });
        const f = await request.formData();
        // Accept "ab12c", "TM AB12C", "tm-ab12c": keep the 5 characters, add the TM- prefix.
        const raw = String(f.get("ref") || "").trim().toUpperCase().slice(0, 12);
        const rm = raw.match(/^(?:TM)?[\s-]*([A-Z0-9]{5})$/);
        const ref = rm ? `TM-${rm[1]}` : raw;
        const phone = String(f.get("phone") || "").slice(0, 20);
        // Limit guesses: an order is only shown with its reference AND the right phone number.
        if (await auth.rateLimited(env.DB, `track:${auth.clientIp(request)}`, 15, 3600))
          return html(trackPage(env, { ref, phone, error: "Trop de recherches. Réessayez dans une heure ou écrivez-nous sur WhatsApp." }), 429, NO_STORE);
        const order = await db.trackOrder(env.DB, ref, phone);
        if (!order) return html(trackPage(env, { ref, phone, notFound: true, error: "Aucune commande trouvée avec ce numéro et ce téléphone." }), 404, NO_STORE);
        return html(trackPage(env, { order, ref, phone }), 200, NO_STORE);
      }
    }

    if (path === "/vendre") {
      if (method === "GET") return html(sellPage(env, {}, url.origin));
      if (method === "POST") {
        if (!auth.sameOrigin(request)) return new Response("Forbidden", { status: 403 });
        const f = await request.formData();
        const get = (k, max) => String(f.get(k) || "").trim().slice(0, max);
        if (get("website", 100)) return redirect("/");
        const form = {
          name: get("name", 80), phone: get("phone", 20), city: get("city", 60), category: get("category", 20), model: get("model", 100),
          shutter_count: get("shutter_count", 9), condition: get("condition", 40), accessories: get("accessories", 200), asking_price: get("asking_price", 9), note: get("note", 400),
        };
        const digits = form.phone.replace(/\D/g, "");
        if (!form.name || !form.city || !form.model || !isPhone(digits))
          return html(sellPage(env, { form, error: "Vérifiez le modèle, votre nom, votre ville et votre téléphone (ex : 06 12 34 56 78)." }, url.origin), 400, NO_STORE);
        if (await auth.rateLimited(env.DB, `sell:${auth.clientIp(request)}`, 5, 3600))
          return html(sellPage(env, { form, error: "Trop de demandes. Écrivez-nous directement sur WhatsApp." }, url.origin), 429, NO_STORE);
        form.phone = localPhone(digits);
        const ref = await db.createSellRequest(env.DB, form);
        const { sendTelegram } = await import("./notify.js");
        ctx.waitUntil(sendTelegram(env, `📷 New buy-in request ${ref}\n${form.model} (${form.condition})${form.asking_price ? ` — asks ${form.asking_price} DH` : ""}\n👤 ${form.name} · ${form.phone} · ${form.city}\nBackoffice: ${url.origin}/admin#buyins`, "buyin"));
        return html(sellPage(env, { done: ref }), 200, NO_STORE);
      }
    }

    if (path === "/panier" && method === "GET") {
      const lines = cart.readCart(request);
      const [c, st] = await Promise.all([cart.loadCart(env.DB, lines), pageSettings(env)]);
      const fixed = new Map(c.items.map((i) => [i.product.id, i.qty]));
      const headers = { "cache-control": "no-store", ...(c.notes.length ? { "set-cookie": cart.cartCookie(fixed) } : {}) };
      const rules = db.deliveryRules(st);
      const cityM = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)tm_city=([^;]{1,120})/);
      let savedCity = "";
      try { savedCity = cityM ? decodeURIComponent(cityM[1]).slice(0, 60) : ""; } catch {}
      // Empty cart: show what's in stock (verified used first) instead of a dead end. Uses the cached menu snapshot.
      const suggest = c.items.length ? [] : await navSnapshot(env).then((snap) => {
        const list = snap.list || [];
        return [...list.filter((p) => p.condition === "occasion"), ...list.filter((p) => p.condition !== "occasion")].slice(0, 8);
      }).catch(() => []);
      return html(views.cartPage(env, c, { rules, fee: db.deliveryFee(rules, savedCity, c.total), savedCity, suggest }), 200, headers);
    }
    if (path === "/panier" && method === "POST") {
      if (!auth.sameOrigin(request)) return new Response("Forbidden", { status: 403 });
      const f = await request.formData();
      const lines = cart.applyAction(cart.readCart(request), f.get("action"), f.get("id"), f.get("qty"));
      const cookie = { "set-cookie": cart.cartCookie(lines) };
      if (f.get("go") === "stay") {
        const back = String(f.get("back") || "");
        if (/^[a-z0-9-]{1,80}$/.test(back)) return redirect(`/p/${back}?kit=1#kit`, cookie);
        // Quick add from an intent page (setup vidéo): back to the same page, at the same item.
        const ret = String(f.get("ret") || "");
        if (/^\/pour\/[a-z-]{1,40}$/.test(ret)) return redirect(`${ret}?ajoute=1#c${+f.get("id") || 0}`, cookie);
        const p = await db.getProduct(env.DB, { id: +f.get("id") });
        if (p) return redirect(`/p/${p.slug}?ajoute=1`, cookie);
      }
      return redirect(f.get("go") === "checkout" ? "/panier#commande" : "/panier", cookie);
    }

    // Awaited so a failure inside checkout lands in the catch below (the store's own error page), not Cloudflare's.
    if (path === "/commande" && method === "POST") return await placeOrder(request, env, ctx, url);

    if (path === "/avis" && method === "GET") {
      const [reviews, summary] = await Promise.all([db.approvedReviews(env.DB, { limit: 100 }), db.reviewSummary(env.DB)]);
      return html(views.reviewsPage(env, reviews, summary, url.origin));
    }
    if ((m = path.match(/^\/avis\/([A-Za-z0-9_-]{20,40})$/))) {
      const order = await db.orderByReviewToken(env.DB, m[1]);
      if (!order) return views.messagePage(env, "Lien invalide", "Ce lien d'avis n'existe pas ou n'est pas encore actif.", 404);
      const items = await db.orderItems(env.DB, order);
      if (await db.reviewForOrder(env.DB, order.id)) return html(views.reviewFormPage(env, order, items, { done: true }), 200, NO_STORE);
      if (method === "GET") return html(views.reviewFormPage(env, order, items), 200, NO_STORE);
      if (method === "POST") {
        if (!auth.sameOrigin(request)) return new Response("Forbidden", { status: 403 });
        if (await auth.rateLimited(env.DB, `review:${auth.clientIp(request)}`, 10, 3600)) return views.messagePage(env, "Trop de tentatives", "Réessayez plus tard.", 429);
        const f = await request.formData();
        try {
          const photo = await reviewPhotoFrom(f.get("photo"));
          await db.createReview(env.DB, order, { rating: f.get("rating"), text: f.get("text"), name: f.get("name"), ...photo });
        } catch (e) {
          // Sent twice (double tap): the first copy saved it.
          if (/UNIQUE/i.test(String(e.message)) && (await db.reviewForOrder(env.DB, order.id))) return html(views.reviewFormPage(env, order, items, { done: true }), 200, NO_STORE);
          return html(views.reviewFormPage(env, order, items, { error: e.message }), 400, NO_STORE);
        }
        ctx.waitUntil(notifyReview(env, order, +f.get("rating"), url.origin));
        return html(views.reviewFormPage(env, order, items, { done: true }), 200, NO_STORE);
      }
    }

    if ((m = path.match(/^\/merci\/(TM-[A-Z0-9]{5})$/)) && method === "GET") {
      // Only the browser that placed the order sees its details (name, phone, items).
      // Anyone else, including someone guessing order numbers, gets the tracking form instead.
      const mine = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)tm_order=(TM-[A-Z0-9]{5})/);
      if (!mine || mine[1] !== m[1]) return redirect("/suivi");
      const order = await db.getOrder(env.DB, m[1]);
      if (!order) return views.messagePage(env, "Commande introuvable", "Vérifiez le lien ou contactez-nous sur WhatsApp.", 404);
      return html(views.thanksPage(env, order, await db.orderItems(env.DB, order)), 200, NO_STORE);
    }

    if (path === "/favoris" && method === "GET") {
      const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)tm_fav=([0-9,]*)/);
      const ids = m ? m[1].split(",").map(Number).reverse() : [];
      return html(views.favoritesPage(env, await db.productsByIds(env.DB, ids)), 200, NO_STORE);
    }

    // Before launch: hidden from search engines, but assistants fetching a page for a person (Claude, ChatGPT) may read it.
    if (path === "/robots.txt" && !(await indexingOn(env)))
      return new Response("User-agent: Claude-User\nAllow: /\n\nUser-agent: ChatGPT-User\nAllow: /\n\nUser-agent: *\nDisallow: /\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
    if (path === "/robots.txt")
      return new Response(`User-agent: *\nDisallow: /admin\nDisallow: /api\nDisallow: /merci\nDisallow: /panier\nDisallow: /suivi\nDisallow: /recherche\nDisallow: /favoris\nDisallow: /mon-appareil\nDisallow: /api\nDisallow: /mcp\n\nSitemap: ${url.origin}/sitemap.xml\n`, {
        headers: { "content-type": "text/plain; charset=utf-8" },
      });

    if (path === "/sitemap.xml") {
      const rows = await db.sitemapRows(env.DB);
      const urls = [`<url><loc>${url.origin}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`]
        .concat([`<url><loc>${url.origin}/avis</loc><changefreq>weekly</changefreq></url>`, `<url><loc>${url.origin}/faq</loc><changefreq>monthly</changefreq></url>`, `<url><loc>${url.origin}/vendre</loc><changefreq>monthly</changefreq></url>`])
        .concat(INFO_PAGES.map((p) => `<url><loc>${url.origin}${p}</loc><changefreq>monthly</changefreq></url>`))
        .concat(["/boutique", "/neuf", "/guides", ...env.SITE.notes.map((g) => `/guides/${g.slug}`)].map((u) => `<url><loc>${url.origin}${u}</loc><changefreq>weekly</changefreq></url>`))
        .concat(await catalogueUrls(env).then((l) => l.map((u) => `<url><loc>${url.origin}${u}</loc><changefreq>daily</changefreq></url>`)))
        .concat(rows.map((r) => `<url><loc>${url.origin}/p/${r.slug}</loc><lastmod>${r.created_at.slice(0, 10)}</lastmod></url>`));
      return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`, {
        headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" },
      });
    }

    // ---------- MCP server + its OAuth sign-in ----------
    if (path === "/mcp") return await handleMcp(request, env, ctx);
    const oauth = await oauthRoutes(request, env, url);
    if (oauth) return oauth;

    // ---------- Backoffice ----------
    if (path === "/admin" || path.startsWith("/admin/") || path.startsWith("/api/")) {
      return await backoffice(request, env, url, path, method);
    }

    const asset = await env.ASSETS.fetch(request);
    if (asset.status === 404 && method === "GET" && (request.headers.get("Accept") || "").includes("text/html"))
      return views.messagePage(env, "Page introuvable", "Cette page n'existe pas ou a été déplacée. Retrouvez tout notre matériel sur l'accueil.", 404);
    return asset;
  } catch (e) {
    // A form that isn't a form (bots, broken uploads) is the sender's mistake: 400, not a server error.
    const badBody = !e.status && e instanceof TypeError && /FormData|boundary|Content-Type|JSON|body/i.test(String(e.message));
    const status = e.status || 400;
    if (status >= 500 || (!e.status && !badBody)) console.error(e);
    if (path.startsWith("/api/")) return json({ error: e.message }, status);
    if (badBody) return views.messagePage(env, "Formulaire illisible", "Le formulaire n'a pas pu être lu. Rechargez la page et réessayez.", 400);
    return views.messagePage(env, "Oups", "Une erreur est survenue. Réessayez ou contactez-nous sur WhatsApp.", 500);
  }
}


// ---------- Catalogue helpers (small catalogue: filtered and counted in memory) ----------
let NAV = { at: 0, snap: null };
const savingOf = (p) => Math.max(p.old_price > p.price ? p.old_price - p.price : 0, p.condition === "occasion" && p.new_price > p.price ? p.new_price - p.price : 0);
const isDeal = (p) => p.stock > 0 && ((p.old_price > p.price) || (p.condition === "occasion" && p.new_price > p.price && (p.new_price - p.price) >= p.new_price * 0.2));
async function activeProducts(env) {
  return (await db.listProducts(env.DB, {})).map(enrich);
}
async function navSnapshot(env) {
  if (NAV.snap && Date.now() - NAV.at < SAFETY_TTL) return NAV.snap;
  const list = (await activeProducts(env)).filter((p) => p.stock > 0);
  const snap = { fam: {}, occ: 0, occFam: {}, deals: 0, mounts: {}, brands: {}, list };
  for (const p of list) {
    const f = (snap.fam[p.category] ||= { n: 0, occ: 0, neuf: 0, types: {}, mounts: {}, best: null });
    f.n++;
    if (p.condition === "occasion") { f.occ++; snap.occ++; snap.occFam[p.category] = (snap.occFam[p.category] || 0) + 1; } else f.neuf++;
    if (p.type) f.types[p.type] = (f.types[p.type] || 0) + 1;
    if (p.mount && ["objectif", "boitier"].includes(p.category)) f.mounts[p.mount] = (f.mounts[p.mount] || 0) + 1;
    if (p.cover && (!f.best || savingOf(p) > savingOf(f.best))) f.best = p;
    if (isDeal(p)) snap.deals++;
    if (p.brand) snap.brands[p.brand] = (snap.brands[p.brand] || 0) + 1;
    for (const m of systemsOf(p)) snap.mounts[m] = (snap.mounts[m] || 0) + 1;
  }
  for (const f of Object.values(snap.fam)) if (f.best && !savingOf(f.best)) f.best = null;
  NAV = { at: Date.now(), snap };
  return snap;
}
// Which systems a product belongs to: its mount, or for batteries of a camera brand, that brand's systems.
function systemsOf(p) {
  if (p.mount) return [p.mount];
  if (p.type === "batterie" && p.compat) return Object.entries(MOUNTS).filter(([, m]) => m.brand === String(p.brand).toLowerCase()).map(([k]) => k).slice(0, 1);
  return [];
}
function readFilters(sp) {
  return {
    q: (sp.get("q") || "").trim().slice(0, 60),
    cond: db.CONDITIONS[sp.get("cond")] ? sp.get("cond") : "",
    grade: db.GRADES[sp.get("grade")] ? sp.get("grade") : "",
    brand: (sp.get("brand") || "").slice(0, 40),
    mount: MOUNTS[sp.get("mount")] ? sp.get("mount") : "",
    type: TYPES[sp.get("type")] ? sp.get("type") : "",
    sensor: SENSORS[sp.get("sensor")] ? sp.get("sensor") : "",
    price: db.PRICE_RANGES[sp.get("price")] ? sp.get("price") : "",
    sort: db.SORTS[sp.get("sort")] ? sp.get("sort") : "recent",
  };
}
const inRange = (p, key) => { const r = db.PRICE_RANGES[key]; return !r || (p.price >= r[1] && (r[2] == null || p.price <= r[2])); };
function applyFilters(list, f) {
  return list.filter((p) => (!f.cond || p.condition === f.cond) && (!f.grade || (p.condition === "occasion" && p.grade === f.grade)) && (!f.brand || p.brand === f.brand) && (!f.mount || p.mount === f.mount) && (!f.type || p.type === f.type) && (!f.sensor || p.sensor === f.sensor) && inRange(p, f.price));
}
function facetsOf(list) {
  const fx = { brands: {}, grades: {}, mounts: {}, conds: {}, prices: {}, types: {}, sensors: {} };
  for (const p of list) {
    if (p.brand) fx.brands[p.brand] = (fx.brands[p.brand] || 0) + 1;
    if (p.condition === "occasion" && p.grade) fx.grades[p.grade] = (fx.grades[p.grade] || 0) + 1;
    if (p.mount) fx.mounts[p.mount] = (fx.mounts[p.mount] || 0) + 1;
    if (p.type) fx.types[p.type] = (fx.types[p.type] || 0) + 1;
    if (p.sensor) fx.sensors[p.sensor] = (fx.sensors[p.sensor] || 0) + 1;
    fx.conds[p.condition] = (fx.conds[p.condition] || 0) + 1;
    for (const k of Object.keys(db.PRICE_RANGES)) if (inRange(p, k)) fx.prices[k] = (fx.prices[k] || 0) + 1;
  }
  fx.brands = Object.entries(fx.brands).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return fx;
}
function sortList(list, sort) {
  const key = {
    "prix-asc": (a, b) => a.price - b.price,
    "prix-desc": (a, b) => b.price - a.price,
    affaires: (a, b) => savingOf(b) - savingOf(a),
    occasion: (a, b) => (a.condition === "occasion" ? 0 : 1) - (b.condition === "occasion" ? 0 : 1),
  }[sort];
  return list.map((p, i) => [p, i]).sort(([a, i], [b, j]) => (b.stock > 0) - (a.stock > 0) || (key ? key(a, b) : 0) || i - j).map(([p]) => p);
}
const liveData = (list) => list.map((p) => [p.brand, p.condition, p.grade || "", p.price, p.mount || "", p.type || "", p.sensor || ""]);

// One listing page: scope = products of this page; the rest comes from the URL filters.
async function listing(request, env, url, page) {
  const f = readFilters(url.searchParams);
  if (page.fixed) Object.assign(f, page.fixed);
  const all = await activeProducts(env);
  const scope = all.filter(page.scope);
  const inStock = scope.filter((p) => p.stock > 0);
  const products = sortList(applyFilters(inStock, f), f.sort);
  const sold = scope.filter((p) => p.stock <= 0).slice(0, 4);
  const filtered = !!(f.cond || f.grade || f.brand || f.mount || f.type || f.sensor || f.price || f.sort !== "recent");
  return html(views.listingPage(env, products, {
    ...page, f, sold, origin: url.origin, base: url.pathname,
    facets: facetsOf(inStock), live: liveData(inStock),
    canonical: filtered ? "" : url.pathname,
    chips: page.chips ? page.chips(inStock, all.filter((p) => p.stock > 0)) : null,
    hTag: "h2",
  }), 200);
}
function familyChips(cat, list, current) {
  const types = {};
  for (const p of list) if (p.type) types[p.type] = (types[p.type] || 0) + 1;
  return [{ href: familyUrl(cat), label: "Tout", n: list.length, on: !current }].concat(
    Object.entries(TYPES).filter(([k, t]) => t.cat === cat && types[k]).map(([k, t]) => ({ href: typeUrl(k), label: t.label, n: types[k], on: current === k }))
  );
}
function mountChips(list, current) {
  const ms = {};
  for (const p of list) if (p.mount) ms[p.mount] = (ms[p.mount] || 0) + 1;
  return Object.entries(ms).map(([k, n]) => ({ href: `/objectifs/${k}`, label: MOUNTS[k].label, n, on: current === k }));
}

async function catalogueRoute(request, env, url, path) {
  let m;
  // Family: /appareils-photo, /objectifs …   Subcategory or mount: /appareils-photo/hybrides, /objectifs/sony-e
  if ((m = path.match(/^\/([a-z-]+)(?:\/([a-z0-9-]+))?$/)) && familyBySlug(m[1])) {
    const cat = familyBySlug(m[1]), fam = FAMILIES[cat];
    const crumbs = [["Accueil", "/"], [fam.label, familyUrl(cat)]];
    if (!m[2])
      return listing(request, env, url, {
        scope: (p) => p.category === cat, crumbs, h1: fam.label, intro: fam.intro,
        seoTitle: `${fam.label} neufs et d'occasion au Maroc`, description: `${fam.intro} Livraison partout au Maroc, paiement à la livraison.`,
        chips: (list) => (cat === "objectif" ? familyChips(cat, list).concat(mountChips(list)) : familyChips(cat, list)),
      });
    const type = typeBySlug(cat, m[2]);
    if (type)
      return listing(request, env, url, {
        scope: (p) => p.category === cat && p.type === type, crumbs: crumbs.concat([[TYPES[type].label, typeUrl(type)]]),
        h1: `${TYPES[type].label}`, intro: `${TYPES[type].label} neufs ou d'occasion vérifiée.`,
        seoTitle: `${TYPES[type].label} neufs et d'occasion au Maroc`, description: `${TYPES[type].label} : neuf et occasion vérifiée. Livraison partout au Maroc, paiement à la livraison.`,
        chips: (list, every) => familyChips(cat, every.filter((p) => p.category === cat), type),
      });
    if (cat === "objectif" && MOUNTS[m[2]]) {
      const mt = MOUNTS[m[2]];
      return listing(request, env, url, {
        scope: (p) => p.category === "objectif" && p.mount === m[2], crumbs: crumbs.concat([[mt.label, `/objectifs/${m[2]}`]]),
        h1: `Objectifs ${mt.label}`, intro: `Pour appareils ${mt.label} (${mt.models.replace("…", "")}), neufs ou d'occasion vérifiée.`,
        seoTitle: `Objectifs ${mt.label} neufs et d'occasion au Maroc`, description: `Objectifs compatibles ${mt.label}. Livraison partout au Maroc, paiement à la livraison.`,
      });
    }
    return null;
  }
  if ((m = path.match(/^\/occasion(?:\/([a-z-]+))?$/))) {
    const cat = m[1] ? familyBySlug(m[1]) : null;
    if (m[1] && !cat) return null;
    const crumbs = [["Accueil", "/"], ["Occasions", "/occasion"]].concat(cat ? [[FAMILIES[cat].label, `/occasion/${m[1]}`]] : []);
    return listing(request, env, url, {
      scope: (p) => p.condition === "occasion" && (!cat || p.category === cat), crumbs,
      h1: cat ? `${FAMILIES[cat].label} d'occasion` : "Occasions vérifiées",
      intro: "Chaque article est testé, noté honnêtement et garanti. Vous testez à la livraison avant de payer.",
      seoTitle: cat ? `${FAMILIES[cat].label} d'occasion vérifiés au Maroc` : "Matériel photo d'occasion vérifié au Maroc",
      description: "Matériel photo et vidéo d'occasion testé, noté et garanti. Livraison partout au Maroc, paiement à la livraison.",
      chips: (list) => {
        const n = {};
        for (const p of list) n[p.category] = (n[p.category] || 0) + 1;
        return [{ href: "/occasion", label: "Tout", n: null, on: !cat }].concat(Object.entries(FAMILIES).filter(([k]) => n[k] || k === cat).map(([k, f]) => ({ href: `/occasion/${f.slug}`, label: f.short || f.label, n: n[k] || 0, on: k === cat })));
      },
      sections: `<section class="intent-note" aria-labelledby="occ-t"><h2 id="occ-t">Pourquoi c'est plus sûr qu'entre particuliers</h2><dl>
  <div><dt>Une fiche par exemplaire</dt><dd>Référence, état noté, déclenchements, points contrôlés et défauts écrits noir sur blanc.</dd></div>
  <div><dt>Vous testez avant de payer</dt><dd>Paiement au livreur, après l'avoir allumé et essayé. Sinon vous refusez le colis.</dd></div>
  <div><dt>Garanti ${warrantyUsed(env)} mois</dt><dd>Et vous testez avant de payer. <a href="/garantie#etats">Comment on note l'état</a></dd></div>
</dl></section>`,
    });
  }
  if (path === "/boutique")
    return listing(request, env, url, {
      scope: () => true, crumbs: [["Accueil", "/"], ["Boutique", "/boutique"]],
      h1: "Tout le matériel", intro: "Appareils photo, objectifs, audio, éclairage, supports et accessoires, neufs ou d'occasion vérifiée.",
      seoTitle: "Matériel photo et vidéo neuf et d'occasion au Maroc", description: "Tout le catalogue : appareils photo, objectifs et matériel vidéo, neufs et d'occasion. Livraison partout au Maroc, paiement à la livraison.",
      chips: (list) => {
        const n = {};
        for (const p of list) n[p.category] = (n[p.category] || 0) + 1;
        return Object.entries(FAMILIES).filter(([k]) => n[k]).map(([k, f]) => ({ href: familyUrl(k), label: f.short || f.label, n: n[k] }));
      },
    });
  if (path === "/neuf")
    return listing(request, env, url, {
      scope: (p) => p.condition === "neuf", crumbs: [["Accueil", "/"], ["Neuf", "/neuf"]],
      h1: "Matériel neuf", intro: "Appareils photo, objectifs et accessoires neufs, garantis et livrés partout au Maroc.",
      seoTitle: "Matériel photo et vidéo neuf au Maroc", description: "Matériel photo et vidéo neuf. Livraison partout au Maroc, paiement à la livraison.",
      chips: (list) => {
        const n = {};
        for (const p of list) n[p.category] = (n[p.category] || 0) + 1;
        return Object.entries(FAMILIES).filter(([k]) => n[k]).map(([k, f]) => ({ href: `${familyUrl(k)}?cond=neuf`, label: f.short || f.label, n: n[k] }));
      },
    });
  if (path === "/nouveautes")
    return listing(request, env, url, {
      scope: () => true, crumbs: [["Accueil", "/"], ["Nouveautés", "/nouveautes"]],
      h1: "Nouveautés", intro: "Les derniers articles mis en ligne, du plus récent au plus ancien. Neuf et occasion vérifiée.",
      seoTitle: "Nouveautés photo et vidéo au Maroc", description: "Les derniers arrivages en matériel photo et vidéo, neuf et d'occasion. Livraison partout au Maroc, paiement à la livraison.",
    });
  if (path === "/bonnes-affaires")
    return listing(request, env, url, {
      scope: isDeal, crumbs: [["Accueil", "/"], ["Bonnes affaires", "/bonnes-affaires"]], fixed: url.searchParams.get("sort") ? {} : { sort: "affaires" },
      h1: "Bonnes affaires", intro: "Les plus grosses économies du moment : prix barrés et occasions au moins 20 % moins chères que neuves.",
      seoTitle: "Bonnes affaires photo et vidéo au Maroc", description: "Les meilleures affaires du moment en matériel photo et vidéo. Paiement à la livraison.",
    });
  if ((m = path.match(/^\/marque\/([a-z0-9-]+)$/))) {
    const all = await activeProducts(env);
    const brand = all.find((p) => brandSlug(p.brand) === m[1])?.brand;
    if (!brand) return null;
    return listing(request, env, url, {
      scope: (p) => p.brand === brand, crumbs: [["Accueil", "/"], [brand, `/marque/${m[1]}`]],
      h1: brand, intro: `Tout le matériel ${brand} en boutique, neuf et d'occasion vérifiée.`,
      seoTitle: `${brand} : matériel neuf et d'occasion au Maroc`, description: `Matériel ${brand} neuf et d'occasion. Livraison partout au Maroc, paiement à la livraison.`,
      chips: (list) => {
        const n = {};
        for (const p of list) n[p.category] = (n[p.category] || 0) + 1;
        return Object.entries(n).map(([k, c]) => ({ href: `${familyUrl(k)}?brand=${encodeURIComponent(brand)}`, label: FAMILIES[k]?.short || FAMILIES[k]?.label || k, n: c }));
      },
    });
  }
  // ---------- Intent pages ("Le Comptoir", Dec 2026): what people come to do, built from the live stock ----------
  if (path === "/pour/premier-appareil") {
    const cams = (await activeProducts(env)).filter((p) => p.category === "boitier" && p.stock > 0);
    const kinds = { hybride: "Compact, visée électronique : le choix actuel pour la photo et la vidéo.", reflex: "Visée optique et grande autonomie ; les objectifs d'occasion sont abordables.", action: "Petite et robuste, pour filmer en mouvement ou en vlog." };
    const present = Object.keys(kinds).filter((t) => cams.some((p) => p.type === t));
    const ranges = Object.entries(db.PRICE_RANGES).map(([k, [label, a, b]]) => [k, label, cams.filter((p) => p.price >= a && (b == null || p.price <= b)).length]).filter(([, , n]) => n);
    const f = readFilters(url.searchParams);
    const note = `<section class="intent-note" aria-labelledby="pa-t">
  <h2 id="pa-t">Trois questions, et vous avez fait le tri</h2>
  <dl>
    <div><dt>1. Quel budget ?</dt><dd><span class="budget">${ranges.map(([k, label, n]) => `<a class="chip${f.price === k ? " on" : ""}" href="/pour/premier-appareil?price=${k}">${views.esc(label)} <span class="n">${n}</span></a>`).join("")}</span></dd></div>
    <div><dt>2. Quel type ?</dt><dd>${present.map((t) => `<b>${views.esc(TYPES[t].one)}</b> : ${kinds[t]}`).join("<br>")}</dd></div>
    <div><dt>3. Neuf ou occasion ?</dt><dd>L'occasion vérifiée coûte moins cher, avec la même garantie et le test à la livraison. Un boîtier vendu « + objectif » permet de commencer tout de suite.</dd></div>
  </dl>
  <p class="fine left"><a href="/guides/premier-appareil-photo">Lire le guide : choisir son premier appareil</a></p>
</section>`;
    return listing(request, env, url, {
      scope: (p) => p.category === "boitier", crumbs: [["Accueil", "/"], ["Mon premier appareil", "/pour/premier-appareil"]],
      fixed: url.searchParams.get("sort") ? {} : { sort: "prix-asc" },
      h1: "Mon premier appareil", intro: "Tous les appareils en stock, du moins cher au plus cher. Neufs ou d'occasion vérifiée, à tester à la livraison avant de payer.",
      seoTitle: "Choisir son premier appareil photo au Maroc", description: "Les appareils photo en stock, du moins cher au plus cher, neufs et d'occasion. Livraison partout au Maroc, paiement à la livraison.",
      sections: note, listTitle: "Appareils en stock",
    });
  }
  if (path === "/pour/video") {
    const all = (await activeProducts(env)).filter((p) => p.stock > 0);
    const steps = [
      ["Filmer", "Caméras d'action, de vlog et hybrides : regardez la ligne « Vidéo » de chaque fiche.", all.filter((p) => p.category === "boitier" && (p.type === "action" || p.type === "hybride")), "/appareils-photo"],
      ["Le son", "Un micro change plus une vidéo qu'une nouvelle caméra.", all.filter((p) => p.category === "audio"), "/audio"],
      ["La lumière", "Une LED bien placée suffit pour une interview ou un tournage en intérieur.", all.filter((p) => p.category === "eclairage"), "/eclairage"],
      ["La stabilité", "Trépied pour les plans fixes, stabilisateur pour le mouvement.", all.filter((p) => p.category === "support"), "/supports"],
      ["Énergie et stockage", "Batteries de rechange et cartes rapides pour ne jamais couper une prise.", all.filter((p) => p.type === "batterie" || p.type === "carte"), "/accessoires"],
    ].filter(([, , list]) => list.length);
    const inCart = new Set([...cart.readCart(request).keys()].map(Number));
    const added = url.searchParams.has("ajoute") ? `<div class="added" role="status">✓ Ajouté au panier. Continuez votre setup, ou <a href="/panier">voir le panier</a>.</div>` : "";
    const sections = added + steps.map(([t, sub, list, more], i) => `<section class="setup-step"><div class="sys-group-head"><h2><span class="step-n">${i + 1}</span>${views.esc(t)} <span class="count">${list.length}</span></h2><a class="link" href="${more}">Tout le rayon</a></div><p>${views.esc(sub)}</p><div class="grid">${views.productCards(list, { quickAdd: { ret: "/pour/video", inCart } })}</div></section>`).join("");
    return html(views.listingPage(env, [], {
      origin: url.origin, crumbs: [["Accueil", "/"], ["Setup vidéo", "/pour/video"]], canonical: url.pathname, f: readFilters(new URLSearchParams()), base: url.pathname,
      h1: "Un setup vidéo", intro: "Ce qu'il faut pour filmer proprement, étape par étape, avec ce qui est en stock aujourd'hui. Ajoutez au panier au fil de la page : vous payez tout à la livraison.",
      seoTitle: "Setup vidéo : caméra, micro, lumière et stabilisation au Maroc", description: "Caméra, micro, lumière, trépied et stabilisateur en stock. Livraison partout au Maroc, paiement à la livraison.",
      sections: sections || `<div class="empty">Rien en stock pour la vidéo en ce moment. <a href="https://wa.me/${env.WHATSAPP}" target="_blank" rel="noopener">Demandez-nous sur WhatsApp</a>.</div>`,
      noList: true,
    }));
  }
  if (path === "/comparer") {
    const ids = String(url.searchParams.get("ids") || "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 3);
    const list = (await db.productsByIds(env.DB, ids)).map(enrich);
    return html(views.comparePage(env, list, url.origin), 200, NO_STORE);
  }
  if (path === "/systeme") return html(views.systemsIndex(env, (await navSnapshot(env)).mounts, url.origin));
  if ((m = path.match(/^\/systeme\/([a-z-]+)$/)) && MOUNTS[m[1]]) {
    const mt = MOUNTS[m[1]], all = await activeProducts(env);
    const inSys = all.filter((p) => p.stock > 0 && systemsOf(p).includes(m[1]));
    const group = (label, list, more) => (list.length ? `<section class="sys-group"><div class="sys-group-head"><h2>${label} <span class="count">${list.length}</span></h2>${more ? `<a class="link" href="${more}">Tout voir</a>` : ""}</div><div class="grid">${views.productCards(list)}</div></section>` : "");
    const bodies = inSys.filter((p) => p.category === "boitier"), lenses = inSys.filter((p) => p.category === "objectif"), acc = inSys.filter((p) => !["boitier", "objectif"].includes(p.category));
    const crumbs = [["Accueil", "/"], ["Par système", "/systeme"], [mt.label, `/systeme/${m[1]}`]];
    return html(views.listingPage(env, [], {
      origin: url.origin, crumbs, canonical: url.pathname, f: readFilters(new URLSearchParams()), base: url.pathname,
      h1: `Système ${mt.label}`, intro: `Boîtiers, objectifs et batteries qui vont ensemble (${mt.models.replace("…", "")}).`,
      seoTitle: `Matériel ${mt.label} : boîtiers, objectifs, batteries`, description: `Tout le matériel compatible ${mt.label}. Livraison partout au Maroc, paiement à la livraison.`,
      sections: (group("Boîtiers", bodies) + group("Objectifs", lenses, lenses.length ? `/objectifs/${m[1]}` : "") + group("Batteries et accessoires", acc)) || `<div class="empty">Rien en stock pour ${mt.label} en ce moment. <a href="https://wa.me/${env.WHATSAPP}" target="_blank" rel="noopener">Demandez-nous sur WhatsApp</a>.</div>`,
      noList: true,
    }));
  }
  return null;
}

// Category pages that have products (for the sitemap).
async function catalogueUrls(env) {
  const snap = await navSnapshot(env);
  const urls = new Set();
  for (const [k, f] of Object.entries(snap.fam)) {
    urls.add(familyUrl(k));
    for (const t of Object.keys(f.types)) urls.add(typeUrl(t));
    if (k === "objectif") for (const m of Object.keys(f.mounts)) urls.add(`/objectifs/${m}`);
    if (f.occ) urls.add(`/occasion/${FAMILIES[k].slug}`);
  }
  if (snap.occ) urls.add("/occasion");
  if (snap.deals) urls.add("/bonnes-affaires");
  urls.add("/systeme");
  urls.add("/nouveautes");
  for (const m of Object.keys(snap.mounts)) urls.add(`/systeme/${m}`);
  for (const p of snap.list) if (p.brand) urls.add(`/marque/${brandSlug(p.brand)}`);
  return [...urls];
}

async function placeOrder(request, env, ctx, url) {
  if (!auth.sameOrigin(request)) return new Response("Forbidden", { status: 403 });
  const f = await request.formData();
  const get = (k, max) => String(f.get(k) || "").trim().slice(0, max);
  if (get("website", 100)) return redirect("/"); // spam bot filled the hidden field

  // Same form sent twice (double tap, slow network, back + resend): show the order it already made.
  const token = get("ot", 64);
  const prior = token ? await db.orderByToken(env.DB, token) : null;
  if (prior) return orderPlaced(prior.ref, prior.city);

  const c = await cart.loadCart(env.DB, cart.readCart(request));
  if (!c.items.length) return redirect("/panier");
  const titleCase = (t) => t.replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  const city = get("city", 60) === "__autre" ? get("city_other", 60) : get("city", 60);
  const form = { name: get("name", 80), phone: get("phone", 20), city: titleCase(city), address: get("address", 200), note: get("note", 300) };
  const digits = form.phone.replace(/\D/g, "");
  const validPhone = isPhone(digits);
  const rules = db.deliveryRules(await db.getSettings(env.DB));
  const fee = db.deliveryFee(rules, form.city, c.total);
  if (!form.name || !form.city || !validPhone || !form.address) {
    const missing = !validPhone ? "Vérifiez votre téléphone : 10 chiffres, par exemple 06 12 34 56 78." : !form.address ? "Indiquez votre adresse : quartier, rue, ou un repère pour le livreur." : "Indiquez votre nom et votre ville.";
    return html(views.cartPage(env, c, { form, rules, fee, error: missing }), 400, NO_STORE);
  }
  // A price (or the cart) changed since this form was drawn: show the new total and ask again, never charge it silently.
  const seen = get("seen", 2000);
  if (seen && seen !== cart.cartSignature(c.items)) {
    const was = new Map(seen.split(",").map((l) => l.split(":").map(Number)).map(([id, price, qty]) => [id, { price, qty }]));
    const moved = c.items.filter((i) => was.has(i.product.id) && was.get(i.product.id).price !== i.product.price);
    const error = moved.length
      ? `${moved.length > 1 ? "Des prix ont changé" : "Un prix a changé"} depuis l'ouverture de votre panier : ${moved.map((i) => `« ${i.product.name} » coûte maintenant ${fmt(i.product.price)} DH (au lieu de ${fmt(was.get(i.product.id).price)} DH)`).join(" ; ")}. Vérifiez le total, puis confirmez à nouveau.`
      : "Votre panier a changé depuis l'ouverture de cette page. Vérifiez le total, puis confirmez à nouveau.";
    return html(views.cartPage(env, c, { form, rules, fee, error }), 409, NO_STORE);
  }
  // Fake orders could reserve all the stock: cap units per order and open orders per phone number.
  // Saved in one form (0612345678) whatever was typed, so staff search, WhatsApp links and "other orders" all match.
  form.phone = localPhone(digits);
  const units = c.items.reduce((n, i) => n + i.qty, 0);
  if (units > MAX_UNITS_PER_ORDER)
    return html(views.cartPage(env, c, { form, rules, fee, error: `Pour plus de ${MAX_UNITS_PER_ORDER} articles, écrivez-nous sur WhatsApp : on prépare votre commande avec vous.` }), 400, NO_STORE);
  const local = form.phone;
  const open = await env.DB.prepare(`SELECT COUNT(*) AS n FROM orders WHERE status = 'nouvelle' AND (replace(replace(replace(phone,' ',''),'.',''),'-','') IN (?, ?, ?))`).bind(local, "212" + local.slice(1), "+212" + local.slice(1)).first();
  if (open.n >= 2)
    return html(views.cartPage(env, c, { form, rules, fee, error: "Vous avez déjà des commandes en attente de confirmation. On vous appelle très vite, ou écrivez-nous sur WhatsApp." }), 429, NO_STORE);
  // Max 5 orders per hour from the same connection: stops fake-order spam from emptying stock.
  if (await auth.rateLimited(env.DB, `order:${auth.clientIp(request)}`, 5, 3600)) {
    return views.messagePage(env, "Trop de commandes", "Merci de nous contacter directement sur WhatsApp.", 429);
  }
  const ref = await db.createOrder(env.DB, c.items, form, fee, token || null);
  if (!ref && token) {
    // Two copies of the same form raced: the other one made the order.
    const twin = await db.orderByToken(env.DB, token);
    if (twin) return orderPlaced(twin.ref, twin.city);
  }
  if (!ref) return html(views.cartPage(env, await cart.loadCart(env.DB, cart.readCart(request)), { form, rules, fee, error: "Un article vient d'être vendu. Vérifiez votre panier puis réessayez." }), 409, NO_STORE);
  const order = await db.getOrder(env.DB, ref);
  ctx.waitUntil(notifyNewOrder(env, order, await db.orderItems(env.DB, order), url.origin).then(() => notifySoldOut(env, env.DB, order, url.origin)));
  return orderPlaced(ref, form.city);
}

// After an order: empty the cart, remember the order (thank-you page) and the city, go to /merci.
function orderPlaced(ref, city) {
  const h = new Headers({ location: `/merci/${ref}`, "cache-control": "no-store" });
  h.append("set-cookie", cart.cartCookie(new Map()));
  h.append("set-cookie", `tm_order=${ref}; Path=/merci; HttpOnly; Secure; SameSite=Lax; Max-Age=86400`);
  if (city) h.append("set-cookie", `tm_city=${encodeURIComponent(city)}; Path=/; Secure; SameSite=Lax; Max-Age=31536000`);
  return new Response(null, { status: 303, headers: h });
}

// Customer photo on a review: real JPEG/PNG/WebP only (checked by file signature, not by name), max 1.5 MB.
// The review page shrinks big phone photos in the browser before sending.
async function reviewPhotoFrom(file) {
  if (!file || typeof file === "string" || !file.size) return {};
  // 1.45 MB keeps the stored text (base64, a third bigger) under D1's 2 MB limit for one value.
  if (file.size > 1_450_000) throw new Error("Photo trop lourde (1,5 Mo maximum).");
  const b = new Uint8Array(await file.arrayBuffer());
  const mime =
    b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? "image/jpeg"
    : b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? "image/png"
    : b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 ? "image/webp"
    : null;
  if (!mime) throw new Error("Format de photo non accepté (JPEG, PNG ou WebP).");
  let bin = "";
  for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return { photo: btoa(bin), photoMime: mime };
}

async function notifyReview(env, order, rating, origin) {
  const { sendTelegram } = await import("./notify.js");
  await sendTelegram(env, `⭐ New review (${rating}/5) for order ${order.ref}\nModerate it: ${origin}/admin#reviews`, "review");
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
    // If Claude (or another app) was waiting for this login to connect, continue there.
    const next = pendingOauthRedirect(request);
    const headers = new Headers({ location: next || "/admin" });
    headers.append("set-cookie", await auth.startSession(DB, r.user, request));
    if (next) headers.append("set-cookie", clearNextCookie);
    return new Response(null, { status: 303, headers });
  }

  // ---- TECHMARE Ops Android app: sign-in with a token (same accounts, rate limits, 2FA and roles) ----
  // The app sends JSON with an X-Techmare-App header: a web page on another site can't send that header
  // without a CORS preflight, which this Worker never answers, so these routes can't be driven by other sites.
  if (path.startsWith("/api/app/")) {
    if (request.headers.get("X-Techmare-App") !== "1") throw new HttpError(403, "Forbidden");
    if (path === "/api/app/login" && method === "POST") {
      const b = await request.json().catch(() => ({}));
      if ((await auth.countUsers(DB)) === 0) throw new HttpError(409, "Create the owner account in the web backoffice first.");
      const r = await auth.login(DB, { email: b.email, password: b.password, code: b.code, challenge: b.challenge }, ip);
      if (r.challenge) return json({ challenge: r.challenge, email: r.email, error: r.error || null }, r.error ? 401 : 200);
      if (r.error) return json({ error: r.error, challenge: b.challenge || null }, 401);
      const token = await auth.startAppSession(DB, r.user, request);
      return json({ token, user: { id: r.user.id, email: r.user.email, name: r.user.name, role: r.user.role } });
    }
    const sa = await auth.getSession(DB, request, { bearer: true });
    if (path === "/api/app/logout" && method === "POST") {
      if (sa && sa.session.bearer) { await auth.endSession(DB, request); await auth.audit(DB, sa.user, "logout", "app", ip); }
      return json({ ok: true });
    }
    throw new HttpError(404, "Not found");
  }

  const s = await auth.getSession(DB, request, { bearer: path.startsWith("/api/admin/") });

  // Design-system showcase: staff only, built from the live catalogue and settings (src/showcase.js).
  if (path === "/admin/design" && method === "GET") {
    if (!s) return redirect("/admin");
    const [products, settings] = await Promise.all([db.listProducts(DB, { all: true }), db.getSettings(DB)]);
    return html(designShowcase(env, { products, rules: db.deliveryRules(settings) }), 200, NO_STORE);
  }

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
    // Exception: viewing a review photo (read-only GET, loaded by an <img>, which can't send headers).
    const readOnlyImg = method === "GET" && /^\/api\/admin\/reviews\/\d+\/photo$/.test(path);
    // The app's bearer token is never sent automatically by a browser, so it needs no CSRF token.
    if (!readOnlyImg && !s.session.bearer && !auth.safeEqual(request.headers.get("X-CSRF-Token") || "", s.session.csrf)) throw new HttpError(403, "Invalid security token");
    if (+(request.headers.get("Content-Length") || 0) > 12_000_000) throw new HttpError(413, "Upload too large");
    return adminApi(request, env, path.slice("/api/admin".length), method, s, ip);
  }

  return new Response("Not found", { status: 404 });
}

// New photos land in D1 with the product; with R2 connected, a few are moved to R2 after each product or unit save.
async function adminApi(request, env, path, method, s, ip) {
  const res = await adminRoutes(request, env, path, method, s, ip);
  if (/^\/(products|units)(\/\d+)?$/.test(path) && method !== "GET" && method !== "DELETE" && media.r2On(env)) {
    try { await media.moveToR2(env, 8); } catch (e) { console.error("r2 move after save", e); }
  }
  return res;
}

async function adminRoutes(request, env, path, method, { user, session }, ip) {
  const DB = env.DB;
  const body = method === "GET" || method === "DELETE" ? {} : await request.json().catch(() => ({}));
  // Every route names the permission it needs (src/roles.js); the server refuses anything else.
  const need = (...perms) => { if (!perms.some((p) => can(user, p))) throw new HttpError(403, "Your role can't do this"); };
  const out = (d) => json(hidePrivate(user, d));
  const log = (action, detail) => auth.audit(DB, user, action, detail, ip);
  const url = new URL(request.url);
  let m;

  // Accounts with a temporary password must change it before anything else.
  if (user.must_change && !["/me", "/me/password"].includes(path)) throw new HttpError(403, "Change your password first");
  // Owner and admin must turn on two-step sign-in before anything else.
  if (needs2fa(user, env) && !user.totp_enabled && !path.startsWith("/me") && path !== "/apps") throw new HttpError(403, "Turn on two-step sign-in first (My security)");

  // --- me / security ---
  if (path === "/me" && method === "GET") return json({ ...user, perms: permsOf(user), role_label: roleLabel(user.role), need_2fa: needs2fa(user, env) && !user.totp_enabled });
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
    // Already on: changing the phone means turning it off first (password + current code), so a stolen session
    // can't quietly move two-step sign-in to another phone.
    if (user.totp_enabled) throw new HttpError(409, "Two-step sign-in is already on");
    const secret = auth.newTotpSecret();
    await DB.prepare(`UPDATE users SET totp_pending = ? WHERE id = ?`).bind(secret, user.id).run();
    return json({ secret, uri: auth.totpUri(secret, user.email, env.SHOP_NAME || "Techmare") });
  }
  if (path === "/me/2fa/enable" && method === "POST") {
    if (user.totp_enabled) throw new HttpError(409, "Two-step sign-in is already on");
    const row = await DB.prepare(`SELECT totp_pending FROM users WHERE id = ?`).bind(user.id).first();
    const step = row.totp_pending && (await auth.checkTotp(row.totp_pending, body.code));
    if (!step) throw new HttpError(400, "Incorrect code. Check that your phone's clock is correct.");
    const rc = await auth.newRecoveryCodes();
    await DB.prepare(`UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_enabled = 1, totp_last_step = ?, recovery = ? WHERE id = ?`).bind(step, rc.stored, user.id).run();
    await log("2fa.enabled");
    return json({ ok: true, recovery: rc.codes });
  }
  if (path === "/me/2fa/recovery" && method === "POST") {
    // New recovery codes (the old ones stop working): password and a current code required.
    const row = await DB.prepare(`SELECT email FROM users WHERE id = ?`).bind(user.id).first();
    const check = await auth.login(DB, { email: row.email, password: body.password, code: body.code }, ip, { silent: true });
    if (check.error || !user.totp_enabled) throw new HttpError(400, "Incorrect password or code");
    const rc = await auth.newRecoveryCodes();
    await DB.prepare(`UPDATE users SET recovery = ? WHERE id = ?`).bind(rc.stored, user.id).run();
    await log("2fa.recovery_new");
    return json({ ok: true, recovery: rc.codes });
  }
  if (path === "/me/2fa/disable" && method === "POST") {
    if (needs2fa(user, env)) throw new HttpError(400, "Your role must keep two-step sign-in on");
    const row = await DB.prepare(`SELECT email FROM users WHERE id = ?`).bind(user.id).first();
    const check = await auth.login(DB, { email: row.email, password: body.password, code: body.code }, ip, { silent: true });
    if (check.error) throw new HttpError(400, "Incorrect password or code");
    await DB.prepare(`UPDATE users SET totp_enabled = 0, totp_secret = NULL, recovery = NULL WHERE id = ?`).bind(user.id).run();
    await log("2fa.disabled");
    return json({ ok: true });
  }
  if (path === "/me/sessions" && method === "GET") {
    const { results } = await DB.prepare(`SELECT id, ip, user_agent, created_at FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY id DESC`).bind(user.id, Date.now()).all();
    return json(results.map((r) => ({ ...r, current: r.id === session.id })));
  }
  if (path === "/me/sessions" && method === "DELETE") {
    const r = await DB.prepare(`DELETE FROM sessions WHERE user_id = ? AND id != ?`).bind(user.id, session.id).run();
    await log("session.revoked", `all other devices (${r.meta.changes})`);
    return json({ ok: true, removed: r.meta.changes });
  }
  if ((m = path.match(/^\/me\/sessions\/(\d+)$/)) && method === "DELETE") {
    await DB.prepare(`DELETE FROM sessions WHERE id = ? AND user_id = ?`).bind(+m[1], user.id).run();
    await log("session.revoked", m[1]);
    return json({ ok: true });
  }

  // --- dashboard ---
  if (path === "/stats" && method === "GET") { need("orders"); return json(await db.stats(DB)); }
  if (path === "/today" && method === "GET") {
    need("orders", "products", "units");
    const t = await db.today(DB, +url.searchParams.get("days") || 30);
    if (!can(user, "audit")) t.recent = []; // the activity feed is part of the log
    return out(t);
  }

  // --- used units ---
  const wUsed = +(env.WARRANTY_USED_MONTHS || 12) || 12;
  if (path.startsWith("/units")) need("units");
  if (path === "/units" && method === "GET") return out(await db.listUnits(DB, wUsed));
  if (path === "/units" && method === "POST") {
    NAV.at = 0;
    const id = await db.intakeUnit(DB, body);
    await log("unit.intake", `TM-U${String(id).padStart(4, "0")} ${String(body.brand || "")} ${String(body.name || "")}`.slice(0, 200));
    return json({ id });
  }
  if ((m = path.match(/^\/units\/(\d+)$/)) && method === "GET") {
    const u = await db.getUnit(DB, +m[1], wUsed);
    if (!u) throw new HttpError(404, "Unit not found");
    return out(u);
  }
  if ((m = path.match(/^\/units\/(\d+)$/)) && method === "PATCH") {
    NAV.at = 0;
    if (!can(user, "costs")) for (const k of ["cost", "serial", "source"]) delete body[k];
    await db.updateUnit(DB, +m[1], body);
    await log("unit.updated", `TM-U${String(m[1]).padStart(4, "0")} · ${Object.keys(body).filter((k) => k !== "version").join(", ")}`);
    return out(await db.getUnit(DB, +m[1], wUsed));
  }
  if ((m = path.match(/^\/units\/(\d+)\/publish$/)) && method === "POST") {
    NAV.at = 0;
    await db.publishUnit(DB, +m[1], !!body.on);
    await log(body.on ? "unit.published" : "unit.unpublished", `TM-U${String(m[1]).padStart(4, "0")}`);
    return out(await db.getUnit(DB, +m[1], wUsed));
  }

  // --- stock ---
  if (path.startsWith("/stock") || /^\/products\/\d+\/stock$/.test(path)) need("products");
  if (path === "/stock" && method === "GET") return json({ products: await db.stockView(DB), reasons: db.STOCK_REASONS });
  if (path === "/stock/moves" && method === "GET") return json(await db.stockMoves(DB, +url.searchParams.get("product") || 0, Math.min(500, +url.searchParams.get("limit") || 100)));
  if ((m = path.match(/^\/products\/(\d+)\/stock$/)) && method === "POST") {
    NAV.at = 0;
    const r = await db.adjustStock(DB, +m[1], body.change, body.reason, body.note, user.email);
    await log("stock.adjusted", `${m[1]} · ${+body.change > 0 ? "+" : ""}${+body.change} · ${body.reason}${body.note ? ` · ${String(body.note).slice(0, 80)}` : ""}`);
    return json(r);
  }
  if ((m = path.match(/^\/products\/(\d+)\/restore$/)) && method === "POST") {
    need("delete");
    NAV.at = 0;
    await db.archiveProduct(DB, +m[1], false);
    await log("product.restored", m[1]);
    return json({ ok: true });
  }

  // --- products ---
  if (path.startsWith("/products") && method !== "GET") NAV.at = 0;
  if (path.startsWith("/products")) { if (method === "GET") need("products", "content"); else need("products"); }
  if (path === "/products" && method === "GET") return out(await db.listProducts(DB, { all: true, archived: url.searchParams.get("archived") === "1" }));
  if (path === "/products" && method === "POST") {
    const p = await db.createProduct(DB, body);
    await log("product.created", `${p.id} ${p.name}`);
    return json(p);
  }
  if ((m = path.match(/^\/products\/(\d+)$/))) {
    const id = +m[1];
    if (method === "GET") {
      const p = await db.getProduct(DB, { id });
      if (p) { const e = enrich({ ...p, type: null, mount: null, sensor: null }); p.auto = { type: e.type, mount: e.mount, sensor: e.sensor }; }
      return out(p);
    }
    if (method === "PUT") {
      const before = await db.getProduct(DB, { id });
      const p = await db.updateProduct(DB, id, body, user.email);
      if (before && before.stock <= 0 && p.stock > 0) {
        const waiting = (await db.listStockAlerts(DB, id)).filter((a) => !a.notified_at).length;
        if (waiting) {
          const { sendTelegram } = await import("./notify.js");
          await sendTelegram(env, `📦 ${p.brand} ${p.name} is back in stock — ${waiting} customer${waiting > 1 ? "s" : ""} asked to be told.\nOpen the product in the backoffice to message them: ${url.origin}/admin#products`, "backinstock");
        }
      }
      await log("product.updated", `${id} ${p.name} · ${p.price} DH · stock ${p.stock}`);
      return json(p);
    }
    if (method === "DELETE") {
      need("delete");
      // Archive by default (restorable); a permanent delete only for a product that was never ordered.
      if (url.searchParams.get("hard") === "1") {
        await db.deleteProduct(DB, id);
        await log("product.deleted", String(id));
        return json({ ok: true, deleted: true });
      }
      await db.archiveProduct(DB, id, true);
      await log("product.archived", String(id));
      return json({ ok: true, archived: true });
    }
  }

  // --- orders ---
  if (path.startsWith("/orders")) need(method === "GET" ? "orders" : "orders.edit");
  if (path === "/orders" && method === "GET")
    return json(await db.listOrders(DB, { status: url.searchParams.get("status"), q: (url.searchParams.get("q") || "").slice(0, 40) }));
  if ((m = path.match(/^\/orders\/(\d+)$/)) && method === "GET") {
    const o = await db.orderDetail(DB, +m[1]);
    if (!o) throw new HttpError(404, "Order not found");
    return json(o);
  }
  if ((m = path.match(/^\/orders\/(\d+)$/)) && method === "PATCH") {
    if (body.status === "annulée" && body.expect && !String(body.reason || "").trim()) throw new HttpError(400, "Give a reason for the cancellation");
    await db.setOrderStatus(DB, +m[1], body.status, { expect: body.expect || null, reason: body.reason, who: user.email });
    await log("order.status", `#${m[1]} → ${STATUS_EN[body.status] || body.status}${body.reason ? ` · ${String(body.reason).slice(0, 80)}` : ""}`);
    if (body.status === "échec") await notifyFailed(env, await db.orderDetail(DB, +m[1]), body.reason, url.origin);
    return json({ ok: true });
  }
  if ((m = path.match(/^\/orders\/(\d+)\/payment$/)) && method === "PATCH") {
    await db.setPayment(DB, +m[1], body.payment, user.email);
    await log("order.payment", `#${m[1]} → ${body.payment}`);
    return json({ ok: true });
  }
  if ((m = path.match(/^\/orders\/(\d+)\/events$/)) && method === "POST") {
    await db.addOrderEvent(DB, +m[1], body.kind, body.note, user.email);
    return json({ ok: true });
  }
  if ((m = path.match(/^\/orders\/(\d+)\/delivery$/)) && method === "PATCH") {
    await db.setDelivery(DB, +m[1], body, user.email);
    return json({ ok: true });
  }

  // --- Telegram test (owner): sends a message and reports Telegram's answer ---
  if (path === "/telegram-test" && method === "POST") {
    need("commerce");
    const { sendTelegram } = await import("./notify.js");
    const r = await sendTelegram(env, "✅ TECHMARE: test alert. Order alerts will arrive here.");
    return json({ ok: r.ok, error: r.error || "", has_token: !!String(env.TELEGRAM_BOT_TOKEN || "").trim(), has_chat: !!String(env.TELEGRAM_CHAT_ID || "").trim() });
  }

  // --- settings (owner) ---
  if (path === "/settings" && method === "GET") {
    need("commerce");
    const st = await db.getSettings(DB);
    return json({ delivery_default: st.delivery_default ?? "", delivery_free_over: st.delivery_free_over ?? "", delivery_cities: st.delivery_cities ?? "", indexing: st.indexing === "on" });
  }
  if (path === "/settings" && method === "PUT") {
    need("commerce");
    const clean = (v) => (v === "" || v == null ? "" : String(Math.max(0, Math.round(+v)) || 0));
    if (body.indexing !== undefined) {
      await db.saveSettings(DB, { indexing: body.indexing ? "on" : "" });
      indexCache.at = 0;
      await log("settings.updated", `indexing ${body.indexing ? "on" : "off"}`);
      if (body.delivery_default === undefined) return json({ ok: true, rules: db.deliveryRules(await db.getSettings(DB)) });
    }
    await db.saveSettings(DB, {
      delivery_default: clean(body.delivery_default),
      delivery_free_over: clean(body.delivery_free_over),
      delivery_cities: String(body.delivery_cities || "").slice(0, 4000),
    });
    await log("settings.updated", "delivery fees");
    return json({ ok: true, rules: db.deliveryRules(await db.getSettings(DB)) });
  }

  // --- storefront: homepage, founder and About texts are edited as a draft, then published (with history) ---
  const parseJ = (v) => { try { return v ? JSON.parse(v) : null; } catch { return null; } };
  const rev = async (kind, data) => DB.prepare(`INSERT INTO revisions (kind, data, user_email) VALUES (?, ?, ?)`).bind(kind, JSON.stringify(data), user.email).run();
  const history = async (kind) => (await DB.prepare(`SELECT id, user_email, created_at FROM revisions WHERE kind = ? ORDER BY id DESC LIMIT 20`).bind(kind).all()).results;
  const storefront = async () => {
    const st = await db.getSettings(DB);
    const draft = parseJ(st.site_draft);
    const live = siteForm(st, env), values = draft ? siteForm({ ...st, ...draft }, env) : live;
    const changes = draft ? SITE_KEYS.filter((k) => String(values[k] ?? "") !== String(live[k] ?? "")) : [];
    return { values, sections: SECTIONS, draft: !!draft && changes.length > 0, changes, history: await history("homepage"), can_publish: can(user, "publish") };
  };
  if (path.startsWith("/storefront")) need("content");
  if (path === "/storefront" && method === "GET") return json(await storefront());
  if (path === "/storefront" && method === "PUT") {
    const st = await db.getSettings(DB);
    await db.saveSettings(DB, { site_draft: JSON.stringify({ ...(parseJ(st.site_draft) || {}), ...cleanSite(body || {}) }) });
    siteCache.at = 0;
    return json(await storefront());
  }
  if (path === "/storefront/draft" && method === "DELETE") {
    await db.saveSettings(DB, { site_draft: "" });
    siteCache.at = 0;
    await log("storefront.discarded", "homepage draft");
    return json(await storefront());
  }
  if (path === "/storefront/publish" && method === "POST") {
    need("publish");
    const before = await storefront();
    if (!before.draft) throw new HttpError(400, "Nothing to publish");
    const st = await db.getSettings(DB);
    await db.saveSettings(DB, { ...parseJ(st.site_draft), site_draft: "" });
    const after = await db.getSettings(DB);
    await rev("homepage", Object.fromEntries(SITE_KEYS.map((k) => [k, after[k] ?? ""])));
    siteCache.at = 0; NAV.at = 0;
    await log("storefront.published", before.changes.join(", ").slice(0, 280));
    return json(await storefront());
  }
  if ((m = path.match(/^\/storefront\/restore\/(\d+)$/)) && method === "POST") {
    const r = await DB.prepare(`SELECT data FROM revisions WHERE id = ? AND kind = 'homepage'`).bind(+m[1]).first();
    if (!r) throw new HttpError(404, "Version not found");
    // Restoring puts the old version in the draft: nothing changes on the store until it is published.
    await db.saveSettings(DB, { site_draft: JSON.stringify(parseJ(r.data)) });
    siteCache.at = 0;
    await log("storefront.restored", `version ${m[1]} → draft`);
    return json(await storefront());
  }

  // --- notes (buying guides): draft, publish, hide, history ---
  if (path.startsWith("/notes")) need("content");
  if (path === "/notes" && method === "GET") return json({ notes: notesAdmin(await db.getSettings(DB)), can_publish: can(user, "publish") });
  if (path === "/notes" && method === "POST") {
    let note;
    try { note = cleanNote(body); } catch (e) { throw new HttpError(400, e.message); }
    const st = await db.getSettings(DB);
    let slug = slugify(body.slug || note.title);
    if (!slug) throw new HttpError(400, "Give the note a title");
    if (noteForm(st, slug)) throw new HttpError(409, "A note with this address already exists");
    await db.saveSettings(DB, { [`note_draft:${slug}`]: JSON.stringify(note), notes_order: [...noteOrder(st).filter((x) => x !== slug), slug].join(",") });
    await log("note.created", slug);
    return json({ slug });
  }
  if (path === "/notes/order" && method === "PUT") {
    const st = await db.getSettings(DB), known = noteOrder(st);
    const order = (Array.isArray(body.order) ? body.order : []).filter((x) => known.includes(x));
    await db.saveSettings(DB, { notes_order: [...new Set([...order, ...known])].join(",") });
    siteCache.at = 0;
    await log("note.order", order.join(", ").slice(0, 200));
    return json({ ok: true });
  }
  if ((m = path.match(/^\/notes\/([a-z0-9-]+)$/))) {
    const slug = m[1], st = await db.getSettings(DB);
    const form = noteForm(st, slug);
    if (!form) throw new HttpError(404, "Note not found");
    if (method === "GET") return json({ ...form, history: await history(`note:${slug}`), can_publish: can(user, "publish") });
    if (method === "PUT") {
      let note;
      try { note = cleanNote(body); } catch (e) { throw new HttpError(400, e.message); }
      await db.saveSettings(DB, { [`note_draft:${slug}`]: JSON.stringify(note) });
      siteCache.at = 0;
      return json({ ...noteForm(await db.getSettings(DB), slug), history: await history(`note:${slug}`), can_publish: can(user, "publish") });
    }
  }
  if ((m = path.match(/^\/notes\/([a-z0-9-]+)\/(publish|hide|show|discard|restore)(?:\/(\d+))?$/)) && method === "POST") {
    const [, slug, act, rid] = m, st = await db.getSettings(DB);
    const form = noteForm(st, slug);
    if (!form) throw new HttpError(404, "Note not found");
    const own = parseJ(st[`note:${slug}`]);
    if (act === "publish") {
      need("publish");
      const draft = parseJ(st[`note_draft:${slug}`]);
      if (!draft) throw new HttpError(400, "Nothing to publish");
      await db.saveSettings(DB, { [`note:${slug}`]: JSON.stringify(draft), [`note_draft:${slug}`]: "", [`note_hidden:${slug}`]: "" });
      await rev(`note:${slug}`, draft);
    } else if (act === "hide" || act === "show") {
      need("publish");
      if (own) await db.saveSettings(DB, { [`note:${slug}`]: JSON.stringify({ ...own, hidden: act === "hide" }) });
      else if (form.builtin) await db.saveSettings(DB, { [`note_hidden:${slug}`]: act === "hide" ? "1" : "" });
      else throw new HttpError(400, "Publish the note first");
    } else if (act === "discard") {
      await db.saveSettings(DB, { [`note_draft:${slug}`]: "" });
    } else if (act === "restore") {
      const r = await DB.prepare(`SELECT data FROM revisions WHERE id = ? AND kind = ?`).bind(+rid, `note:${slug}`).first();
      if (!r) throw new HttpError(404, "Version not found");
      await db.saveSettings(DB, { [`note_draft:${slug}`]: r.data });
    }
    siteCache.at = 0;
    await log(`note.${act}`, slug);
    const after = noteForm(await db.getSettings(DB), slug);
    return json({ ...(after || {}), history: await history(`note:${slug}`), can_publish: can(user, "publish") });
  }

  // --- commerce: the rules customers read (warranty, returns, delivery delay, support hours) ---
  if (path === "/commerce" && method === "GET") { need("commerce"); return json(commerceForm(await db.getSettings(DB), env)); }
  if (path === "/commerce" && method === "PUT") {
    need("commerce");
    const before = commerceForm(await db.getSettings(DB), env);
    const clean = cleanSite(body || {}, COMMERCE_KEYS);
    if ("com_returns" in clean && !clean.com_returns) throw new HttpError(400, "The returns text can't be empty");
    if (("site_warranty_new" in clean && !clean.site_warranty_new) || ("site_warranty_used" in clean && !clean.site_warranty_used)) throw new HttpError(400, "Warranty: 1 to 60 months");
    await db.saveSettings(DB, clean);
    siteCache.at = 0; NAV.at = 0;
    const after = commerceForm(await db.getSettings(DB), env);
    const changed = Object.keys(after).filter((k) => after[k] !== before[k]);
    await log("commerce.updated", changed.join(", ") || "no change");
    return json(after);
  }

  // --- buy-in requests ---
  if (path.startsWith("/sell")) need("buyins");
  if (path === "/sell" && method === "GET") return json(await db.listSellRequests(DB, url.searchParams.get("status") || ""));
  if ((m = path.match(/^\/sell\/(\d+)$/)) && method === "PATCH") {
    await db.setSellStatus(DB, +m[1], body.status);
    await log("buyin.status", `#${m[1]} → ${body.status}`);
    return json({ ok: true });
  }

  // --- back-in-stock alerts ---
  if (path.startsWith("/alerts")) need("products");
  if (path === "/alerts" && method === "GET") return json(await db.listStockAlerts(DB, +url.searchParams.get("product") || 0));
  if ((m = path.match(/^\/alerts\/(\d+)\/notified$/)) && method === "POST") {
    await db.markAlertNotified(DB, +m[1]);
    return json({ ok: true });
  }

  // --- free photos from Wikimedia Commons ---
  if (path.startsWith("/commons")) need("products");
  if (path === "/commons/candidates" && method === "GET") {
    const p = await db.getProduct(DB, { id: +url.searchParams.get("product") });
    if (!p) throw new HttpError(404, "Product not found");
    return json({ product: { id: p.id, name: p.name, brand: p.brand, cover: p.images[0] || null, credited: p.credits.length }, candidates: await findCandidates(p) });
  }
  if (path === "/commons/import" && method === "POST") {
    const p = await db.getProduct(DB, { id: +body.product_id });
    if (!p) throw new HttpError(404, "Product not found");
    if (p.credits.length >= 4) throw new HttpError(400, "This product already has 4 credited photos");
    const img = await fetchForImport(String(body.title || ""));
    await db.addCreditedImage(DB, p.id, img);
    await log("photo.imported", `${p.id} ${p.name} ← ${body.title}`.slice(0, 280));
    return json({ ok: true, credit: img.credit });
  }

  // --- demo catalogue (owner) ---
  if (path === "/demo" && method === "POST") {
    need("commerce");
    const r = await loadDemo(env, url.origin, 2);
    if (r.added) await log("demo.loaded", `${r.loaded}/${r.total}`);
    return json(r);
  }
  if (path === "/demo" && method === "DELETE") {
    need("commerce");
    const r = await removeDemo(env);
    await log("demo.removed", String(r.removed));
    return json(r);
  }

  // --- reviews ---
  if (path.startsWith("/reviews")) need("reviews");
  if (path === "/reviews" && method === "GET") return json(await db.listReviews(DB, url.searchParams.get("status") || ""));
  if ((m = path.match(/^\/reviews\/(\d+)\/photo$/)) && method === "GET") {
    const r = await db.reviewPhoto(DB, +m[1], { any: true });
    if (!r || !db.IMAGE_MIMES.includes(r.photo_mime)) return json({ error: "No photo" }, 404);
    return new Response(Uint8Array.from(atob(r.photo), (c) => c.charCodeAt(0)), { headers: { "content-type": r.photo_mime, "cache-control": "private, no-store" } });
  }
  if ((m = path.match(/^\/reviews\/(\d+)$/)) && method === "PATCH") {
    await db.setReviewStatus(DB, +m[1], body.status);
    await log("review.status", `#${m[1]} → ${body.status}`);
    return json({ ok: true });
  }

  // --- connected apps (MCP / Claude) ---
  if (path === "/apps" && method === "GET") {
    const { results } = await DB.prepare(
      `SELECT t.id, c.name, t.created_at, t.last_used FROM oauth_tokens t LEFT JOIN oauth_clients c ON c.client_id = t.client_id
       WHERE t.user_id = ? AND (t.refresh_expires_at > ? OR t.expires_at > ?) ORDER BY t.id DESC`
    ).bind(user.id, Date.now(), Date.now()).all();
    return json(results);
  }
  if ((m = path.match(/^\/apps\/(\d+)$/)) && method === "DELETE") {
    await DB.prepare(`DELETE FROM oauth_tokens WHERE id = ? AND user_id = ?`).bind(+m[1], user.id).run();
    await log("app.revoked", m[1]);
    return json({ ok: true });
  }

  // --- team (owner only) ---
  if (path === "/roles" && method === "GET") return json({ roles: ROLES, perms: PERMS });
  if (path === "/users" && method === "GET") {
    need("team");
    const { results } = await DB.prepare(`SELECT id, email, name, role, totp_enabled, must_change, last_login, locked_until, created_at FROM users ORDER BY id`).all();
    return json(results);
  }
  if (path === "/users" && method === "POST") {
    need("team");
    const u = await auth.createUser(DB, { email: body.email, name: body.name, password: body.password, role: body.role, mustChange: true });
    await log("user.created", `${u.email} (${u.role})`);
    return json(u);
  }
  if ((m = path.match(/^\/users\/(\d+)$/)) && method === "PATCH") {
    need("team");
    if (+m[1] === user.id) throw new HttpError(400, "You can't change your own role");
    if (!ROLES[body.role] || ROLES[body.role].legacy) throw new HttpError(400, "Unknown role");
    const target = await DB.prepare(`SELECT email, role FROM users WHERE id = ?`).bind(+m[1]).first();
    if (!target) throw new HttpError(404, "User not found");
    // A role change signs the person out everywhere, so the new permissions apply at once (and 2FA is asked if needed).
    await DB.batch([
      DB.prepare(`UPDATE users SET role = ? WHERE id = ?`).bind(body.role, +m[1]),
      DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(+m[1]),
      DB.prepare(`DELETE FROM oauth_tokens WHERE user_id = ?`).bind(+m[1]),
    ]);
    await log("user.role", `${target.email}: ${roleLabel(target.role)} → ${roleLabel(body.role)}`);
    return json({ ok: true });
  }
  if ((m = path.match(/^\/users\/(\d+)$/)) && method === "DELETE") {
    need("team");
    if (+m[1] === user.id) throw new HttpError(400, "You can't remove your own account");
    const target = await DB.prepare(`SELECT email FROM users WHERE id = ?`).bind(+m[1]).first();
    // Every way in goes with the account: browser and app sessions, connected apps (Claude), half-done sign-ins.
    await DB.batch([
      DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(+m[1]),
      DB.prepare(`DELETE FROM oauth_tokens WHERE user_id = ?`).bind(+m[1]),
      DB.prepare(`DELETE FROM oauth_codes WHERE user_id = ?`).bind(+m[1]),
      DB.prepare(`DELETE FROM login_challenges WHERE user_id = ?`).bind(+m[1]),
      DB.prepare(`DELETE FROM users WHERE id = ?`).bind(+m[1]),
    ]);
    await log("user.deleted", target?.email || m[1]);
    return json({ ok: true });
  }
  if ((m = path.match(/^\/users\/(\d+)\/reset$/)) && method === "POST") {
    need("team");
    const problem = auth.passwordProblem(body.password);
    if (problem) throw new HttpError(400, problem);
    await DB.batch([
      DB.prepare(`UPDATE users SET pass_hash = ?, must_change = 1, failed_count = 0, locked_until = NULL, totp_enabled = 0, totp_secret = NULL, recovery = NULL WHERE id = ?`).bind(await auth.hashPassword(body.password), +m[1]),
      // A reset is often for a lost phone or a leaked password: connected apps (Claude) lose access too.
      DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(+m[1]),
      DB.prepare(`DELETE FROM oauth_tokens WHERE user_id = ?`).bind(+m[1]),
      DB.prepare(`DELETE FROM oauth_codes WHERE user_id = ?`).bind(+m[1]),
      DB.prepare(`DELETE FROM login_challenges WHERE user_id = ?`).bind(+m[1]),
    ]);
    await log("user.reset", m[1]);
    return json({ ok: true });
  }

  // --- audit log (owner only) ---
  if (path === "/audit" && method === "GET") {
    need("audit");
    const qp = Object.fromEntries(url.searchParams);
    return json({ ...(await auditSearch(DB, qp)), kinds: Object.keys(LOG_KINDS) });
  }

  // --- bulk product changes: preview → apply → undo (src/ops4.js) ---
  if (path === "/products-bulk" && method === "POST") {
    need("products");
    if (body.action === "archive") need("delete");
    if (body.preview) return json({ rows: await bulkPlan(DB, body), actions: BULK_ACTIONS });
    const r = await bulkApply(DB, body, user.email);
    NAV.at = 0;
    await log("bulk.applied", `${BULK_ACTIONS[body.action]}${body.value ? ` (${String(body.value).slice(0, 20)})` : ""}: ${r.changed} product${r.changed > 1 ? "s" : ""}`);
    return json(r);
  }
  if (path === "/products-bulk" && method === "GET") { need("products"); return json({ history: await bulkHistory(DB), actions: BULK_ACTIONS }); }
  if ((m = path.match(/^\/products-bulk\/(\d+)\/undo$/)) && method === "POST") {
    need("products");
    const r = await bulkUndo(DB, +m[1], user.email);
    NAV.at = 0;
    await log("bulk.undone", `change ${m[1]}: ${r.restored} restored${r.kept.length ? `, ${r.kept.length} kept (edited since)` : ""}`);
    return json(r);
  }

  // --- CSV import: dry run, then import (src/importer.js) ---
  if (path === "/import/products" && method === "POST") {
    need("products");
    if (!body.apply) return json(await importPlan(DB, body.csv));
    const r = await importApply(DB, body.csv, user.email);
    NAV.at = 0;
    await log("import.applied", `${r.created} new, ${r.updated} updated${r.conflicts.length ? `, ${r.conflicts.length} skipped (edited meanwhile)` : ""}`);
    return json(r);
  }

  // --- Media library and photo storage (src/media.js) ---
  if (path.startsWith("/media")) need("products");
  if (path === "/media" && method === "GET") return json(await media.library(env, Object.fromEntries(url.searchParams)));
  if ((m = path.match(/^\/media\/(\d+)$/)) && method === "DELETE") {
    await media.deletePhoto(env, +m[1]);
    await log("media.deleted", `photo ${m[1]}`);
    return json({ ok: true });
  }
  if (path === "/media/move" && method === "POST") {
    const r = await media.moveToR2(env, 15);
    if (r.moved) await log("media.moved", `${r.moved} photo${r.moved > 1 ? "s" : ""} to R2, ${r.left} left`);
    return json(r);
  }
  if (path === "/media/cleanup" && method === "POST") {
    const r = await media.cleanup(env);
    await log("media.cleanup", `${r.rows} unused photo${r.rows === 1 ? "" : "s"}, ${r.files} R2 file${r.files === 1 ? "" : "s"}`);
    return json(r);
  }

  // --- CSV exports (orders need « orders »; products and stock need « products »; costs only with « costs ») ---
  if ((m = path.match(/^\/export\/(orders|products|stock)\.csv$/)) && method === "GET") {
    need(m[1] === "orders" ? "orders" : "products");
    const { name, csv } = await exportCsv(DB, m[1], { from: url.searchParams.get("from"), to: url.searchParams.get("to"), costs: can(user, "costs") });
    await log("export.csv", name);
    return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
  }

  // --- reports ---
  if (path === "/reports" && method === "GET") {
    need("orders");
    return json(await report(DB, { from: url.searchParams.get("from"), to: url.searchParams.get("to"), costs: can(user, "costs") }));
  }

  // --- Telegram alerts: which kinds are sent ---
  if (path === "/alert-kinds" && method === "GET") { need("commerce"); const st = await db.getSettings(DB); return json({ kinds: ALERT_KINDS, off: String(st.alerts_off || "").split(",").filter(Boolean) }); }
  if (path === "/alert-kinds" && method === "PUT") {
    need("commerce");
    const off = (Array.isArray(body.off) ? body.off : []).filter((k) => ALERT_KINDS[k]);
    await db.saveSettings(DB, { alerts_off: off.join(",") });
    siteCache.at = 0;
    await log("alerts.updated", off.length ? `off: ${off.join(", ")}` : "all on");
    return json({ off });
  }

  throw new HttpError(404, "Not found");
}
