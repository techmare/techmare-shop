import * as db from "./db.js";
import * as views from "./views.js";
import { checkPassword, sessionCookie, logoutCookie, isAdmin } from "./auth.js";
import { notifyNewOrder } from "./notify.js";

const html = (body, status = 200, headers = {}) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", ...headers } });
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const redirect = (to, headers = {}) => new Response(null, { status: 303, headers: { location: to, ...headers } });

export default {
  async fetch(request, env, ctx) {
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
        return html(views.homePage(env, await db.listProducts(env.DB, filters), filters));
      }

      let m;
      if ((m = path.match(/^\/p\/([a-z0-9-]+)$/)) && method === "GET") {
        const p = await db.getProduct(env.DB, { slug: m[1] });
        if (!p || !p.active) return views.messagePage(env, "Produit introuvable", "Ce produit n'existe pas ou n'est plus en ligne.", 404);
        return html(views.productPage(env, p, url.origin));
      }

      if ((m = path.match(/^\/img\/(\d+)$/)) && method === "GET") {
        const img = await db.getImage(env.DB, +m[1]);
        if (!img) return new Response("Not found", { status: 404 });
        const bytes = Uint8Array.from(atob(img.data), (c) => c.charCodeAt(0));
        return new Response(bytes, {
          headers: { "content-type": img.mime, "cache-control": "public, max-age=31536000, immutable" },
        });
      }

      if (path === "/commande" && method === "POST") return placeOrder(request, env, ctx, url);

      if ((m = path.match(/^\/merci\/(TM-[A-Z0-9]+)$/)) && method === "GET") {
        const order = await db.getOrder(env.DB, m[1]);
        if (!order) return views.messagePage(env, "Commande introuvable", "Vérifiez le lien ou contactez-nous sur WhatsApp.", 404);
        return html(views.thanksPage(env, order));
      }

      if (path === "/robots.txt") return new Response("User-agent: *\nDisallow: /admin\nDisallow: /api\n");

      // ---------- Admin ----------
      if (path === "/admin" && method === "GET") {
        return html((await isAdmin(request, env)) ? views.adminPage(env) : views.loginPage(env));
      }
      if (path === "/admin/login" && method === "POST") {
        const form = await request.formData();
        if (await checkPassword(env, form.get("password"))) return redirect("/admin", { "set-cookie": await sessionCookie(env) });
        return html(views.loginPage(env, "Mot de passe incorrect"), 401);
      }
      if (path === "/admin/logout" && method === "POST") return redirect("/", { "set-cookie": logoutCookie });

      if (path.startsWith("/api/admin/")) {
        if (!(await isAdmin(request, env))) return json({ error: "Non connecté" }, 401);
        return adminApi(request, env, path.slice("/api/admin".length), method);
      }

      return env.ASSETS.fetch(request);
    } catch (e) {
      console.error(e);
      if (path.startsWith("/api/")) return json({ error: e.message }, 400);
      return views.messagePage(env, "Oups", "Une erreur est survenue. Réessayez ou contactez-nous sur WhatsApp.", 500);
    }
  },
};

async function placeOrder(request, env, ctx, url) {
  const f = await request.formData();
  const get = (k, max) => String(f.get(k) || "").trim().slice(0, max);
  if (get("website", 100)) return redirect("/"); // spam bot filled the hidden field
  const p = await db.getProduct(env.DB, { id: +f.get("product_id") });
  if (!p || !p.active) return views.messagePage(env, "Produit introuvable", "Ce produit n'est plus disponible.", 404);

  const form = {
    name: get("name", 80),
    phone: get("phone", 20),
    city: get("city", 60),
    address: get("address", 200),
    note: get("note", 300),
  };
  const digits = form.phone.replace(/\D/g, "");
  const validPhone = /^0[5-7]\d{8}$/.test(digits) || /^212[5-7]\d{8}$/.test(digits);
  if (!form.name || !form.city || !validPhone) {
    return html(views.productPage(env, p, url.origin, "Vérifiez votre nom, ville et numéro de téléphone (ex : 06 12 34 56 78)."), 400);
  }
  const ref = await db.createOrder(env.DB, p, form);
  if (!ref) return views.messagePage(env, "Article déjà vendu", "Désolé, quelqu'un vient de le commander. Écrivez-nous sur WhatsApp.", 409);
  const order = await db.getOrder(env.DB, ref);
  ctx.waitUntil(notifyNewOrder(env, order, url.origin));
  return redirect(`/merci/${ref}`);
}

async function adminApi(request, env, path, method) {
  let m;
  if (path === "/products" && method === "GET") return json(await db.listProducts(env.DB, { all: true }));
  if (path === "/products" && method === "POST") return json(await db.createProduct(env.DB, await request.json()));
  if ((m = path.match(/^\/products\/(\d+)$/))) {
    const id = +m[1];
    if (method === "GET") return json(await db.getProduct(env.DB, { id }));
    if (method === "PUT") return json(await db.updateProduct(env.DB, id, await request.json()));
    if (method === "DELETE") { await db.deleteProduct(env.DB, id); return json({ ok: true }); }
  }
  if (path === "/orders" && method === "GET") return json(await db.listOrders(env.DB));
  if ((m = path.match(/^\/orders\/(\d+)$/)) && method === "PATCH") {
    const { status } = await request.json();
    await db.setOrderStatus(env.DB, +m[1], status);
    return json({ ok: true });
  }
  return json({ error: "Not found" }, 404);
}
