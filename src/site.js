// Storefront content the owner edits in Backoffice → Storefront: homepage sections, hero, promo banner,
// featured products, brand order, social links, WhatsApp hours and the authenticity line for new gear.
// Everything lives in the existing `settings` table (key/value), so no new table and no migration.

export const SITE_KEYS = [
  "site_announce", "site_hero_title", "site_hero_text", "site_hero_product",
  "site_featured", "site_sections", "site_brands",
  "site_promo_on", "site_promo_title", "site_promo_text", "site_promo_cta", "site_promo_url", "site_promo_product", "site_promo_from", "site_promo_to",
  "site_instagram", "site_tiktok", "site_wa_hours", "site_new_note", "site_warranty_new", "site_warranty_used",
];

// Homepage sections the owner can show, hide and reorder. Hero, header and footer are always there.
export const SECTIONS = {
  categories: "Shop by category",
  best: "Best sellers / featured products",
  used: "Used equipment",
  new: "New arrivals",
  promo: "Promotional banner",
  brands: "Shop by brand",
  trust: "Why buy here (benefits + comparison)",
  guides: "Buying guides",
  reviews: "Customer reviews and photos (show once there are enough)",
  faq: "FAQ (4 questions)",
};
export const DEFAULT_ORDER = ["categories", "best", "used", "new", "promo", "brands", "trust", "guides", "reviews", "faq"];

const LIMITS = { site_hero_text: 240, site_promo_text: 240, site_announce: 140 };
const int = (v) => (/^\d+$/.test(String(v ?? "").trim()) ? +String(v).trim() : null);
const ids = (v) => String(v || "").split(",").map((x) => int(x)).filter((x) => x && x > 0).slice(0, 24);
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");

// A link must be a real profile: a bare "https://www.instagram.com/" is treated as not set (the icon is then hidden).
export function profileUrl(v, host) {
  const s = String(v || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" || !u.hostname.endsWith(host)) return "";
    if (u.pathname.replace(/\/+$/, "") === "") return "";
    return u.href;
  } catch { return ""; }
}

// Cleans what the backoffice sends before saving it.
export function cleanSite(body) {
  const out = {};
  for (const k of SITE_KEYS) {
    if (!(k in body)) continue;
    let v = body[k];
    if (k === "site_featured") v = ids(Array.isArray(v) ? v.join(",") : v).join(",");
    else if (k === "site_sections") v = String(v || "").split(",").filter((s) => SECTIONS[s]).filter((s, i, a) => a.indexOf(s) === i).join(",") || "none";
    else if (k === "site_brands") v = String(v || "").split(/[,\n]/).map((s) => s.trim()).filter(Boolean).slice(0, 30).join(",");
    else if (k === "site_hero_product" || k === "site_promo_product") v = int(v) ? String(int(v)) : "";
    else if (k === "site_warranty_new" || k === "site_warranty_used") v = int(v) && int(v) <= 60 ? String(int(v)) : "";
    else if (k === "site_promo_on") v = v === true || v === "on" || v === "1" ? "1" : "";
    else if (k === "site_promo_from" || k === "site_promo_to") v = day(v);
    else if (k === "site_instagram") v = profileUrl(v, "instagram.com");
    else if (k === "site_tiktok") v = profileUrl(v, "tiktok.com");
    else if (k === "site_promo_url") { v = String(v || "").trim(); if (v && !/^\/[^/]/.test(v) && !/^https:\/\//.test(v)) v = ""; }
    else v = String(v ?? "").replace(/\r/g, "").trim().slice(0, LIMITS[k] || 120);
    if (k === "site_announce" && !v) v = "none"; // emptied on purpose = no announcement bar
    out[k] = v;
  }
  return out;
}

// Settings row → what the storefront uses. `env` gives the defaults that already exist (WARRANTY_USED_MONTHS, DELIVERY_DELAY…).
export function readSite(st, env) {
  const order = st.site_sections === "none" ? [] : st.site_sections ? st.site_sections.split(",").filter((s) => SECTIONS[s]) : DEFAULT_ORDER;
  const today = new Date().toISOString().slice(0, 10);
  const from = day(st.site_promo_from), to = day(st.site_promo_to);
  const promo = {
    on: st.site_promo_on === "1" && !!st.site_promo_title && (!from || from <= today) && (!to || to >= today),
    title: st.site_promo_title || "", text: st.site_promo_text || "", cta: st.site_promo_cta || "", url: st.site_promo_url || "",
    product: int(st.site_promo_product), from, to,
  };
  return {
    // Default announcement = facts the store already promises everywhere (COD, delivery, test before paying).
    announce: st.site_announce === "none" ? "" : st.site_announce || `Livraison partout au Maroc · Paiement à la livraison · Testez avant de payer`,
    heroTitle: st.site_hero_title || "Matériel photo et vidéo, testé avant de payer.",
    heroText: st.site_hero_text || `Neuf et occasion vérifiée, livré partout au Maroc en ${env.DELIVERY_DELAY || "24 à 72 h"}. Vous payez à la livraison, après avoir essayé.`,
    heroProduct: int(st.site_hero_product),
    featured: ids(st.site_featured),
    sections: order,
    brands: String(st.site_brands || "").split(",").map((s) => s.trim()).filter(Boolean),
    promo,
    instagram: profileUrl(st.site_instagram, "instagram.com") || profileUrl(env.INSTAGRAM_URL, "instagram.com"),
    tiktok: profileUrl(st.site_tiktok, "tiktok.com") || profileUrl(env.TIKTOK_URL, "tiktok.com"),
    waHours: st.site_wa_hours || "",
    newNote: st.site_new_note || "",
    // The one warranty setting (Backoffice → Storefront). Default: WARRANTY_USED_MONTHS from wrangler.jsonc for both.
    warrantyNew: int(st.site_warranty_new) || int(env.WARRANTY_NEW_MONTHS) || int(env.WARRANTY_USED_MONTHS) || 12,
    warrantyUsed: int(st.site_warranty_used) || int(env.WARRANTY_USED_MONTHS) || 12,
  };
}

// Warranty helpers: every page uses these, so the wording can never disagree.
const site = (env) => env.SITE || readSite({}, env);
export const warrantyOf = (env, p) => (p && p.condition === "occasion" ? site(env).warrantyUsed : site(env).warrantyNew);
export const warrantyUsed = (env) => site(env).warrantyUsed;
export const warrantyNew = (env) => site(env).warrantyNew;
// "12 mois sur le neuf et l'occasion" or "12 mois sur le neuf, 6 mois sur l'occasion".
export function warrantySummary(env) {
  const n = warrantyNew(env), u = warrantyUsed(env);
  return n === u ? `${n} mois sur le neuf et l'occasion` : `${n} mois sur le neuf, ${u} mois sur l'occasion`;
}

// Values for the backoffice form: what the store shows right now, so saving untouched fields changes nothing.
export function siteForm(st, env) {
  const s = readSite(st, env);
  const f = Object.fromEntries(SITE_KEYS.map((k) => [k, st[k] ?? ""]));
  return { ...f, site_warranty_new: String(s.warrantyNew), site_warranty_used: String(s.warrantyUsed), site_announce: s.announce, site_hero_title: s.heroTitle, site_hero_text: s.heroText, site_sections: s.sections.join(","), site_instagram: s.instagram, site_tiktok: s.tiktok };
}
