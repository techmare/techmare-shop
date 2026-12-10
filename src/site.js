// Storefront content the owner edits in Backoffice → Storefront: homepage sections, hero, promo banner,
// featured products, brand order, social links, WhatsApp hours and the authenticity line for new gear.
// Everything lives in the existing `settings` table (key/value), so no new table and no migration.

import { readNotes } from "./content.js";

// Homepage and page text: edited as a draft, then published (Backoffice → Storefront → Homepage / Pages).
export const SITE_KEYS = [
  "site_announce", "site_hero_title", "site_hero_text", "site_hero_product",
  "site_featured", "site_sections", "site_brands",
  "site_promo_on", "site_promo_title", "site_promo_text", "site_promo_cta", "site_promo_url", "site_promo_product", "site_promo_from", "site_promo_to",
  "site_instagram", "site_tiktok", "site_new_note",
  "site_founder_quote", "site_founder_text", "site_founder_short",
  "site_about_title", "site_about_intro", "site_about_offer",
];
// The rules customers read (Settings → Commerce): saved at once, used by every page that mentions them.
export const COMMERCE_KEYS = ["site_warranty_new", "site_warranty_used", "com_delay", "com_returns", "com_warranty_excl", "com_warranty_remedy", "site_wa_hours"];

// Starting text, used until the owner writes their own (this is what the store said before it was editable).
export const DEFAULTS = {
  site_founder_quote: "J'ai voulu créer la boutique de matériel que j'aurais aimé trouver.",
  site_founder_text: "TECHMARE a été fondée à Casablanca par un jeune entrepreneur. Il voulait acheter du matériel autrement : savoir exactement ce qu'on reçoit, comprendre ce qu'on achète, et parler à quelqu'un qui connaît le sujet.\n\nC'est la boutique qu'il a construite : l'état réel de chaque occasion, des réponses techniques précises, et un essai avant de payer.",
  site_founder_short: "Fondée par un jeune entrepreneur qui voulait savoir exactement ce qu'il achetait. D'où l'état réel de chaque occasion, des réponses techniques précises et l'essai avant de payer.",
  site_about_title: "Du matériel photo & vidéo, sans prise de risque.",
  site_about_intro: "TECHMARE est une boutique 100 % en ligne de matériel photo et vidéo au Maroc. Notre idée est simple : vous permettre d'acheter un appareil, neuf ou d'occasion, sans vous déplacer et sans mauvaise surprise.",
  site_about_offer: "Boîtiers, objectifs, matériel vidéo et accessoires, neufs et d'occasion. Nous vendons uniquement du matériel : pas de prestation de tournage ou de photo.",
  com_returns: "Vous testez le matériel devant le livreur avant de payer : s'il ne vous convient pas, vous refusez le colis. Une fois le colis accepté et payé, nous ne reprenons pas l'article. En cas de panne ensuite, la garantie s'applique.",
  com_warranty_excl: "Les chutes, chocs et casses.\nL'eau, l'humidité, le sable et l'oxydation.\nUn appareil ouvert ou réparé par quelqu'un d'autre.\nL'usure normale et les marques esthétiques déjà signalées dans l'annonce.",
};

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

const LIMITS = { site_hero_text: 240, site_promo_text: 240, site_announce: 140, site_founder_quote: 160, site_founder_text: 900, site_founder_short: 300, site_about_title: 90, site_about_intro: 500, site_about_offer: 500, com_returns: 600, com_warranty_excl: 800, com_warranty_remedy: 600, com_delay: 30 };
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
export function cleanSite(body, keys = SITE_KEYS) {
  const out = {};
  for (const k of keys) {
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
    else if (k === "com_warranty_excl") v = String(v || "").replace(/\r/g, "").split("\n").map((x) => x.trim().slice(0, 160)).filter(Boolean).slice(0, 10).join("\n");
    else if (k === "site_promo_url") { v = String(v || "").trim(); if (v && !/^\/[^/]/.test(v) && !/^https:\/\//.test(v)) v = ""; }
    else v = String(v ?? "").replace(/\r/g, "").trim().slice(0, LIMITS[k] || 120);
    if (k === "site_announce" && !v) v = "none"; // emptied on purpose = no announcement bar
    out[k] = v;
  }
  return out;
}

// Settings row → what the storefront uses. `env` gives the defaults that already exist (WARRANTY_USED_MONTHS, DELIVERY_DELAY…).
const text = (st, k) => (st[k] ? String(st[k]) : DEFAULTS[k] || "");
export function readSite(st, env, { preview = false } = {}) {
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
    heroText: st.site_hero_text || `Neuf et occasion vérifiée, livré partout au Maroc en ${env.DELIVERY_DELAY || "24 à 48 h"}. Vous payez à la livraison, après avoir essayé.`,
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
    founder: { quote: text(st, "site_founder_quote"), text: text(st, "site_founder_text"), short: text(st, "site_founder_short") },
    about: { title: text(st, "site_about_title"), intro: text(st, "site_about_intro"), offer: text(st, "site_about_offer") },
    returns: text(st, "com_returns"),
    warrantyExcl: text(st, "com_warranty_excl").split("\n").filter(Boolean),
    // What a valid warranty claim gives the customer (repair, replacement, refund, transport costs). Empty until the
    // owner writes it: pages then keep the neutral sentence below and promise nothing.
    warrantyRemedy: String(st.com_warranty_remedy || "").trim(),
    delay: st.com_delay || env.DELIVERY_DELAY || "24 à 48 h",
    notes: readNotes(st, { preview }),
    alertsOff: String(st.alerts_off || "").split(",").filter(Boolean),
  };
}

export function commerceForm(st, env) {
  const s = readSite(st, env);
  return { site_warranty_new: String(s.warrantyNew), site_warranty_used: String(s.warrantyUsed), com_delay: s.delay, com_returns: s.returns, com_warranty_excl: s.warrantyExcl.join("\n"), com_warranty_remedy: s.warrantyRemedy, site_wa_hours: st.site_wa_hours || "" };
}

// Warranty helpers: every page uses these, so the wording can never disagree.
const site = (env) => env.SITE || readSite({}, env);
export const warrantyOf = (env, p) => (p && p.condition === "occasion" ? site(env).warrantyUsed : site(env).warrantyNew);
export const warrantyUsed = (env) => site(env).warrantyUsed;
export const warrantyNew = (env) => site(env).warrantyNew;
// The answer to "what happens if it breaks": the owner's text when set, otherwise a neutral sentence.
export const REMEDY_PENDING = "On examine le problème et on vous répond avec la solution prévue par la garantie.";
export const warrantyRemedy = (env) => site(env).warrantyRemedy || REMEDY_PENDING;
// "12 mois sur le neuf et l'occasion" or "12 mois sur le neuf, 6 mois sur l'occasion".
export function warrantySummary(env) {
  const n = warrantyNew(env), u = warrantyUsed(env);
  return n === u ? `${n} mois sur le neuf et l'occasion` : `${n} mois sur le neuf, ${u} mois sur l'occasion`;
}

// Values for the backoffice form: what the store shows right now, so saving untouched fields changes nothing.
export function siteForm(st, env) {
  const s = readSite(st, env);
  const f = Object.fromEntries(SITE_KEYS.map((k) => [k, st[k] || DEFAULTS[k] || ""]));
  return { ...f, site_announce: s.announce, site_hero_title: s.heroTitle, site_hero_text: s.heroText, site_sections: s.sections.join(","), site_instagram: s.instagram, site_tiktok: s.tiktok };
}
