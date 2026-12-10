import { POPULAR } from "./search.js";
import { permsOf, roleLabel, needs2fa } from "./roles.js";
import { warrantyOf, warrantyUsed, warrantyNew, warrantySummary } from "./site.js";
import { CATEGORIES, CONDITIONS, SORTS, PRICE_RANGES, GRADES } from "./db.js";
import { FAMILIES, TYPES, MOUNTS, SENSORS, enrich, familyUrl, typeUrl, mountLine, fullTitle, brandSlug, needsPhotos, shownCover } from "./catalog.js";
import { CHECKLISTS, RESULTS, inspectionFor, invRef } from "./inspection.js";
import { fmt } from "./notify.js";
import { faqItems, faqId, flatFee, deliveryShort } from "./policy.js";
import CSS from "../public/style.css";
import STORE_CSS from "../public/store.css";

// Storefront CSS is one file whose name carries a fingerprint of its content (/s/<hash>.css): phones and the edge
// keep it for a year, and any change to the CSS gives it a new name, so nobody ever gets a stale copy.
export { CSS };
let h = 0x811c9dc5; // FNV-1a, 32 bits: enough to tell versions apart
for (let k = 0; k < CSS.length; k++) { h ^= CSS.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0; }
export const CSS_HASH = h.toString(36);
export const CSS_URL = `/s/${CSS_HASH}.css`;
// The storefront's own stylesheet ("Le Comptoir", Dec 2026), fingerprinted the same way. The backoffice keeps CSS above.
export { STORE_CSS };
let h2 = 0x811c9dc5;
for (let k = 0; k < STORE_CSS.length; k++) { h2 ^= STORE_CSS.charCodeAt(k); h2 = Math.imul(h2, 0x01000193) >>> 0; }
export const STORE_CSS_URL = `/s/${h2.toString(36)}.css`;

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// The founder's quote (Backoffice → Pages), with the last two words kept together so no word sits alone on a line.
const quoteHtml = (env) => esc(env.SITE?.founder?.quote || "").replace(/ (\S+)$/, "&nbsp;$1");

const prettyPhone = (intl) => {
  const d = String(intl || "").replace(/^212/, "0");
  return d.replace(/(\d{2})(?=\d)/g, "$1 ").trim();
};

const ICONS = {
  swap: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>`,
  heart: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7.1 4.5c2 0 3.4 1.1 4.9 2.9 1.5-1.8 2.9-2.9 4.9-2.9 3.5 0 5.7 3.4 4.4 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z"/></svg>`,
  cam_audio: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/></svg>`,
  cam_eclairage: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="11" rx="2"/><path d="M8 8h8M8 11h8M12 15v6M9 21h6"/></svg>`,
  cam_boitier: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>`,
  cam_objectif: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M6 8h12M6 16h12M9 11h6"/></svg>`,
  cam_video: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="13" height="10" rx="2"/><path d="m16 11 5-3v8l-5-3"/></svg>`,
  cam_accessoire: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="5" width="10" height="15" rx="2"/><path d="M10 2h4v3h-4zM10 10h4"/></svg>`,
  home: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/></svg>`,
  menu: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>`,
  cam_support: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="2.5" width="8" height="5" rx="1.2"/><path d="M12 7.5v5M12 12.5 6 21M12 12.5l6 8.5M12 12.5V21"/></svg>`,
  cam_occasion: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.6-4.5M4 4v3h3M4 13a8 8 0 0 0 14.6 4.5M20 20v-3h-3"/><path d="m9 12 2 2 4-4"/></svg>`,
  cam_systeme: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2"/></svg>`,
  close: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  chev: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`,
  search: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  grid: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></svg>`,
  sliders: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>`,
  bag: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>`,
  whatsapp: `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.2-.2-.5-.3Z"/></svg>`,
  tiktok: `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M16.6 2h-3.3v13.3a2.9 2.9 0 1 1-2.9-2.9c.3 0 .6 0 .9.1V9.1a6.3 6.3 0 1 0 5.3 6.2V8.6a8 8 0 0 0 4.7 1.5V6.8a4.7 4.7 0 0 1-4.7-4.8Z"/></svg>`,
  instagram: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>`,
  check: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>`,
  truck: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></svg>`,
  compare: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="7" height="14" rx="1.5"/><rect x="14" y="5" width="7" height="14" rx="1.5"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>`,
  cash: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9.5v5M18 9.5v5"/></svg>`,
  star: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7L12 3Z"/></svg>`,
  eye: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>`,
};

export function stars(rating, size = 16) {
  const r = Math.round(rating * 2) / 2;
  let out = "";
  for (let i = 1; i <= 5; i++) {
    const fill = r >= i ? "full" : r >= i - 0.5 ? "half" : "empty";
    out += `<svg class="star ${fill}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8L12 2.8Z"/></svg>`;
  }
  return `<span class="stars" role="img" aria-label="${rating} sur 5">${out}</span>`;
}

function reviewCards(reviews) {
  return reviews
    .map(
      (r) => `<figure class="review">
    <div class="review-head">${stars(r.rating)}<span class="verified">✓ Achat vérifié</span></div>
    ${r.text ? `<blockquote>${esc(r.text)}</blockquote>` : ""}
    <figcaption><b>${esc(r.name)}</b>${r.city ? ` · ${esc(r.city)}` : ""} · ${esc(String(r.created_at).slice(0, 10).split("-").reverse().join("/"))}</figcaption>
  </figure>`
    )
    .join("");
}

export function reviewsSection(reviews, summary, { title = "Avis clients", more = false } = {}) {
  if (!summary.count) return "";
  return `<section class="reviews" aria-labelledby="avis-title">
  <div class="reviews-head">
    <h2 id="avis-title">${title}</h2>
    <div class="score">${stars(summary.avg, 18)}<b>${String(summary.avg).replace(".", ",")}</b><span>· ${summary.count} avis</span></div>
  </div>
  <div class="review-grid">${reviewCards(reviews)}</div>
  ${more ? `<a class="link" href="/avis">Voir tous les avis</a>` : ""}
</section>`;
}

// Short reassurance block shown on every product page.
function trustBlock(env, p) {
  const months = warrantyOf(env, p);
  return `<ul class="trust">
    <li>${ICONS.eye}<div><b>Testez avant de payer</b><span>Ouvrez et essayez le matériel devant le livreur. Vous payez seulement si tout vous convient.</span></div></li>
    <li>${ICONS.check}<div><b>Garantie ${esc(months)} mois</b><span>${p.condition === "occasion" ? "Testé et vérifié avant l'envoi." : "Matériel neuf, garanti à partir de la livraison."} <a href="/garantie">Détails</a></span></div></li>
    ${p.condition !== "occasion" && env.SITE?.newNote ? `<li>${ICONS.check}<div><b>Matériel neuf</b><span>${esc(env.SITE.newNote)}</span></div></li>` : ""}
    <li>${ICONS.truck}<div><b>Livraison ${esc(env.DELIVERY_DELAY || "24 à 48 h")}</b><span>Partout au Maroc, paiement à la réception. <a href="/livraison-retours">Livraison &amp; retours</a></span></div></li>
  </ul>`;
}

// "212780899022" → "07 80 89 90 22"
const waNum = (n) => { const d = String(n || "").replace(/\D/g, "").replace(/^212/, "0"); return d.length === 10 ? d.replace(/(\d{2})(?=\d)/g, "$1 ").trim() : d; };

export function layout(env, { title, description = "", image = "", body, url = "", noindex = false, jsonld = null, preload = "", lang = "fr", tabs = true }) {
  const shop = env.SHOP_NAME || "TECHMARE";
  const fullTitle = title ? `${title} — ${shop}` : `${shop} — Matériel photo & vidéo, neuf et occasion, au Maroc`;
  const desc = description || "TECHMARE, matériel photo et vidéo choisi avec soin : appareils, objectifs, son, lumière. Neuf et occasion contrôlée, paiement à la livraison.";
  const store = lang !== "en";
  const wa = `https://wa.me/${esc(env.WHATSAPP)}`;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(shop)}">
<meta property="og:locale" content="fr_MA">
${url ? `<meta property="og:url" content="${esc(url)}">\n<link rel="canonical" href="${esc(url)}">` : ""}
${image ? `<meta property="og:image" content="${esc(image)}">\n<meta name="twitter:card" content="summary_large_image">` : `<meta name="twitter:card" content="summary">`}
${preload}
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>` : ""}
<meta name="theme-color" content="#F2F0E9" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#1A1C1E" media="(prefers-color-scheme: dark)">
<meta name="color-scheme" content="light dark">
<link rel="stylesheet" href="${store ? STORE_CSS_URL : CSS_URL}">
${store ? `<link rel="preload" href="/fonts/archivo-latin-wdth-normal.woff2" as="font" type="font/woff2" crossorigin>` : `<link rel="preload" href="/fonts/inter-tight-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>`}
${noindex ? `<meta name="robots" content="noindex, nofollow">` : ""}
<link rel="icon" href="/favicon.svg?v=2" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2">
<link rel="manifest" href="/manifest.webmanifest">
${env.CF_BEACON_TOKEN && store ? `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${esc(JSON.stringify({ token: env.CF_BEACON_TOKEN }))}'></script>` : ""}
</head>
<body>
<header class="top">
  <a href="/" class="brand crop crop-sm" aria-label="TECHMARE, accueil"><span class="wordmark">TECHMARE<i aria-hidden="true"></i></span></a>
  ${!store ? `<a class="signout" href="/">View store</a>` : `<nav class="top-nav" aria-label="Navigation principale"><a href="/boutique">Matériel</a><a href="/occasion">Occasion</a><a href="/guides">Notes</a><a href="/aide">Aide</a></nav>
  <form class="top-search search" id="recherche" action="/" method="get" role="search"><label for="tq" class="annot">Rech.</label><input id="tq" type="search" name="q" aria-label="Rechercher un produit" placeholder="Un modèle, une marque, une monture" enterkeyhint="search" data-suggest autocomplete="off"></form>
  <a class="top-find" href="#recherche" aria-label="Rechercher"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path></svg></a>
  <a class="top-cart" href="/panier" aria-label="Panier"><span class="top-cart-l">Panier </span><span class="top-cart-n">(<span class="cart-count"><!--CARTN--></span>)</span></a>
  <a class="top-menu" href="#menu" aria-controls="menu">Menu</a>`}
</header>
${store ? "<!--DRAWER-->" : ""}
<main>${body}</main>
${!store ? "" : `<footer class="foot">
  <div class="foot-row">
    <div><a href="/" class="brand crop crop-sm" aria-label="TECHMARE, accueil"><span class="wordmark">TECHMARE<i aria-hidden="true"></i></span></a><p class="descriptor">Creative Equipment. Considered Expertise.</p></div>
    <nav class="foot-nav" aria-label="Pied de page">
      <div><p class="foot-h">Boutique</p><a href="/boutique">Matériel</a><a href="/neuf">Neuf</a><a href="/occasion">Occasion</a><a href="/guides">Notes</a></div>
      <div><p class="foot-h">Aide</p><a href="/aide">Aide &amp; contact</a><a href="/faq">Questions fréquentes</a><a href="/suivi">Suivre ma commande</a><a href="/livraison-retours">Livraison &amp; retours</a><a href="/garantie">Garantie</a></div>
      <div><p class="foot-h">TECHMARE</p><a href="/a-propos">À propos</a><a href="/vendre">Vendre mon matériel</a>${env.SITE?.instagram ? `<a href="${esc(env.SITE.instagram)}" target="_blank" rel="noopener">Instagram</a>` : ""}${env.SITE?.tiktok ? `<a href="${esc(env.SITE.tiktok)}" target="_blank" rel="noopener">TikTok</a>` : ""}</div>
      <div><p class="foot-h">Contact</p><a href="${wa}" target="_blank" rel="noopener">WhatsApp ${esc(waNum(env.WHATSAPP))}</a>${env.SITE?.waHours ? `<span class="foot-note">${esc(env.SITE.waHours)}</span>` : ""}<span class="foot-note">Paiement à la livraison, après essai.</span></div>
    </nav>
  </div>
</footer>`}
${!store ? "" : `<script src="/ui.js?v=17" defer></script>
<script src="/search.js?v=5" defer></script>`}
</body>
</html>`;
}

// ---------- Menu: desktop dropdowns + phone drawer, built from what's in stock ----------
// snap = { fam: { boitier: { n, types: {hybride: 3}, mounts: {"sony-e": 2}, best } }, occ, occFam: {}, deals, mounts: {} }
const cnt = (n) => `<span class="n">${n}</span>`;
export function navHtml(snap, { path = "/", wa = "", site = null } = {}) {
  const fams = Object.entries(FAMILIES).filter(([k]) => snap.fam[k]?.n);
  const here = (href) => path === href || path.startsWith(href + "/");
  const cur = (href) => (here(href) ? ` aria-current="page"` : "");
  const typeLinks = (k) => Object.keys(TYPES).filter((t) => snap.fam[k].types[t]).map((t) => `<a href="${typeUrl(t)}">${TYPES[t].label}${cnt(snap.fam[k].types[t])}</a>`).join("");
  const mountLinks = (k) => Object.entries(snap.fam[k].mounts).map(([m, n]) => `<a href="${k === "objectif" ? `/objectifs/${m}` : `/systeme/${m}`}">${MOUNTS[m].label}${cnt(n)}</a>`).join("");
  const order = (site?.brands || []).map((b) => b.toLowerCase());
  const rankOf = (b) => { const i = order.indexOf(b.toLowerCase()); return i < 0 ? 999 : i; };
  const brands = Object.entries(snap.brands || {}).sort((a, b) => rankOf(a[0]) - rankOf(b[0]) || b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
  const brandLinks = brands.map(([b, n]) => `<a href="/marque/${esc(brandSlug(b))}">${esc(b)}${cnt(n)}</a>`).join("");
  const sysLinks = Object.entries(snap.mounts).map(([m, n]) => `<a href="/systeme/${m}">${MOUNTS[m].label}${cnt(n)}</a>`).join("");
  const helpLinks = `<a href="/aide">Aide &amp; contact</a><a href="/suivi">Suivre ma commande</a><a href="/livraison-retours">Livraison &amp; retours</a><a href="/garantie">Garantie</a><a href="/faq">Questions fréquentes</a><a href="/vendre">Vendre mon matériel</a>`;
  // Collections: verified used gear, newest arrivals, best deals.
  const occPanel = `<div class="mn-panel"><div class="mn-cols">
    ${snap.occ ? `<div><b>Occasion vérifiée</b><a href="/occasion">Tout l'occasion${cnt(snap.occ)}</a>${Object.entries(snap.occFam).map(([k, n]) => `<a href="/occasion/${FAMILIES[k].slug}">${FAMILIES[k].label}${cnt(n)}</a>`).join("")}</div>` : ""}
    <div><b>Collections</b><a href="/nouveautes">Nouveautés</a>${snap.deals ? `<a href="/bonnes-affaires">Bonnes affaires${cnt(snap.deals)}</a>` : ""}${snap.occ ? `<a href="/occasion?sort=prix-asc">Occasions, prix croissant</a>` : ""}</div>
    <div><b>Confiance</b><a href="/garantie#etats">Nos états d'occasion</a><a href="/garantie">Garantie et tests</a></div>
  </div></div>`;
  const brandPanel = `<div class="mn-panel"><div class="mn-cols">
    ${sysLinks ? `<div><b>Par système</b>${sysLinks}<a href="/systeme">Tous les systèmes</a></div>` : ""}
    ${brandLinks ? `<div class="mn-brands"><b>Par marque</b>${brandLinks}</div>` : ""}
  </div></div>`;
  const helpPanel = `<div class="mn-panel mn-help"><div class="mn-cols">
    <div><b>Commande</b>${helpLinks}</div>
    <div><b>Contact</b><a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a><span class="mn-note">Réponse rapide, en français ou en darija.</span><a href="/a-propos">À propos</a></div>
  </div></div>`;
  // "Boutique": one mega menu with every family and its subcategories (one column each).
  const shopPanel = `<div class="mn-panel mn-shop"><div class="mn-cols">
    ${fams.map(([k, f]) => `<div><a class="mn-fam" href="${familyUrl(k)}">${f.label}${cnt(snap.fam[k].n)}</a>${typeLinks(k)}${k === "objectif" ? mountLinks(k) : ""}</div>`).join("")}
  </div><p class="mn-all"><a href="/boutique">Tout le matériel</a><a href="/neuf">Neuf</a>${snap.occ ? `<a href="/occasion">Occasion vérifiée</a>` : ""}<a href="/nouveautes">Nouveautés</a></p></div>`;
  const curAny = (...h) => h.map(cur).find(Boolean) || "";
  const intentLinks = `<a href="/pour/premier-appareil">Mon premier appareil</a><a href="/systeme">Un objectif pour mon boîtier</a><a href="/pour/video">Un setup vidéo</a>`;
  // Every family is one click away on wide screens; "Tout le matériel" opens the full map (subcategories, systems, brands).
  const SHORT = { support: "Supports" };
  const shopMap = shopPanel
    .replace('<p class="mn-all">', `<p class="mn-all">${intentLinks}`)
    .replace('</a><a href="/nouveautes">Nouveautés</a></p>', `</a><a href="/nouveautes">Nouveautés</a>${snap.deals ? `<a href="/bonnes-affaires">Bonnes affaires</a>` : ""}${sysLinks ? `<a href="/systeme">Par boîtier (monture)</a>` : ""}</p>`);
  const desktop = `<nav class="main-nav" aria-label="Catégories">
    <div class="mn-left">
      <div class="mn-item"><a class="mn-top mn-all-top" href="/boutique"${cur("/boutique")}>Tout le matériel</a>${shopMap}</div>
      ${fams.map(([k, f]) => `<div class="mn-item mn-fam-item"><a class="mn-top" href="${familyUrl(k)}"${cur(familyUrl(k))}>${esc(SHORT[k] || f.label)}${cnt(snap.fam[k].n)}</a></div>`).join("")}
      ${snap.occ ? `<div class="mn-item"><a class="mn-top mn-occ" href="/occasion"${cur("/occasion")}>Occasion${cnt(snap.occ)}</a>${occPanel}</div>` : ""}
      ${brandLinks || sysLinks ? `<div class="mn-item mn-brand-item"><a class="mn-top" href="/systeme"${curAny("/systeme", "/marque")}>Marques</a>${brandPanel}</div>` : ""}
    </div>
    <div class="mn-right">
      <div class="mn-item"><a class="mn-top" href="/guides"${cur("/guides")}>Notes &amp; guides</a></div>
      <div class="mn-item"><a class="mn-top" href="/aide"${curAny("/aide", "/faq", "/suivi", "/livraison-retours", "/garantie", "/vendre")}>Aide</a>${helpPanel}</div>
    </div>
  </nav>`;
  const drawer = `<div class="drawer" id="menu">
  <a class="drawer-bg" href="#" tabindex="-1" aria-hidden="true" data-close></a>
  <div class="drawer-panel" role="dialog" aria-modal="true" aria-label="Menu">
    <div class="drawer-head"><b>Menu</b><a class="drawer-x" href="#" data-close aria-label="Fermer le menu">${ICONS.close}</a></div>
    <nav class="dl-quick" aria-label="Collections">
      ${snap.occ ? `<a class="occ${here("/occasion") ? " on" : ""}" href="/occasion">Occasions${cnt(snap.occ)}</a>` : ""}
      <a href="/neuf"${here("/neuf") ? ' class="on"' : ""}>Neuf</a>
      ${snap.deals ? `<a href="/bonnes-affaires"${here("/bonnes-affaires") ? ' class="on"' : ""}>Bonnes affaires${cnt(snap.deals)}</a>` : ""}
      <a href="/nouveautes"${here("/nouveautes") ? ' class="on"' : ""}>Nouveautés</a>
    </nav>
    <div class="drawer-list">
      <p class="dl-label">Je cherche…</p>
      <a class="dl-row" href="/pour/premier-appareil">Mon premier appareil</a>
      <a class="dl-row" href="/systeme">Un objectif pour mon boîtier</a>
      <a class="dl-row" href="/pour/video">Un setup vidéo</a>
      <p class="dl-label">Matériel</p>
      ${fams.map(([k, f]) => `<details class="dl-fam fam"${here(familyUrl(k)) ? " open" : ""}><summary${here(familyUrl(k)) ? ' class="on"' : ""}>${f.label}${cnt(snap.fam[k].n)}</summary>
        <div class="dl-sub"><a href="${familyUrl(k)}"><b>Tout voir</b>${cnt(snap.fam[k].n)}</a>${typeLinks(k)}${k === "objectif" ? mountLinks(k) : ""}</div></details>`).join("")}
      <p class="dl-label">Explorer</p>
      ${sysLinks ? `<details class="dl-fam"${here("/systeme") ? " open" : ""}><summary>Par boîtier (monture)</summary><div class="dl-sub"><a href="/systeme"><b>Tous les systèmes</b></a>${sysLinks}</div></details>` : ""}
      ${brandLinks ? `<details class="dl-fam"${here("/marque") ? " open" : ""}><summary>Marques</summary><div class="dl-sub">${brandLinks}</div></details>` : ""}
      <a class="dl-row${here("/guides") ? " on" : ""}" href="/guides">Notes &amp; guides</a>
      <details class="dl-fam"${["/suivi", "/livraison-retours", "/garantie", "/faq", "/vendre"].some(here) ? " open" : ""}><summary>Aide</summary><div class="dl-sub">${helpLinks}</div></details>
    </div>
    <a class="dl-wa" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">${ICONS.whatsapp}Une question ? WhatsApp</a>
  </div>
</div>`;
  return { desktop, drawer };
}

// One crossed-out price at most: the shop's own earlier price. The price of the item new is a comparison, never struck.
function price(p) {
  return `<span class="price">${fmt(p.price)} DH</span>${p.old_price && p.old_price > p.price ? ` <s class="old">${fmt(p.old_price)} DH</s>` : ""}`;
}

// One automatic tag per product, nothing to set by hand. Priority: back in stock > deal > best seller > new.
const daysAgo = (d) => (d ? (Date.now() - Date.parse(String(d).replace(" ", "T") + "Z")) / 86400000 : Infinity);
const savings = (p) => (p.condition === "occasion" && p.new_price > p.price ? p.new_price - p.price : 0);
export function tagOf(p) {
  if (p.stock <= 0) return null;
  if (daysAgo(p.restocked_at) < 14) return ["restock", "Retour en stock"];
  if (!(p.old_price > p.price) && savings(p) > 0 && savings(p) >= p.new_price * 0.2) return ["deal", `−${Math.round((savings(p) / p.new_price) * 100)} % vs neuf`];
  if (p.sold90 >= 3) return ["best", "Meilleure vente"];
  if (!p.demo && daysAgo(p.created_at) < 14) return ["new", "Nouveau"];
  return null;
}

// At most 2 badges on a photo: the condition, then one extra (sold > discount > automatic tag).
function badges(p) {
  const b = [];
  const t = tagOf(p);
  if (p.stock <= 0) b.push(`<span class="badge sold">Vendu</span>`);
  else if (p.old_price > p.price) b.push(`<span class="badge off">-${Math.round((1 - p.price / p.old_price) * 100)}%</span>`);
  else if (t) b.push(`<span class="badge tag-${t[0]}">${t[1]}</span>`);
  return b.join("");
}
// Favourites: a heart on cards and product pages, stored in a cookie on the visitor's phone (no account needed).
const favBtn = (p, cls = "fav") => `<button type="button" class="${cls}" data-fav="${p.id}" aria-pressed="false" aria-label="Ajouter ${esc(p.name)} aux favoris" hidden>${ICONS.heart}</button>`;

// Shutter count → plain-language wear level (bands similar to MPB's for enthusiast cameras).
function shutterWear(n) {
  if (n == null) return null;
  if (n < 10000) return ["Très faible usure", 1];
  if (n < 50000) return ["Faible usure", 2];
  if (n < 100000) return ["Usure moyenne", 3];
  return ["Usure élevée", 4];
}
const wearMeter = (n) => {
  const w = shutterWear(n);
  return w ? `<span class="wear" title="Déclenchements : l'« odomètre » de l'appareil"><span class="wear-bar" aria-hidden="true">${[1, 2, 3, 4].map((i) => `<i${i <= w[1] ? ` class="on l${w[1]}"` : ""}></i>`).join("")}</span>${w[0]}</span>` : "";
};

// "Occasion, excellent état" / "Neuf": one wording everywhere.
export const condText = (p) => (p.condition === "occasion" ? (GRADES[p.grade] ? `Occasion, ${GRADES[p.grade].label.charAt(0).toLowerCase()}${GRADES[p.grade].label.slice(1)}` : "Occasion") : "Neuf");
const gradeLabel = (p) => (p.condition === "occasion" && GRADES[p.grade] ? GRADES[p.grade].label : "");

// Grid photos: small thumbnail on phones, sharper version on big screens. First row loads eagerly (it's what people see first).
function cardImg(p, i) {
  const eager = i < 4;
  return `<img src="/img/${p.cover}/t" srcset="/img/${p.cover}/t 480w, /img/${p.cover}/m 800w"
    sizes="(min-width: 1100px) 260px, (min-width: 980px) 24vw, (min-width: 720px) 32vw, 48vw"
    width="480" height="480" alt="${esc([p.brand, p.name].filter(Boolean).join(" "))}" decoding="async"${eager ? ` fetchpriority="high"` : ` loading="lazy"`}>`;
}

// A used unit that has no photos of its own yet: its reference, and that its photos are coming. Never another unit's photo.
const photosSoon = (p, short = false) => `<div class="ph ph-soon"><span>${esc(invRef(p))}<br>${short ? "Photos en<br>préparation" : "Photos de cet exemplaire<br>en préparation"}</span></div>`;
const PLACEHOLDER = `<div class="ph"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="6" y="18" width="52" height="36" rx="6"/><path d="M22 18l4-7h12l4 7"/><circle cx="32" cy="36" r="10"/></svg></div>`;

// One short line under the name, from real data only: mount and sensor for cameras and lenses,
// shutter count for used bodies, otherwise the kind of item and what it fits.
function specLine(p) {
  const parts = [];
  const ml = mountLine(p);
  if (ml) parts.push(ml);
  else if (p.type && TYPES[p.type]) parts.push(TYPES[p.type].one);
  if (p.condition === "occasion" && p.shutter_count != null) parts.push(`${fmt(p.shutter_count)} déclenchements`);
  else if (!ml && p.compat) parts.push(`pour ${p.compat}`);
  return parts.join(" · ");
}
const comparable = (p) => p.category === "boitier" || p.category === "objectif";
const cmpBtn = (p, cls = "cmp") => (comparable(p) ? `<button type="button" class="${cls}" data-cmp="${p.id}" aria-pressed="false" aria-label="Comparer ${esc(p.name)}" hidden>${ICONS.compare}</button>` : "");

export function productCards(products, { quickAdd = null } = {}) {
  return products
    .map((p, i) => {
      enrich(p);
      const line = specLine(p);
      const save = savings(p);
      return `<div class="card-wrap" id="c${p.id}"><a class="card${p.stock <= 0 ? " is-sold" : ""}" href="/p/${esc(p.slug)}">
  <div class="thumb">${shownCover(p) ? cardImg(p, i) : needsPhotos(p) ? photosSoon(p, true) : PLACEHOLDER}<div class="badges">${badges(p)}</div></div>
  <div class="info">
    <div class="card-top">${p.brand && !p.name.toLowerCase().includes(p.brand.toLowerCase()) ? `<span class="brand-k">${esc(p.brand)}</span>` : ""}<span class="cond ${p.condition}">${esc(condText(p))}</span></div>
    <div class="name">${esc(p.name)}</div>
    ${line ? `<div class="mount">${esc(line)}</div>` : ""}
    <div class="row">${price(p)}${save && !(p.old_price > p.price) ? `<span class="save">−${fmt(save)} DH vs neuf</span>` : ""}</div>
    <div class="avail${p.stock <= 0 || needsPhotos(p) ? " out" : p.stock === 1 && p.condition !== "occasion" ? " low" : ""}">${p.stock <= 0 ? "Vendu" : needsPhotos(p) ? "Photos à venir" : p.condition === "occasion" ? "Exemplaire unique" : p.stock === 1 ? "Dernière pièce" : "En stock"}</div>
  </div>
</a>${favBtn(p)}${cmpBtn(p)}${quickAdd && p.stock > 0 && !needsPhotos(p) ? (quickAdd.inCart.has(p.id) ? `<a class="in-cart quick" href="/panier">✓ Dans le panier</a>` : `<form class="quick-add" method="post" action="/panier"><input type="hidden" name="id" value="${p.id}"><input type="hidden" name="action" value="add"><input type="hidden" name="ret" value="${esc(quickAdd.ret)}"><button type="submit" name="go" value="stay" aria-label="Ajouter ${esc(p.name)} au panier">+ Ajouter</button></form>`) : ""}</div>`;
    })
    .join("");
}

// ---------- TECHMARE design system: contact-sheet and commerce components (Dec 2026) ----------
// Styles live in public/store.css §3 and §5. Every value shown comes from the catalogue or the settings.

// The grease-pencil loop. One per screen, only around a real editorial choice. pathLength=1 lets CSS draw it.
export const PICK_RING = `<svg class="pick-ring" viewBox="0 0 200 120" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path pathLength="1" d="M24,64 C20,24 94,8 150,18 C194,26 196,90 148,104 C96,118 26,108 18,68 C16,52 30,36 52,28"/></svg>`;
export const pickMark = (label, { draw = true } = {}) => `<span class="pick annot strong">${esc(label)}${draw ? PICK_RING.replace('class="pick-ring"', 'class="pick-ring draw"') : PICK_RING}</span>`;
// "03 — Sélection" on a full rule; the aside sits at the far end.
export const secLabel = (n, title, aside = "") => `<p class="sec-label"><span>${String(n).padStart(2, "0")} — ${esc(title)}</span>${aside ? `<span>${esc(aside)}</span>` : ""}</p>`;
// Frame id: a used unit's real reference wins over the sheet number.
export const frameRef = (p, i = 1) => (p && p.condition === "occasion" ? invRef(p) : `${String(i).padStart(2, "0")}A`);
const hasOwnPhotos = (p) => !p.demo && (p.own_photos > 0 || (p.images && p.images.length > (p.credits || []).length));

// Availability line, the same words everywhere.
export function availLine(p) {
  if (p.stock <= 0) return `<span class="avail out">Vendu</span>`;
  if (p.condition === "occasion") return `<span class="avail">En stock · exemplaire unique</span>`;
  if (p.stock === 1) return `<span class="avail low">En stock · dernière pièce</span>`;
  return `<span class="avail">En stock</span>`;
}

// Key facts of one product, from its own fields and spec sheet. Nothing is invented: missing fields are skipped.
export function keyFacts(p, max = 5) {
  enrich(p);
  const rows = [];
  if (p.condition === "occasion") rows.push(["État", gradeLabel(p) ? `Occasion · ${gradeLabel(p)}` : "Occasion"]);
  else rows.push(["État", "Neuf"]);
  if (p.category === "boitier" && p.condition === "occasion" && p.shutter_count != null) rows.push(["Déclench.", fmt(p.shutter_count), true]);
  for (const line of String(p.specs || "").split("\n")) {
    const m = line.match(/^\s*([^:]{2,24})\s*:\s*(.+)$/);
    if (m && rows.length < max) rows.push([m[1].trim(), m[2].trim()]);
  }
  if (p.mount && MOUNTS[p.mount] && !rows.some(([k]) => /monture/i.test(k)) && rows.length < max) rows.push(["Monture", MOUNTS[p.mount].label]);
  return rows.slice(0, max);
}
export const specRows = (rows) => `<dl class="spec-rows">${rows.map(([k, v, num]) => `<dt>${esc(k)}</dt><dd${num ? ' class="num"' : ""}>${esc(v)}</dd>`).join("")}</dl>`;

// Featured product: editorial presentation that leads straight to the real purchase flow (cookie cart, POST /panier).
// opts.inCart: the visitor already has it in the basket. opts.alt: [href, label] shown when the item is sold.
export function featuredProduct(env, p, { frame = "", label = "Choix de la rédaction", line = "", inCart = false, alt = null, headingLevel = 3 } = {}) {
  enrich(p);
  const used = p.condition === "occasion";
  const own = hasOwnPhotos(p);
  const title = esc(p.name);
  const H = `h${headingLevel}`;
  const included = (String(p.description || "").match(/^Inclus\s*:\s*(.+)$/m) || [])[1];
  const img = p.cover
    ? `<img src="/img/${p.cover}" srcset="/img/${p.cover}/m 800w, /img/${p.cover} 1400w" sizes="(min-width: 900px) 55vw, 100vw" width="1400" height="1050" alt="${esc(p.brand ? `${p.brand} ${p.name}` : p.name)}${used && own ? ", photo de cet exemplaire" : ""}" loading="lazy" decoding="async">`
    : PLACEHOLDER;
  const photoKind = p.cover ? (used && own ? "Photo de cet exemplaire." : used ? "Photo d'illustration : ce n'est pas l'exemplaire en vente. Photos réelles sur demande." : own ? "" : "Photo d'illustration.") : "";
  const save = savings(p);
  const buy = p.stock > 0
    ? (inCart
        ? `<div class="basket-note" role="status"><b>✓ Dans votre panier</b><a href="/panier">Voir le panier</a></div>`
        : `<div class="actions"><form method="post" action="/panier"><input type="hidden" name="id" value="${p.id}"><input type="hidden" name="action" value="add"><button type="submit" name="go" value="stay" class="btn buy">Ajouter au panier</button></form><a class="btn ghost" href="/p/${esc(p.slug)}">Voir la fiche</a></div>`)
    : `<div class="feature-out"><b>Cet article est vendu.</b>${alt ? `<a href="${esc(alt[0])}">${esc(alt[1])} →</a>` : ""}<a href="/p/${esc(p.slug)}">Être prévenu s'il revient →</a></div>`;
  return `<article class="feature">
  <figure class="feature-media"><div class="crop">${img}</div>${photoKind ? `<figcaption class="photo-kind">${photoKind}</figcaption>` : ""}</figure>
  <div class="feature-body">
    ${label ? pickMark(label) : ""}
    <div class="feature-name">${p.brand ? `<span class="annot">${esc(p.brand)}</span>` : ""}<${H}><a href="/p/${esc(p.slug)}">${title}</a></${H}>${used ? `<span class="ref">Réf. ${esc(invRef(p))}</span>` : frame ? `<span class="annot">${esc(frame)}</span>` : ""}</div>
    ${line ? `<p class="serif it feature-line">${esc(line)}</p>` : ""}
    ${specRows(keyFacts(p))}
    ${included ? `<p class="feature-incl"><span class="annot">Inclus</span> ${esc(included)}</p>` : ""}
    <div class="feature-buy">
      <div class="price-block"><span class="price lg">${fmt(p.price)} DH</span>${save ? `<span class="save">−${fmt(save)} DH vs neuf</span>` : ""}${availLine(p)}</div>
      ${buy}
    </div>
  </div>
</article>`;
}

// Service sheet: only facts backed by settings (docs/commercial-claims.md). A row without a value is dropped.
// From choosing to after-sales, as the shop works today. Fee, delay and warranty come from the settings.
export function serviceJourney(env, rules) {
  const delay = env.DELIVERY_DELAY || "24 à 48 h";
  const wn = warrantyNew(env), wu = warrantyUsed(env);
  const fee = deliveryShort(rules);
  return [
    ["Vous choisissez", "Neuf ou occasion : chaque occasion a sa référence et son état écrit."],
    ["Vous commandez", "Nom, téléphone, ville. Sans compte, sans carte."],
    ["On vous appelle", "Pour confirmer la commande et la livraison."],
    ["Livraison", `${fee}. En général ${delay} après la confirmation.`],
    ["Vous testez", "Devant le livreur, avant de payer."],
    ["Vous payez, ou vous refusez", "En espèces si tout va bien ; sinon vous refusez le colis, sans rien payer."],
    ["Après-vente", `Sur WhatsApp. Garantie ${wn === wu ? `${wn} mois` : `${wn} mois (neuf), ${wu} mois (occasion)`} à partir de la livraison.`],
  ];
}

export function serviceSheet(env, rules) {
  const r = rules || {};
  const wn = warrantyNew(env), wu = warrantyUsed(env);
  const rows = [
    ["Paiement", "À la livraison, en espèces. Aucune carte demandée."],
    ["Garantie", wn && wu ? (wn === wu ? `${wn} mois, neuf et occasion.` : `${wn} mois sur le neuf, ${wu} mois sur l'occasion.`) : ""],
    ["Livraison", r.default != null || (r.cities || []).length ? "Frais calculés dans le panier dès que vous choisissez votre ville." : ""],
    ["Occasion", "Chaque exemplaire a sa référence (TM-U…) et son état décrit sur sa fiche."],
    ["Retours", `<a href="/livraison-retours">Conditions de livraison et de retour</a>`],
  ].filter(([, v]) => v);
  return `<dl class="service-sheet">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`;
}

const MIN_PHOTOS_SHOWN = 3; // customer photo wall appears once there are a few real ones

// Why buy here rather than from a private seller (no competitor named: plain, factual comparison).
function photoWall(photos) {
  return `<section class="photo-wall" aria-labelledby="pw-title">
  <h2 id="pw-title">Clients satisfaits</h2>
  <p class="muted">Leur matériel, chez eux. Photos envoyées avec leur avis.</p>
  <div class="pw-grid">${photos.map((r) => `<figure><img src="/rimg/${r.id}" width="600" height="600" alt="Photo envoyée par ${esc(r.name)}" loading="lazy" decoding="async"><figcaption>${stars(r.rating)}<b>${esc(r.name)}</b><span>${esc(r.city || "")}${r.product_name ? ` · ${esc(r.product_name)}` : ""}</span></figcaption></figure>`).join("")}</div>
</section>`;
}

// Four key questions on the homepage, same wording as /faq.
const TEASER = ["Dois-je payer en ligne ?", "Puis-je tester le matériel avant de payer ?", "Combien coûte la livraison ?", "L'occasion est-elle garantie ?"];
// Guides and FAQ in one short block of links (Dec 2026: replaces the guide cards and the FAQ accordion on the
// homepage, about 750 px on a phone). Each column shows only if its section is on in Storefront.
function helpLinks(env, rules, guides, { showGuides, showFaq }) {
  const all = rules ? faqItems(env, rules).flatMap(([, qs]) => qs) : [];
  const qs = showFaq ? TEASER.filter((q) => all.some(([x]) => x === q)) : [];
  const gs = showGuides ? guides || [] : [];
  if (!qs.length && !gs.length) return "";
  const col = (title, items, more, moreHref) => `<div><h3>${title}</h3><ul>${items}</ul><a class="link" href="${moreHref}">${more}</a></div>`;
  return `<section class="help-links" aria-labelledby="help-t"><h2 id="help-t">Avant d'acheter</h2><div class="hl-cols">
  ${gs.length ? col("Guides d'achat", gs.map((g) => `<li><a href="/guides/${g.slug}">${esc(g.title)}</a></li>`).join(""), "Tous les guides", "/guides") : ""}
  ${qs.length ? col("Questions fréquentes", qs.map((q) => `<li><a href="/faq#${faqId(q)}">${esc(q)}</a></li>`).join(""), "Toutes les questions", "/faq") : ""}
</div></section>`;
}

const MIN_REVIEWS_SHOWN = 5; // below this, ratings look thin: keep them on /avis and product pages only

// Filters + grid shared by every listing. Values with no product are never offered.
function listSection(env, products, c) {
  const { base, f, facets = {} } = c;
  const params = (changes = {}) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: f.q, cond: f.cond, grade: f.grade, type: f.type, brand: f.brand, mount: f.mount, sensor: f.sensor, price: f.price, sort: f.sort, ...changes })) if (v && !(k === "sort" && v === "recent")) sp.set(k, v);
    const qs = sp.toString();
    return qs ? `?${qs}` : "";
  };
  const opt = (val, label, cur) => `<option value="${esc(val)}"${val === (cur || "") ? " selected" : ""}>${esc(label)}</option>`;
  const active = !!(f.brand || f.price || f.cond || f.grade || f.mount || f.type || f.sensor);
  const fx = facets;
  const brandOpts = (fx.brands || []).filter(([b, n]) => n || b === f.brand);
  const gradeOpts = Object.entries(GRADES).filter(([k]) => (fx.grades || {})[k] || k === f.grade);
  const mountOpts = Object.entries(fx.mounts || {});
  const typeOpts = Object.entries(TYPES).filter(([k]) => (fx.types || {})[k] || k === f.type);
  const sensorOpts = Object.entries(SENSORS).filter(([k]) => (fx.sensors || {})[k] || k === f.sensor);
  const condOpts = Object.entries(CONDITIONS).filter(([k]) => (fx.conds || {})[k] || k === f.cond);
  const priceOpts = Object.entries(PRICE_RANGES).filter(([k]) => (fx.prices || {})[k] || k === f.price);
  const data = esc(JSON.stringify(c.live || []));
  const ranges = esc(JSON.stringify(Object.fromEntries(Object.entries(PRICE_RANGES).map(([k, [, a, b]]) => [k, [a, b]]))));
  return `
${c.chips && c.chips.length > 1 ? `<nav class="chips-row" aria-label="Sous-catégories">${c.chips.map((ch) => `<a class="chip${ch.on ? " on" : ""}" href="${esc(ch.href)}"${ch.on ? ' aria-current="page"' : ""}>${esc(ch.label)}${ch.n != null ? ` <span class="n">${ch.n}</span>` : ""}</a>`).join("")}</nav>` : ""}
<div class="list-head">
  <${c.hTag || "h2"} class="list-title">${c.title} <span class="count">${products.length}</span></${c.hTag || "h2"}>
  <details class="filters-panel"${active ? " open" : ""}>
    <summary>${ICONS.sliders}<span>Filtrer et trier</span>${active ? `<span class="dot-on" aria-label="filtres actifs"></span>` : ""}</summary>
    <form action="${esc(base)}" method="get" class="filters-form" data-live="${data}" data-ranges="${ranges}">
      <div class="sheet-head"><b>Filtrer et trier</b><button type="button" class="sheet-close" aria-label="Fermer">${ICONS.close}</button></div>
      ${f.q ? `<input type="hidden" name="q" value="${esc(f.q)}">` : ""}
      ${condOpts.length > 1 || f.cond ? `<label>État<select name="cond">${opt("", "Neuf et occasion", f.cond)}${condOpts.map(([k, v]) => opt(k, `${v} (${fx.conds[k] || 0})`, f.cond)).join("")}</select></label>` : ""}
      ${gradeOpts.length ? `<label>Usure <small>(occasion)</small><select name="grade">${opt("", "Tous les états", f.grade)}${gradeOpts.map(([k, g]) => opt(k, `${g.label} (${fx.grades[k] || 0})`, f.grade)).join("")}</select></label>` : ""}
      ${typeOpts.length > 1 || f.type ? `<label>Type<select name="type">${opt("", "Tous les types", f.type)}${typeOpts.map(([k, t]) => opt(k, `${t.label} (${fx.types[k] || 0})`, f.type)).join("")}</select></label>` : ""}
      ${mountOpts.length > 1 || f.mount ? `<label>Monture<select name="mount">${opt("", "Toutes", f.mount)}${mountOpts.map(([k, n]) => opt(k, `${MOUNTS[k].label} (${n})`, f.mount)).join("")}</select></label>` : ""}
      ${sensorOpts.length > 1 || f.sensor ? `<label>Capteur<select name="sensor">${opt("", "Tous", f.sensor)}${sensorOpts.map(([k, l]) => opt(k, `${l} (${fx.sensors[k] || 0})`, f.sensor)).join("")}</select></label>` : ""}
      ${brandOpts.length > 1 || f.brand ? `<label>Marque<select name="brand">${opt("", "Toutes", f.brand)}${brandOpts.map(([b, n]) => opt(b, `${b} (${n})`, f.brand)).join("")}</select></label>` : ""}
      ${priceOpts.length > 1 || f.price ? `<label>Prix<select name="price">${opt("", "Tous les prix", f.price)}${priceOpts.map(([k, [label]]) => opt(k, `${label} (${fx.prices[k]})`, f.price)).join("")}</select></label>` : ""}
      <label>Trier par<select name="sort">${Object.entries(SORTS).map(([k, label]) => opt(k, label, f.sort || "recent")).join("")}</select></label>
      <div class="filter-btns"><button type="submit" class="btn btn-primary" data-live-btn>Voir ${products.length} produit${products.length > 1 ? "s" : ""}</button>${active ? `<a class="link" href="${esc(base + params({ cond: "", grade: "", type: "", brand: "", mount: "", sensor: "", price: "" }))}">Tout effacer</a>` : ""}</div>
    </form>
  </details>
</div>
${c.note || ""}
${products.length
  ? `<section class="grid" aria-label="Produits">${productCards(products)}</section>`
  : `<div class="empty">${c.empty || `Aucun produit ne correspond. <a href="${esc(base)}">Voir tout</a>`}</div>`}`;
}

export function crumbsHtml(crumbs) {
  return `<nav class="crumbs" aria-label="Fil d'Ariane"><ol>${crumbs.map(([label, href], i) => `<li>${i < crumbs.length - 1 ? `<a href="${esc(href)}">${esc(label)}</a>` : `<span aria-current="page">${esc(label)}</span>`}</li>`).join("")}</ol></nav>`;
}
const crumbsLd = (crumbs, origin) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: crumbs.map(([name, href], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${origin}${href}` })),
});

// Category, subcategory, used, deals, brand and system pages.
export function listingPage(env, products, c) {
  const { origin, crumbs } = c;
  return layout(env, {
    title: c.seoTitle,
    description: c.description,
    url: c.canonical ? `${origin}${c.canonical}` : "",
    jsonld: [crumbsLd(crumbs, origin)],
    body: `${crumbsHtml(crumbs)}
<header class="list-intro"><p class="eh-plate"><span>Rayon — ${esc(c.h1)}</span><span>${products.filter((p) => p.stock > 0).length} en stock</span></p><div class="li-grid"><h1>${esc(c.h1)}</h1>${c.intro ? `<p>${esc(c.intro)}</p>` : ""}</div></header>
${c.sections || ""}
${c.noList ? "" : listSection(env, products, { ...c, title: c.listTitle || "Tous les articles" })}
${c.sold && c.sold.length ? `<section class="sold-row"><h2>Récemment vendus</h2><p class="muted">Écrivez-nous si vous cherchez le même.</p><div class="grid small">${productCards(c.sold).replace(/fetchpriority="high"/g, 'loading="lazy"')}</div></section>` : ""}`,
  });
}

export function systemsIndex(env, mounts, origin) {
  const crumbs = [["Accueil", "/"], ["Par boîtier", "/systeme"]];
  return layout(env, {
    title: "Matériel par boîtier (monture)",
    description: "Tout le matériel compatible avec votre appareil : Sony E, Canon RF, Canon EF, Nikon Z.",
    url: `${origin}/systeme`,
    jsonld: [crumbsLd(crumbs, origin)],
    body: `${crumbsHtml(crumbs)}
<header class="list-intro"><h1>Quel boîtier avez-vous&nbsp;?</h1><p>Choisissez sa monture : vous verrez les objectifs, batteries et accessoires qui vont avec, et rien d'autre. La monture est écrite sur l'objectif ou dans la fiche de votre appareil.</p></header>
<div class="sys-grid">${Object.entries(MOUNTS).filter(([k]) => mounts[k]).map(([k, m]) => `<a class="sys-tile big" href="/systeme/${k}"><b>${m.label}</b><span>${m.models}</span><small>${mounts[k]} article${mounts[k] > 1 ? "s" : ""} compatible${mounts[k] > 1 ? "s" : ""}</small></a>`).join("")}</div>
<p class="fine left">Votre boîtier n'est pas dans la liste ? <a href="https://wa.me/${esc(env.WHATSAPP)}?text=${encodeURIComponent("Bonjour, je cherche un objectif pour mon appareil : ")}" target="_blank" rel="noopener">Dites-nous son modèle sur WhatsApp</a>.</p>`,
  });
}

// Side-by-side comparison of up to 3 items (cookie tm_cmp, public/ui.js). Only data the shop entered:
// price, condition, stock, mount, sensor, shutter count, warranty, and the lines of each spec sheet.
export function comparePage(env, list, origin) {
  const crumbs = [["Accueil", "/"], ["Comparer", "/comparer"]];
  const sheet = (p) => new Map(String(p.specs || "").split("\n").map((l) => l.match(/^\s*([^:]{1,40}?)\s*:\s*(.+?)\s*$/)).filter(Boolean).map(([, k, v]) => [k.toLowerCase(), [k, v]]));
  const sheets = list.map(sheet);
  const specKeys = [];
  const base = ["prix", "état", "disponibilité", "type", "monture", "capteur", "déclenchements", "garantie"];
  for (const m of sheets) for (const [key, [label]] of m) if (!specKeys.some(([k]) => k === key) && !base.includes(key)) specKeys.push([key, label]);
  const rows = [
    ["Prix", (p) => `${fmt(p.price)} DH`],
    ["État", (p) => (p.condition === "occasion" ? `Occasion${GRADES[p.grade] ? `, ${GRADES[p.grade].label.toLowerCase()}` : " vérifiée"}` : "Neuf")],
    ["Économie vs neuf", (p) => (savings(p) ? `${fmt(savings(p))} DH` : "—")],
    ["Disponibilité", (p) => (p.stock <= 0 ? "Vendu" : p.condition === "occasion" ? "Exemplaire unique" : "En stock")],
    ["Type", (p) => (p.type && TYPES[p.type] ? TYPES[p.type].one : CATEGORIES[p.category] || "—")],
    ["Monture", (p) => (p.mount && MOUNTS[p.mount] ? MOUNTS[p.mount].label : "—")],
    ["Capteur", (p) => (p.sensor ? SENSORS[p.sensor] : "—")],
    ["Déclenchements", (p) => (p.condition === "occasion" && p.shutter_count != null ? fmt(p.shutter_count) : "—")],
    ["Garantie", (p) => `${warrantyOf(env, p)} mois`],
    ...specKeys.map(([key, label]) => [label, (p, i) => sheets[i].get(key)?.[1] || "—"]),
  ];
  const table = list.length < 2 ? "" : `<label class="cmp-only"><input type="checkbox" data-diff-only> Afficher seulement les différences</label>
<div class="cmp-wrap"><table class="cmp-table">
  <thead><tr><th scope="col"><span class="sr-only">Caractéristique</span></th>${list.map((p) => `<th scope="col"><div class="cmp-prod">
    <a href="/p/${esc(p.slug)}">${shownCover(p) ? `<img src="/img/${p.cover}/t" width="480" height="480" alt="">` : needsPhotos(p) ? photosSoon(p, true) : PLACEHOLDER}</a>
    <a href="/p/${esc(p.slug)}">${esc(fullTitle(p))}</a>
    ${p.stock > 0 ? `<form method="post" action="/panier"><input type="hidden" name="id" value="${p.id}"><input type="hidden" name="action" value="add"><button type="submit" name="go" value="checkout" class="btn primary-btn btn-sm">Commander</button></form>` : ""}
    <button type="button" class="cmp-x" data-cmp="${p.id}" aria-pressed="true">Retirer</button>
  </div></th>`).join("")}</tr></thead>
  <tbody>${rows.map(([label, fn], r) => {
    const vals = list.map((p, i) => fn(p, i));
    const diff = new Set(vals).size > 1;
    return `<tr class="${diff ? "diff" : ""}${r === 0 ? " keep" : ""}"><th scope="row">${esc(label)}</th>${vals.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`;
  }).join("")}</tbody>
</table></div>
<p class="fine left">Les lignes marquées • sont différentes. Seules les informations saisies dans les fiches sont comparées.</p>`;
  return layout(env, {
    title: "Comparer",
    noindex: true,
    jsonld: [crumbsLd(crumbs, origin)],
    body: `${crumbsHtml(crumbs)}
<header class="list-intro"><h1>Comparer</h1><p>${list.length >= 2 ? `${list.length} articles côte à côte.` : "Ajoutez au moins deux appareils ou objectifs avec le bouton « Comparer » de leur fiche ou de leur vignette."}</p></header>
${table || `<p class="popular"><a class="chip" href="/appareils-photo">Appareils photo</a><a class="chip" href="/objectifs">Objectifs</a></p>`}`,
  });
}

// ---------- Homepage building blocks ----------
// Horizontal product rail: swipe on phones, arrows on desktop (public/ui.js). Same card as everywhere else.
function rail(id, title, sub, list, href, n, cls = "") {
  if (!list.length) return "";
  return `<section class="rail-sec${cls ? " " + cls : ""}" aria-labelledby="${id}-t">
  <div class="sys-group-head"><h2 id="${id}-t">${title}</h2>${href ? `<a class="link" href="${href}">Tout voir${n ? ` (${n})` : ""}</a>` : ""}</div>
  ${sub ? `<p class="muted">${sub}</p>` : ""}
  <div class="rail" data-rail>
    <button type="button" class="rail-btn prev" aria-label="Produits précédents" hidden>${ICONS.chev}</button>
    <div class="rail-track" tabindex="0" role="group" aria-label="${title}">${productCards(list).replace(/fetchpriority="high"/g, 'loading="lazy"')}</div>
    <button type="button" class="rail-btn next" aria-label="Produits suivants" hidden>${ICONS.chev}</button>
  </div>
</section>`;
}

function promoBlock(promo, img) {
  if (!promo || !promo.on) return "";
  const link = promo.url && promo.cta ? `<a class="btn" href="${esc(promo.url)}"${/^https:/.test(promo.url) ? ' target="_blank" rel="noopener"' : ""}>${esc(promo.cta)}</a>` : "";
  return `<section class="promo${img ? "" : " no-img"}" aria-labelledby="promo-t">
  ${img ? `<img src="/img/${img}/m" width="800" height="800" alt="" loading="lazy" decoding="async">` : ""}
  <div class="promo-text"><h2 id="promo-t">${esc(promo.title)}</h2>${promo.text ? `<p>${esc(promo.text)}</p>` : ""}${link}${promo.to ? `<small>Jusqu'au ${esc(promo.to.split("-").reverse().join("/"))}</small>` : ""}</div>
</section>`;
}

const FAM_ICON = { boitier: "cam_boitier", objectif: "cam_objectif", audio: "cam_audio", eclairage: "cam_eclairage", support: "cam_support", accessoire: "cam_accessoire" };

function stockSection(h) {
  if (!h.fresh.length) return "";
  const occN = h.occ || 0, newN = (h.list || []).filter((p) => p.condition === "neuf").length;
  return `<section class="sec" aria-labelledby="stock-t">
  <div class="sec-head"><div><h2 id="stock-t">En stock maintenant</h2><p>Les derniers arrivages, du plus récent au plus ancien.</p></div></div>
  <nav class="stock-tabs" aria-label="Filtrer le stock"><a class="chip on" href="/nouveautes">Tout <span class="n">${h.total}</span></a>${occN ? `<a class="chip" href="/occasion">Occasion vérifiée <span class="n">${occN}</span></a>` : ""}${newN ? `<a class="chip" href="/neuf">Neuf <span class="n">${newN}</span></a>` : ""}${h.deals ? `<a class="chip" href="/bonnes-affaires">Bonnes affaires <span class="n">${h.deals}</span></a>` : ""}</nav>
  <div class="grid">${productCards(h.fresh.slice(0, 8))}</div>
  ${h.total > 8 ? `<p class="stock-more"><a class="btn ghost" href="/boutique">Voir les ${h.total} articles</a></p>` : ""}
</section>`;
}

function rayonsSection(h) {
  const snapFam = h.famSnap || {};
  const fams = h.fams.filter((k) => snapFam[k]?.n);
  if (!fams.length) return "";
  return `<section class="sec" aria-labelledby="ray-t">
  <div class="sec-head"><div><h2 id="ray-t">Les rayons</h2><p>Tout le catalogue, rangé par usage.</p></div><a class="link" href="/boutique">Tout le matériel</a></div>
  <nav class="rayons" aria-label="Rayons">${fams.map((k) => {
    const subs = Object.entries(snapFam[k].types || {}).filter(([t]) => TYPES[t]).map(([t, n]) => `<a href="${typeUrl(t)}">${esc(TYPES[t].label)} ${n}</a>`).join("");
    return `<div><a class="ray-top" href="${familyUrl(k)}">${ICONS[FAM_ICON[k]] || ""}<b>${esc(FAMILIES[k].label)}</b><small>${snapFam[k].n}</small></a>${subs ? `<div class="ray-sub">${subs}</div>` : ""}</div>`;
  }).join("")}</nav>
</section>`;
}

// Verified used: how it works (the shop's real process), next to the real record of one unit in stock.
function proofSection(env, h) {
  const used = h.used.filter((p) => p.stock > 0);
  if (!used.length) return "";
  const pick = used.find((p) => p.shutter_count != null && GRADES[p.grade]) || used.find((p) => GRADES[p.grade]) || used[0];
  enrich(pick);
  let ins = null;
  try { ins = inspectionFor(pick); } catch {}
  const save = savings(pick);
  const rows = [
    ["Référence", invRef(pick)],
    GRADES[pick.grade] && ["État", GRADES[pick.grade].label],
    pick.category === "boitier" && pick.shutter_count != null && ["Déclenchements", fmt(pick.shutter_count)],
    pick.mount && MOUNTS[pick.mount] && ["Monture", MOUNTS[pick.mount].label],
    ins && ["Points contrôlés", `${ins.rows.length}${ins.defects ? ` · ${ins.defects} défaut${ins.defects > 1 ? "s" : ""} signalé${ins.defects > 1 ? "s" : ""}` : ""}`],
    ["Garantie", `${warrantyUsed(env)} mois`],
  ].filter(Boolean);
  return `<section class="sec proof" aria-labelledby="proof-t">
  <div>
    <h2 id="proof-t">L'occasion, sans mauvaise surprise.</h2>
    <p class="lead">Chaque exemplaire a sa fiche : son état, ses déclenchements, ses défauts s'il en a. Et vous l'essayez avant de payer.</p>
    <ol class="proof-steps">
      <li><div><b>Commandez sans payer</b><span>Nom, téléphone, ville. Pas de carte, pas de compte.</span></div></li>
      <li><div><b>Testez devant le livreur</b><span>Allumez, déclenchez, vérifiez l'état annoncé.</span></div></li>
      <li><div><b>Payez seulement si ça vous va</b><span>Sinon vous refusez le colis, sans frais. Puis ${warrantyUsed(env)} mois de garantie.</span></div></li>
    </ol>
    <p class="proof-cta"><a class="btn" href="/occasion">Voir les ${h.occ} occasions</a></p>
  </div>
  <a class="fiche" href="/p/${esc(pick.slug)}">
    <span class="fiche-k">Fiche d'un exemplaire en stock</span>
    <h3>${esc(fullTitle(pick))}</h3>
    <dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
    <div class="fiche-price"><b>${fmt(pick.price)} DH</b>${save ? `<span class="led-save">−${fmt(save)} DH vs neuf</span>` : `<span>Voir la fiche →</span>`}</div>
  </a>
</section>`;
}

function systemsSection(h) {
  const ms = Object.entries(h.mounts || {}).filter(([m]) => MOUNTS[m]);
  if (!ms.length) return "";
  return `<section class="sec" aria-labelledby="sys-t">
  <div class="sec-head"><div><h2 id="sys-t">Quel boîtier avez-vous&nbsp;?</h2><p>Objectifs, batteries et accessoires qui vont avec, sans vous tromper de monture.</p></div><a class="link" href="/systeme">Tous les systèmes</a></div>
  <nav class="systems" aria-label="Systèmes">${ms.map(([m, n]) => `<a class="sys-tile" href="/systeme/${m}"><b>${esc(MOUNTS[m].label)}</b><span>${esc(MOUNTS[m].models)}</span><small>${n} article${n > 1 ? "s" : ""}</small></a>`).join("")}</nav>
  ${h.brands.length > 1 ? `<p class="try brands-line"><span>Marques :</span>${h.brands.map(([b, n]) => `<a href="/marque/${esc(brandSlug(b))}">${esc(b)}</a>`).join("")}</p>` : ""}
</section>`;
}

// ---------- Homepage: "La planche contact" — the approved Phase 2 concept, section for section ----------
// Desktop follows the concept's desktop artboard; phones get phoneHome below (concept page "Accueil mobile v2").
// Products, prices, counts, guides and settings are live data.
const NUM_WORDS = ["Zéro", "Un", "Deux", "Trois", "Quatre", "Cinq", "Six", "Sept", "Huit", "Neuf"];
const sentenceList = (items, lower = true) => (items.length ? `${items.map((t, i) => (i && lower ? t.charAt(0).toLowerCase() + t.slice(1) : t)).join(", ")}.` : "");
function editorialHome(env, h, { rules = null } = {}) {
  const list = h.list || [];
  // Only photos the storefront may show: a used unit appears in the hero, the Sélection or the contact sheet only
  // with photos of that unit (catalog.js needsPhotos).
  const withCover = list.filter((p) => shownCover(p));
  const ownHero = h.hero?.product && shownCover(h.hero.product) ? h.hero.product : null;
  const hero = ownHero || withCover.find((p) => p.condition === "occasion") || withCover[0] || null;
  const pick = (h.picks || []).find((p) => p.stock > 0 && shownCover(p))
    || withCover.find((p) => p.condition === "occasion" && (!hero || p.id !== hero.id))
    || withCover.find((p) => !hero || p.id !== hero.id) || withCover[0] || null;
  const photoKind = (p) => (p.condition === "occasion" ? "Photo de cet exemplaire" : "Photo du modèle");
  const nNew = list.filter((p) => p.condition !== "occasion").length, nOcc = list.length - nNew;
  const fams = h.fams || [];
  const n = (k) => h.famSnap?.[k]?.n || 0;
  const coverOf = (k) => withCover.find((p) => p.category === k && p.id !== hero?.id)?.cover || withCover.find((p) => p.category === k)?.cover;
  const subOf = (k) => k === "objectif"
    ? sentenceList(Object.keys(h.famSnap?.[k]?.mounts || {}).filter((m) => MOUNTS[m]).map((m) => MOUNTS[m].label).slice(0, 3), false)
    : sentenceList(Object.keys(h.famSnap?.[k]?.types || {}).filter((t) => TYPES[t]).map((t) => TYPES[t].label).slice(0, 3));
  const img = (id, alt, sizes) => id ? `<img src="/img/${id}/m" srcset="/img/${id}/m 800w, /img/${id} 1400w" sizes="${sizes}" width="800" height="800" alt="${esc(alt)}" loading="lazy" decoding="async">` : "";
  const ring = (cls = "") => PICK_RING.replace('class="pick-ring"', `class="pick-ring draw${cls ? " " + cls : ""}"`);
  const head = (num, title, id, text) => `<div class="eh-head"><p class="eh-num">${num} — ${esc(title.split("|")[0])}</p><h2 id="${id}">${title.split("|")[1]}</h2>${text ? `<p class="eh-intro">${text}</p>` : ""}</div>`;
  const name = (p) => (p.brand && !p.name.toLowerCase().includes(p.brand.toLowerCase()) ? `${p.brand} ${p.name}` : p.name);
  const delay = env.DELIVERY_DELAY || "24 à 48 h";
  const wn = warrantyNew(env), wu = warrantyUsed(env);
  const fee = rules && rules.default != null ? rules.default : null;
  const out = [];

  // 01 — hero
  out.push(`<section class="eh-hero" aria-labelledby="eh-h1">
  <p class="eh-plate"><span>Planche 01 — Matériel photo &amp; vidéo</span><span class="eh-d">Maroc · Neuf &amp; occasion contrôlée</span></p>
  <div class="eh-hero-grid">
    <div class="eh-hero-text">
      <h1 id="eh-h1" lang="en">Tools for those who see differ&shy;ently.</h1>
      <p class="eh-lead">Du matériel photo et vidéo choisi avec soin, neuf ou d'occasion contrôlée<span class="eh-d">, pour la photographie, le cinéma et tout ce qu'il y a entre les deux</span>.</p>
      <div class="eh-cta"><a class="eh-btn" href="/boutique">Explorer le matériel</a>${nNew ? `<a class="eh-door" href="/neuf"><span class="cond neuf">Neuf</span><span class="eh-mono">${nNew}</span></a>` : ""}${nOcc ? `<a class="eh-door" href="/occasion"><span class="cond occasion">Occasion</span><span class="eh-mono">${nOcc}</span></a>` : ""}</div>
    </div>
    ${hero ? `<figure class="eh-hero-fig"><a class="crop eh-frame" href="/p/${esc(hero.slug)}" tabindex="-1" aria-hidden="true"><picture><source media="(max-width: 819px)" srcset="${HOME_BLANK}"><img src="/img/${hero.cover}/m" srcset="/img/${hero.cover}/m 800w, /img/${hero.cover} 1400w" sizes="30vw" width="800" height="800" alt="" fetchpriority="high" decoding="async" data-lcp="desk"></picture><span class="eh-kind annot">${photoKind(hero)}</span>${ring("eh-hero-ring")}</a>
      <figcaption class="eh-cap"><span class="annot strong">01A</span><a href="/p/${esc(hero.slug)}">${esc(name(hero))} · ${hero.condition === "occasion" ? "Occasion" : "Neuf"}</a><span class="eh-mono">${fmt(hero.price)} DH</span></figcaption></figure>` : ""}
  </div>
</section>`);

  // 02 — index
  if (fams.length) {
    const [a, b, ...rest] = fams;
    const tile = (k, i) => `<a class="eh-tile eh-tile-${i}" href="${familyUrl(k)}"><span class="crop eh-frame">${img(coverOf(k), "", "(min-width: 820px) 33vw, 50vw") || `<span class="eh-slot"></span>`}</span>
      <span class="eh-tile-name"><b>${esc(i === 1 ? FAMILIES[k].label : FAMILIES[k].label)}</b><span class="eh-mono"><span class="eh-d">${String(i).padStart(2, "0")} · </span>${n(k)}</span></span>${subOf(k) ? `<span class="eh-tile-sub">${esc(subOf(k))}</span>` : ""}</a>`;
    out.push(`<section class="eh-band" aria-labelledby="eh-index"><div class="eh-in">
  ${head("02", "Index|L'univers du matériel", "eh-index", `${NUM_WORDS[fams.length] || fams.length} rayons, rangés par usage. Les chiffres sont le stock réel, mis à jour à chaque vente.`)}
  <div class="eh-index">
    ${a ? tile(a, 1) : ""}${b ? tile(b, 2) : ""}
    <nav class="eh-list" aria-label="Autres rayons">
      ${rest.map((k, i) => `<a href="${familyUrl(k)}"><span class="annot">${String(i + 3).padStart(2, "0")}</span><b>${esc(FAMILIES[k].label)}</b><span class="eh-mono">${n(k)} →</span></a>`).join("")}
      <p class="eh-d">Vous savez déjà quel boîtier vous avez ? <a href="/systeme">Voir par monture</a></p>
    </nav>
  </div>
</div></section>`);
  }

  // 03 — selection
  if (pick) {
    enrich(pick);
    const used = pick.condition === "occasion";
    const lead = String(pick.description || "").split("\n")[0].trim();
    const rows = (h.fresh || []).filter((p) => p.id !== pick.id).slice(0, 4);
    out.push(`<section class="eh-band eh-white" aria-labelledby="eh-sel"><div class="eh-in">
  ${head("03", "Sélection|Le choix de la rédaction", "eh-sel", "Une sélection éditoriale, choisie dans le backoffice. Pas un classement des ventes.")}
  <article class="eh-pick">
    <a class="crop eh-frame eh-pick-img" href="/p/${esc(pick.slug)}" tabindex="-1" aria-hidden="true">${img(pick.cover, "", "(min-width: 820px) 46vw, 100vw")}<span class="eh-kind annot">${photoKind(pick)}</span></a>
    <div class="eh-pick-body">
      <span class="pick annot strong">Pick · ${esc(used ? invRef(pick) : "01A")}${ring()}</span>
      ${pick.brand ? `<p class="annot eh-brand">${esc(pick.brand)}</p>` : ""}
      <h3><a href="/p/${esc(pick.slug)}">${esc(pick.name)}</a></h3>
      ${lead ? `<p class="eh-line eh-d">${esc(lead)}</p>` : ""}
      <div class="eh-offer">
        <span class="cond ${used ? "occasion" : "neuf"}">${used ? `Occasion${gradeLabel(pick) ? ` · ${esc(gradeLabel(pick).replace(/ état$/, ""))}` : ""}` : "Neuf · emballage d'origine"}</span>
        <span class="eh-price">${fmt(pick.price)} DH</span>
        <span class="avail">${used ? "En stock · exemplaire unique" : pick.stock > 1 ? `En stock · ${pick.stock} disponibles` : "En stock · dernière pièce"}</span>
        <span class="eh-deliv">+ livraison ${esc(deliveryShort(rules).charAt(0).toLowerCase() + deliveryShort(rules).slice(1))} · ${esc(delay)} · payé après essai</span>
      </div>
      <div class="eh-buy"><form method="post" action="/panier"><input type="hidden" name="id" value="${pick.id}"><input type="hidden" name="action" value="add"><button type="submit" name="go" value="stay" class="eh-btn">Ajouter au panier</button></form><a class="eh-btn-line" href="/p/${esc(pick.slug)}">Voir la fiche</a></div>
      ${specRows(keyFacts(pick, 4).filter(([k]) => k !== "État").slice(0, 3))}
    </div>
  </article>
  ${rows.length ? `<div class="eh-register eh-d">
    <div class="eh-register-head"><h3>Arrivages récents</h3><a href="/nouveautes">Tout le stock →</a></div>
    <table><thead><tr class="annot"><th scope="col">Réf.</th><th scope="col">Article</th><th scope="col">Détail</th><th scope="col">État</th><th scope="col" class="r">Prix</th></tr></thead>
    <tbody>${rows.map((p) => { enrich(p); return `<tr><td class="annot strong">${p.condition === "occasion" ? esc(invRef(p)) : "—"}</td><td><a href="/p/${esc(p.slug)}">${p.brand ? `<b>${esc(p.brand)}</b> ` : ""}${esc(p.name)}</a></td><td class="muted">${esc(specLine(p) || (TYPES[p.type]?.one || ""))}</td><td>${p.condition === "occasion" ? (needsPhotos(p) ? "Occasion · photos à venir" : `Occasion${gradeLabel(p) ? ` · ${esc(gradeLabel(p).replace(/ état$/, ""))}` : ""}`) : "Neuf"}</td><td class="r eh-mono">${fmt(p.price)} DH</td></tr>`; }).join("")}</tbody></table>
  </div>` : ""}
</div></section>`);
  }

  // 04 — notes
  const gs = h.guideList || [];
  if (gs.length) {
    const [g1, ...more] = gs;
    out.push(`<section class="eh-band eh-notes-band" aria-labelledby="eh-notes"><div class="eh-in">
  ${head("04", "Notes|Notes d'équipement", "eh-notes", "Des guides pour choisir sans se tromper. Écrits pour être utiles, pas pour vendre plus.")}
  <div class="eh-notes">
    <a class="eh-note-lead" href="/guides/${esc(g1.slug)}"><span class="annot">Guide d'achat · N° 01</span><span class="eh-note-title">${esc(g1.title)}</span>${g1.description ? `<span class="eh-note-desc eh-d">${esc(g1.description)}</span>` : ""}<span class="eh-more eh-d">Lire la note →</span></a>
    <div class="eh-note-list">${more.map((g, i) => `<a href="/guides/${esc(g.slug)}"><span class="annot">N° ${String(i + 2).padStart(2, "0")}</span><span class="eh-note-sub">${esc(g.title)}</span></a>`).join("")}</div>
  </div>
</div></section>`);
  }

  // 05 — the founder, in his own words. Text only until a real photo exists (no empty frame on the site).
  out.push(`<section class="eh-band" aria-labelledby="eh-founder"><div class="eh-in">
  ${head("05", "Le fondateur|Une boutique née à Casablanca.", "eh-founder", "")}
  <div class="eh-founder">
    <blockquote><p>«&nbsp;${quoteHtml(env)}&nbsp;»</p></blockquote>
    <div>${String(env.SITE?.founder?.text || "").split(/\n\s*\n/).filter(Boolean).map((t) => `<p>${esc(t.trim())}</p>`).join("")}<a href="/a-propos">À propos de TECHMARE →</a></div>
  </div>
</div></section>`);

  // 06 — service: one fact per row, the same title as on phones; delivery words come from the settings (policy.js).
  const svc = [
    ["Paiement", "En espèces, à la livraison. Ni carte, ni compte."],
    ["Livraison", `${deliveryShort(rules)}. ${delay.charAt(0).toUpperCase() + delay.slice(1)} après confirmation.`],
    ["Garantie", wn === wu ? `${wn} mois, sur le neuf comme sur l'occasion.` : `${wn} mois sur le neuf, ${wu} mois sur l'occasion.`],
    ["Retours", env.SITE?.returns || ""],
  ].filter(([, v]) => v);
  // The customer's path, step by step (only the steps the shop actually follows).
  const journey = serviceJourney(env, rules);
  out.push(`<section class="eh-band" aria-labelledby="eh-service"><div class="eh-in eh-service">
  <p class="eh-num">06 — Service</p>
  <h2 id="eh-service">Comment on vend</h2>
  <ol class="eh-journey">${journey.map(([t, d], i) => `<li><span class="annot">${String(i + 1).padStart(2, "0")}</span><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join("")}</ol>
  <p class="eh-service-k">Livraison, paiement, retours, garantie : ce qui s'applique à chaque commande.</p>
  <dl>${svc.map(([k, v]) => `<div><dt class="annot">${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
  <a class="eh-service-more" href="/livraison-retours">Livraison, retours et garantie : tout le détail →</a>
</div></section>`);

  // 07 — planche contact
  const chosen = pick && shownCover(pick) ? pick : hero;
  const frames = withCover.filter((p) => !chosen || p.id !== chosen.id).slice(0, chosen ? 5 : 6);
  if (chosen) frames.splice(Math.min(2, frames.length), 0, chosen);
  out.push(`<section class="eh-band eh-close" aria-labelledby="eh-close"><div class="eh-in">
  <p class="eh-plate"><span>07 — Planche contact</span><span class="eh-d">TECHMARE · Sélection</span></p>
  <ol class="eh-strip">${frames.map((p, i) => `<li${chosen && p.id === chosen.id ? ' class="on"' : ""}><a class="crop eh-frame" href="/p/${esc(p.slug)}">${img(p.cover, name(p), "(min-width: 820px) 15vw, 30vw")}</a>${chosen && p.id === chosen.id ? ring() : ""}<span class="annot">${String(i + 7).padStart(2, "0")}A${chosen && p.id === chosen.id ? " — choisie" : ""}</span></li>`).join("")}</ol>
  <div class="eh-close-grid">
    <h2 id="eh-close" lang="en">Choose with confidence.<span>Create without compromise.</span></h2>
    <div><p>Choisir en confiance. Créer sans compromis.<span class="eh-d"> Sur une planche contact, on entoure l'image qui compte. Chez TECHMARE, on fait pareil avec le matériel.</span></p><a class="eh-btn-ghost" href="/boutique">Continuer l'exploration</a></div>
  </div>
</div></section>`);
  return `<div class="eh-desk">${out.join("\n")}</div>\n${phoneHome({ h, list, withCover, hero, pick, fams, n, coverOf, name, ring, chosen, frames, delay, wn, wu, rules, env })}`;
}

// A 1×1 blank: a <picture> source that keeps one layout (phone or desktop) from downloading the other's images.
const HOME_BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
// Preload the hero photo of each layout (the page's largest paint), only on the screens that show it.
function heroPreloads(body) {
  const out = [];
  for (const [, src, set, sizes, kind] of body.matchAll(/<img src="([^"]+)" srcset="([^"]+)" sizes="([^"]+)"[^>]*data-lcp="(desk|phone)"/g))
    out.push(`<link rel="preload" as="image" href="${src}" imagesrcset="${set}" imagesizes="${sizes}" media="${kind === "desk" ? "(min-width: 820px)" : "(max-width: 819px)"}" fetchpriority="high">`);
  return out.join("\n");
}

// Phone homepage v2 (concept page "Accueil mobile v2"): one photo at a time. Big photos are vertical and full
// width, small ones sit in strips you swipe. Shown below 820 px only (store.css §19); public/ui.js runs the hero.
function phoneHome({ h, list, withCover, hero, pick, fams, n, coverOf, name, ring, chosen, frames, delay, wn, wu, rules, env }) {
  // Phone images: the 800 px rendition only. A blank source above 820 px keeps desktops from downloading them.
  // Small slots (strips, sheet) take the 480 px rendition, the hero the 800 px one; the browser picks by width.
  const pimg = (id, alt, { eager = false, sizes = "100vw" } = {}) => id ? `<picture><source media="(min-width: 820px)" srcset="${HOME_BLANK}"><img src="/img/${id}/m" srcset="/img/${id}/t 480w, /img/${id}/m 800w" sizes="${sizes}" width="800" height="800" alt="${esc(alt)}" ${eager ? 'fetchpriority="high" data-lcp="phone"' : 'loading="lazy"'} decoding="async"></picture>` : "";
  const lab = (num, title, more = "") => `<p class="pm-lab"><span>${num} — ${title}</span>${more ? `<span>${more}</span>` : ""}</p>`;
  const condOf = (p) => p.condition === "occasion" ? "Occasion" : "Neuf";
  const ff = flatFee(rules);
  const out = [];

  // Sticky search, always one tap away.
  out.push(`<form class="pm-search search" action="/" method="get" role="search"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path></svg><input type="search" name="q" aria-label="Rechercher un produit" placeholder="Modèle, marque, référence…" enterkeyhint="search" data-suggest autocomplete="off"></form>`);

  // 01 — hero carousel: up to three real items with a photo (the owner's hero first, never the Sélection item).
  const cand = [hero, ...(h.picks || []), ...withCover].filter((p, i, a) => p && shownCover(p) && p.stock > 0 && a.findIndex((x) => x && x.id === p.id) === i);
  let slides = cand.filter((p) => !pick || p.id !== pick.id).slice(0, 3);
  if (!slides.length) slides = cand.slice(0, 1);
  const many = slides.length > 1;
  out.push(`<section class="pm-hero" aria-labelledby="pm-h1">
  <h1 id="pm-h1" lang="en">Tools for those<br>who see<br>differently.</h1>
  <p class="pm-lead">Neuf ou occasion contrôlée. Payé à la livraison, après essai.</p>
  <a class="eh-btn pm-browse" href="/boutique">Explorer le matériel</a>
  ${slides.length ? `<div class="crop pm-hero-frame"><div class="pm-car" ${many ? 'data-carousel tabindex="0" role="region" aria-roledescription="carrousel" aria-label="À la une"' : ""}>${slides.map((p, i) => `<a class="pm-slide" href="/p/${esc(p.slug)}">${pimg(p.cover, "", { eager: i === 0 })}<span class="eh-kind annot">${p.condition === "occasion" ? "Photo de cet exemplaire" : "Photo du modèle"}</span><span class="pm-tag"><span>${p.condition === "occasion" ? `${esc(invRef(p))} · ` : "Neuf · "}${esc(name(p))}</span><span>· ${fmt(p.price)} DH</span></span></a>`).join("")}</div></div>
  ${many ? `<div class="pm-bars"><span class="pm-annot" aria-hidden="true">À la une</span>${slides.map((_, i) => `<span class="pm-bar${i === 0 ? " on" : ""}" aria-hidden="true"><i></i></span>`).join("")}<span class="pm-annot" aria-hidden="true">${slides.length} cadres</span><button type="button" class="pm-annot pm-play" data-carousel-toggle hidden>Pause</button></div>` : ""}` : ""}

</section>`);

  // 02 — new or used: two square photo doors.
  const nNew = list.filter((p) => p.condition !== "occasion").length, nOcc = h.occ || 0;
  const coverNew = withCover.find((p) => p.condition !== "occasion")?.cover, coverOcc = withCover.find((p) => p.condition === "occasion")?.cover;
  // No used unit has its own photos yet: the door lists references instead of showing another unit's photo.
  const occRefs = list.filter((p) => p.condition === "occasion").slice(0, 3).map((p) => esc(invRef(p)));
  if (nNew || nOcc) out.push(`<section class="pm-band">${lab("02", "Neuf ou occasion")}<div class="pm-doors">
  ${nNew ? `<a class="pm-door" href="/neuf">${pimg(coverNew, "", { sizes: "50vw" }) || '<span class="pm-slot"></span>'}<span class="pm-door-t"><span class="cond neuf">Neuf</span><b>${nNew} article${nNew > 1 ? "s" : ""}</b><span class="pm-go">Voir →</span></span></a>` : ""}
  ${nOcc ? `<a class="pm-door dark" href="/occasion">${pimg(coverOcc, "", { sizes: "50vw" }) || `<span class="pm-slot pm-refs">${occRefs.join("<br>")}${nOcc > 3 ? " …" : ""}</span>`}<span class="pm-door-t"><span class="cond occasion">Occasion</span><b>${nOcc} exemplaire${nOcc > 1 ? "s" : ""}</b><span class="pm-go">Voir →</span></span></a>` : ""}
</div></section>`);

  // 03 — rayons: a strip you swipe, three and a half visible.
  if (fams.length) out.push(`<section class="pm-band">${lab("03", "Rayons", "Glisser →")}<div class="pm-swipe pm-rayons">${fams.map((k, i) => `<a href="${familyUrl(k)}">${pimg(coverOf(k), "", { sizes: "100px" }) || '<span class="pm-slot"></span>'}<span class="pm-annot">${String(i + 1).padStart(2, "0")}</span><b>${esc(FAMILIES[k].label)} <span>${n(k)}</span></b></a>`).join("")}</div></section>`);

  // 04 — sélection: the biggest photo of the page, edge to edge.
  if (pick) {
    const used = pick.condition === "occasion";
    out.push(`<section class="pm-band pm-white">${lab("04", "Sélection")}
  ${shownCover(pick) ? `<a class="pm-bleed" href="/p/${esc(pick.slug)}" tabindex="-1" aria-hidden="true">${pimg(pick.cover, "")}<span class="eh-kind annot">${used ? "Photo de cet exemplaire" : "Photo du modèle"}</span></a>` : ""}
  <span class="pick annot strong pm-pick">Pick · ${esc(used ? invRef(pick) : "01A")}${ring()}</span>
  <p class="pm-annot pm-brand">${pick.brand ? `${esc(pick.brand)} · ` : ""}${condOf(pick)}${used && GRADES[pick.grade] ? ` · ${esc(GRADES[pick.grade].label.replace(/ état$/, ""))}` : ""}</p>
  <h2 class="pm-pick-name"><a href="/p/${esc(pick.slug)}">${esc(pick.name)}</a></h2>
  <div class="pm-offer"><b>${fmt(pick.price)} DH</b><span class="avail">${used ? "En stock · exemplaire unique" : pick.stock > 1 ? `En stock · ${pick.stock} disponibles` : "En stock · dernière pièce"}</span><span class="pm-deliv">${ff > 0 ? `+ livraison ${fmt(ff)} DH` : ff === 0 ? "Livraison offerte" : "+ livraison selon la ville"} · ${esc(delay)} · payé après essai</span></div>
  <div class="pm-buy"><form method="post" action="/panier"><input type="hidden" name="id" value="${pick.id}"><input type="hidden" name="action" value="add"><button type="submit" name="go" value="stay" class="eh-btn">Ajouter au panier</button></form><a class="pm-buy-line" href="/p/${esc(pick.slug)}">Fiche</a></div>
</section>`);
  }

  // 05 — arrivages: cards at 60 % of the screen, the next one peeks in.
  const fresh = (h.fresh || []).filter((p) => !pick || p.id !== pick.id).slice(0, 6);
  if (fresh.length) out.push(`<section class="pm-band">${lab("05", "Arrivages", '<a href="/nouveautes">Tout →</a>')}<div class="pm-swipe pm-fresh">${fresh.map((p) => `<a href="/p/${esc(p.slug)}">${pimg(shownCover(p), "", { sizes: "60vw" }) || (needsPhotos(p) ? `<span class="pm-slot pm-refs">${esc(invRef(p))}<br>Photos en préparation</span>` : '<span class="pm-slot"></span>')}<span class="pm-row"><span class="pm-annot">${esc(p.brand || "")}</span><span class="cond ${p.condition === "occasion" ? "occasion" : "neuf"}">${condOf(p)}</span></span><b>${esc(p.name)}</b><span class="pm-price">${fmt(p.price)} DH</span><span class="avail${needsPhotos(p) ? " out" : ""}">${needsPhotos(p) ? "Photos à venir" : p.condition === "occasion" ? "Exemplaire unique" : "En stock"}</span></a>`).join("")}</div></section>`);

  // 06 — notes: the lead note, the others as plain links.
  const gs = h.guideList || [];
  if (gs.length) {
    const [g1, ...more] = gs;
    out.push(`<section class="pm-band">${lab("06", "Notes")}
  <a class="pm-note" href="/guides/${esc(g1.slug)}"><span class="pm-annot">Guide d'achat · N° 01</span><span class="pm-note-t">${esc(g1.title)}</span></a>
  <nav class="pm-links" aria-label="Autres notes">${more.map((g) => `<a href="/guides/${esc(g.slug)}">${esc(g.title)}<span aria-hidden="true">→</span></a>`).join("")}</nav>
</section>`);
  }

  // 07 — the founder, in his own words.
  out.push(`<section class="pm-band">${lab("07", "Le fondateur")}
  <p class="pm-annot pm-city">Casablanca</p>
  <blockquote class="pm-quote"><p>«&nbsp;${quoteHtml(env)}&nbsp;»</p></blockquote>
  <p class="pm-small">${esc(env.SITE?.founder?.short || "")}</p>
  <a class="pm-more" href="/a-propos">À propos de TECHMARE →</a>
</section>`);

  // 08 — how we sell: four facts from the settings, no photo.
  out.push(`<section class="pm-band">${lab("08", "Comment on vend")}<ol class="pm-journey">${serviceJourney(env, rules).map(([t, d], i) => `<li><span class="pm-annot">${String(i + 1).padStart(2, "0")}</span><div><b>${esc(t)}</b><span>${esc(d)}</span></div></li>`).join("")}</ol><a class="pm-more" href="/livraison-retours">Livraison, retours et garantie →</a></section>`);

  // 09 — planche contact: real stock, the chosen frame circled.
  // The circled frame second, so it is in view before any swipe.
  const sheet = chosen ? [...frames.filter((p) => p.id !== chosen.id)] : [...frames];
  if (chosen && frames.some((p) => p.id === chosen.id)) sheet.splice(Math.min(1, sheet.length), 0, chosen);
  out.push(`<section class="pm-band pm-close" aria-labelledby="pm-close">${lab("09", "Planche contact", sheet.length > 2 ? "Glisser →" : "")}
  ${sheet.length ? `<ol class="pm-swipe pm-sheet">${sheet.map((p, i) => `<li${chosen && p.id === chosen.id ? ' class="on"' : ""}><a class="pm-sheet-img" href="/p/${esc(p.slug)}">${pimg(p.cover, name(p), { sizes: "140px" })}${chosen && p.id === chosen.id ? ring() : ""}</a><span class="pm-annot">${String(i + 7).padStart(2, "0")}A${chosen && p.id === chosen.id ? " — choisie" : ""}</span></li>`).join("")}</ol>` : ""}
  <h2 id="pm-close" lang="en">Choose with confidence.<span>Create without compromise.</span></h2>
  <a class="eh-btn-ghost" href="/boutique">Tout le matériel</a>
</section>`);
  return `<div class="pm">${out.join("\n")}</div>`;
}

export function homePage(env, products, f, origin = "", { reviews = [], summary = { count: 0 }, sold = [], partial = false, photos = [], facets = {}, live = [], seen = [], searchNote = "", total = 0, rules = null, home = null } = {}) {
  const { q } = f;
  const filtered = !!(q || f.brand || f.price || f.grade || f.cond || f.mount || f.type || f.sensor || (f.sort && f.sort !== "recent"));
  const showReviews = summary.count >= MIN_REVIEWS_SHOWN;
  const wa = `https://wa.me/${esc(env.WHATSAPP)}?text=${encodeURIComponent(`Bonjour, je cherche : ${q || ""}`)}`;
  const searchEnd = q ? `<div class="search-end"><p><b>Vous ne trouvez pas exactement ce qu'il vous faut ?</b> On peut le chercher pour vous.</p><a class="btn wa-btn" href="${wa}" target="_blank" rel="noopener">${ICONS.whatsapp}Demander « <bdi>${esc(q)}</bdi> » sur WhatsApp</a></div>` : "";

  let body;
  if (!filtered && home) {
    const h = home;
    const on = env.SITE?.sections || [];
    let helpDone = false;
    const helpBlock = () => { if (helpDone) return ""; helpDone = true; return helpLinks(env, rules, h.guideList, { showGuides: on.includes("guides"), showFaq: on.includes("faq") }); };
    // The owner's section switches and order (Backoffice → Storefront) still decide what shows, mapped to the new blocks.
    const blocks = {
      new: () => stockSection(h) + (seen.length ? rail("seen", "Vus récemment", "", seen, "", 0) : ""),
      categories: () => rayonsSection(h),
      used: () => proofSection(env, h),
      best: () => (h.best ? `<section class="sec"><div class="sec-head"><div><h2>${esc(h.best.title)}</h2><p>${esc(h.best.sub)}</p></div></div><div class="grid">${productCards(h.best.list.slice(0, 4)).replace(/fetchpriority="high"/g, 'loading="lazy"')}</div></section>` : ""),
      brands: () => systemsSection(h),
      promo: () => promoBlock(env.SITE?.promo, h.promoImg),
      trust: () => "",
      guides: helpBlock,
      faq: helpBlock,
      reviews: () => (photos.length >= MIN_PHOTOS_SHOWN ? photoWall(photos) : "") + (showReviews ? reviewsSection(reviews, summary, { title: "Ils nous ont fait confiance", more: summary.count > reviews.length }) : ""),
    };
    body = editorialHome(env, h, { rules });
  } else {
    body = `
${q ? `<h1 class="page-title">Résultats pour « <bdi>${esc(q)}</bdi> »</h1>` : `<h1 class="page-title">Sélection</h1>`}
${listSection(env, products, {
  base: "/", f, facets, live,
  title: q ? "Résultats" : "Produits",
  note: `${searchNote}${partial ? `<p class="notice">Pas de résultat exact pour « ${esc(q)} ». Voici les produits les plus proches.</p>` : ""}`,
  empty: q ? `<p>Aucun résultat pour « <bdi>${esc(q)}</bdi> ».</p><div class="popular center">${POPULAR.map((t) => `<a class="chip" href="/?q=${encodeURIComponent(t)}">${esc(t)}</a>`).join("")}</div>` : "",
})}
${searchEnd}`;
  }

  return layout(env, {
    preload: filtered ? "" : heroPreloads(body),
    url: filtered ? "" : `${origin}/`,
    title: q ? `Recherche : ${q}` : "",
    noindex: !!q,
    jsonld: {
      "@context": "https://schema.org",
      "@type": "Store",
      name: env.SHOP_NAME || "TECHMARE",
      url: `${origin}/`,
      telephone: `+${env.WHATSAPP}`,
      address: { "@type": "PostalAddress", addressCountry: "MA" },
      paymentAccepted: "Cash",
      currenciesAccepted: "MAD",
      ...(summary.count ? { aggregateRating: { "@type": "AggregateRating", ratingValue: summary.avg, reviewCount: summary.count, bestRating: 5 } } : {}),
    },
    body,
  });
}

const CITIES = ["Agadir", "Marrakech", "Ouarzazate", "Casablanca", "Rabat", "Fès", "Tanger", "Meknès", "Oujda", "Kénitra", "Tétouan", "Safi", "El Jadida", "Béni Mellal", "Nador", "Laâyoune", "Essaouira", "Taroudant", "Tiznit", "Errachidia"];

// Description: first line as a lead, "•" lines as a list, "Inclus :" line highlighted.
function descHtml(text) {
  const lines = String(text).split("\n").map((l) => l.trim()).filter(Boolean);
  let html = "", list = [];
  const flush = () => { if (list.length) { html += `<ul>${list.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`; list = []; } };
  for (const l of lines) {
    if (/^[•\-*]\s*/.test(l)) { list.push(l.replace(/^[•\-*]\s*/, "")); continue; }
    flush();
    const m = l.match(/^(Inclus|Dans la boîte)\s*:\s*(.*)$/i);
    html += m ? `<p class="incl"><b>${esc(m[1])} :</b> ${esc(m[2])}</p>` : `<p>${esc(l)}</p>`;
  }
  flush();
  return `<div class="desc">${html}</div>`;
}

// Lens facts read from the product name or spec sheet only (nothing guessed): "24-70mm", "f/2.8".
function lensInfo(p) {
  const src = `${p.name} ${p.specs || ""}`;
  const fm = src.match(/(\d{1,3}(?:[.,]\d)?(?:\s*-\s*\d{1,3}(?:[.,]\d)?)?)\s*mm/i);
  const am = src.match(/\bf\s*\/\s*(\d{1,2}(?:[.,]\d{1,2})?(?:\s*-\s*\d{1,2}(?:[.,]\d{1,2})?)?)/i);
  return { focal: fm ? `${fm[1].replace(/\s+/g, "")} mm` : "", aperture: am ? `f/${am[1].replace(/\s+/g, "")}` : "" };
}
// "Inclus : …" / "Dans la boîte : …" line of the description.
const includedOf = (text) => (String(text || "").match(/^\s*(?:Inclus|Dans la boîte)\s*:\s*(.+)$/im) || [])[1]?.trim() || "";

// Used items: one clear condition report, built only from what the shop entered for this unit.
const frDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function conditionReport(env, p, { lens, included, realPhotos, specSheet }) {
  const g = GRADES[p.grade];
  const ins = inspectionFor(p);
  const checksHtml = ins
    ? `<ul class="cr-checks">${ins.rows.map((r) => `<li class="${r.result === "defect" ? "bad" : "ok"}"><b aria-hidden="true">${r.result === "defect" ? "!" : "✓"}</b><span>${esc(r.label)}${r.result === "defect" ? ` : <span class="cr-defect">${esc(r.note)}</span>` : r.note ? ` <span class="muted">(${esc(r.note)})</span>` : ""}</span><span class="sr-only">${r.result === "defect" ? "défaut signalé" : "conforme"}</span></li>`).join("")}</ul>`
    : "";
  const optics = specSheet.find(([, k]) => /optique|lentille|verre|optical/i.test(k));
  const rows = [
    ["Exemplaire", `Réf. ${invRef(p)} <span class="muted">· c'est cet appareil précis que vous recevez</span>`],
    ["Aspect", g ? `<b>${esc(g.label)}</b> <span class="muted">${esc(g.desc)}</span> <a class="what" href="/garantie#etats">Nos états</a>` : "Occasion vérifiée"],
    p.category === "boitier" && p.shutter_count != null && ["Déclenchements", `<b>${fmt(p.shutter_count)}</b> ${wearMeter(p.shutter_count)}`],
    p.category === "objectif" && optics && ["Optique", esc(optics[2])],
    ins && [`Points contrôlés <small>${ins.rows.length}${ins.defects ? ` · ${ins.defects} défaut${ins.defects > 1 ? "s" : ""} signalé${ins.defects > 1 ? "s" : ""}` : ""}</small>`, checksHtml],
    p.notes && ["À savoir", `<span class="cr-defect">${esc(p.notes)}</span>`],
    included && ["Inclus", esc(included)],
    ["Photos", realPhotos ? "Photos réelles de cet exemplaire" : `En préparation : la commande s'ouvre dès qu'elles sont en ligne. <a href="#photos">Les recevoir avant sur WhatsApp</a>`],
    ["Contrôle", `${ins?.date ? `Contrôlé le ${frDate(ins.date)}` : "Testé avant l'envoi"} · garantie ${warrantyUsed(env)} mois · vous testez à la livraison`],
  ].filter(Boolean);
  return `<section class="cond-report" aria-labelledby="cr-title"><h2 id="cr-title">Rapport d'état</h2><dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl></section>`;
}

export function productPage(env, p, origin, { reviews = [], summary = { count: 0 }, similar = [], added = false, kitAdded = false, inCart = new Set(), kit = [], kitTitle = "", alerted = false, alertError = "", delivery = null, related = [], hasFF = false } = {}) {
  enrich(p);
  // A used unit without its own photos: no photo of another unit, and no ordering until its photos are online.
  const soon = needsPhotos(p);
  if (soon) p = { ...p, images: [], credits: [] };
  const fam = FAMILIES[p.category];
  const crumbs = [["Accueil", "/"], [fam?.label || "Boutique", familyUrl(p.category)]];
  if (p.category === "objectif" && p.mount) crumbs.push([MOUNTS[p.mount].label, `/objectifs/${p.mount}`]);
  else if (p.type && TYPES[p.type]) crumbs.push([TYPES[p.type].label, typeUrl(p.type)]);
  const title = fullTitle(p);
  // "Compatible avec": bodies a lens fits / lenses a body takes / models a battery fits.
  const relLinks = related.slice(0, 3).map((r) => `<a href="/p/${esc(r.slug)}">${esc(r.name.replace(/\s*\(.*?\)|\s*\+.*$/g, ""))}</a>`).join(", ");
  const compatHtml =
    p.category === "objectif" && p.mount ? `<p class="compat">Pour appareils ${esc(MOUNTS[p.mount].label)}${relLinks ? ` · en boutique : ${relLinks}` : ""}${p.sensor === "apsc" && hasFF ? `<small>Sur un plein format, l'image est recadrée (mode APS-C).</small>` : ""}</p>`
    : p.category === "boitier" && p.mount ? (related.length ? `<p class="compat">Objectifs compatibles : ${relLinks} · <a href="/objectifs/${p.mount}">voir tout</a></p>` : `<p class="compat">Monture ${esc(MOUNTS[p.mount].label)} · <a href="/objectifs/${p.mount}">objectifs compatibles</a></p>`)
    : p.compat ? `<p class="compat">Compatible avec : ${esc(p.compat)}</p>` : "";
  const months = warrantyOf(env, p);
  const kind = [p.type && TYPES[p.type] ? TYPES[p.type].one : fam?.label, p.category === "boitier" && p.mount ? MOUNTS[p.mount].label : "", p.sensor ? SENSORS[p.sensor] : ""].filter(Boolean).join(" · ");
  const lens = p.category === "objectif" ? lensInfo(p) : {};
  const included = includedOf(p.description);
  const facts = p.category === "objectif" ? [
    ["État", p.condition === "occasion" ? GRADES[p.grade]?.label || "Occasion vérifiée" : "Neuf"],
    p.mount && ["Monture", MOUNTS[p.mount].label, p.sensor ? SENSORS[p.sensor] : ""],
    lens.focal && ["Focale", lens.focal],
    lens.aperture && ["Ouverture", lens.aperture],
    ["Garantie", `${months} mois`],
  ].filter(Boolean).slice(0, 4) : [
    p.condition === "occasion" ? ["État", GRADES[p.grade]?.label || "Occasion vérifiée"] : ["État", "Neuf"],
    p.condition === "occasion" && p.shutter_count != null ? ["Déclenchements", `${fmt(p.shutter_count)}`, shutterWear(p.shutter_count)?.[0]] : p.mount ? ["Monture", MOUNTS[p.mount].label, p.sensor ? SENSORS[p.sensor] : ""] : p.type ? ["Type", TYPES[p.type].one] : null,
    p.condition === "occasion" && p.shutter_count != null && p.mount ? ["Monture", MOUNTS[p.mount].label, p.sensor ? SENSORS[p.sensor] : ""] : null,
    ["Garantie", `${months} mois`],
  ].filter(Boolean).slice(0, 4);
  const deliveryHtml = !delivery ? "" : delivery.flat && delivery.fee > 0 ? `<p class="deliv">${ICONS.truck}<span>+ livraison <b>${fmt(delivery.fee)} DH</b> partout au Maroc · ${esc(env.DELIVERY_DELAY || "24 à 48 h")}${delivery.freeOver ? `, offerte dès ${fmt(delivery.freeOver)} DH` : ""}</span></p>`
    : delivery.fee === 0 ? `<p class="deliv">${ICONS.truck}<span><b>Livraison offerte</b>${delivery.city ? ` à ${esc(delivery.city)}` : ""}</span></p>`
    : delivery.fee != null ? `<p class="deliv">${ICONS.truck}<span>+ livraison <b>${fmt(delivery.fee)} DH</b>${delivery.city ? ` à ${esc(delivery.city)} · <a href="/panier#commande">changer</a>` : delivery.varies ? " (selon la ville)" : ""}${delivery.freeOver ? `, offerte dès ${fmt(delivery.freeOver)} DH` : ""}</span></p>`
    : `<p class="deliv">${ICONS.truck}<span>Livraison partout au Maroc, ${delivery.inCart ? "frais affichés dans le panier selon votre ville" : "frais annoncés à la confirmation"}</span></p>`;
  const gallery = p.images.length
    ? p.images
        .map(
          (id, i) => `<img id="photo-${i + 1}" src="/img/${id}" srcset="/img/${id}/m 800w, /img/${id} 1400w" sizes="(min-width: 860px) 560px, 100vw"
          width="1400" height="1400" alt="${esc(p.name)} — photo ${i + 1}" decoding="async"${i ? ` loading="lazy"` : ` fetchpriority="high"`}>`
        )
        .join("")
    : soon ? photosSoon(p) : PLACEHOLDER;
  const waText = encodeURIComponent(`Bonjour, je suis intéressé(e) par : ${p.name} (${fmt(p.price)} DH)\n${origin}/p/${p.slug}`);
  const realPhotos = p.images.length > 0 && !p.demo && (p.credits || []).length < p.images.length;
  const save = savings(p);
  const specSheet = String(p.specs || "").split("\n").map((l) => l.match(/^\s*([^:]{1,40}?)\s*:\s*(.+?)\s*$/)).filter(Boolean);
  const specs = [
    p.brand && ["Marque", `<a href="/marque/${esc(brandSlug(p.brand))}">${esc(p.brand)}</a>`],
    ["Catégorie", `<a href="${familyUrl(p.category)}">${esc(CATEGORIES[p.category] || p.category)}</a>${p.type && TYPES[p.type] ? ` › <a href="${typeUrl(p.type)}">${esc(TYPES[p.type].label)}</a>` : ""}`],
    p.mount && ["Monture", `<a href="/systeme/${p.mount}">${esc(MOUNTS[p.mount].label)}</a>${p.sensor ? ` · ${SENSORS[p.sensor]}` : ""}`],
    // État is in the facts grid and the condition report; stock is under the price: not repeated here.
  ].filter(Boolean);
  const waPhotos = `https://wa.me/${esc(env.WHATSAPP)}?text=${encodeURIComponent(`Bonjour, pouvez-vous m'envoyer les photos de cet exemplaire : ${p.name} (${invRef(p)}) ?\n${origin}/p/${p.slug}`)}`;
  const buy =
    p.stock > 0 && soon
      ? `<div class="soon-box" id="photos"><p><b>Les photos de cet exemplaire arrivent.</b> La commande s'ouvre dès qu'elles sont en ligne. On peut vous les envoyer avant, sur WhatsApp.</p>
      <a class="btn wa-btn" href="${waPhotos}" target="_blank" rel="noopener">${ICONS.whatsapp}Recevoir les photos sur WhatsApp</a>
      <button type="button" class="btn ghost" disabled>Commander — après les photos</button></div>`
    : p.stock > 0
      ? `<form class="buy" method="post" action="/panier">
      <input type="hidden" name="id" value="${p.id}">
      <input type="hidden" name="action" value="add">
      ${p.stock > 1 ? `<div class="qty"><label for="qty">Quantité</label>
        <div class="stepper" data-stepper>
          <button type="button" data-step="-1" aria-label="Retirer un" disabled>−</button>
          <input id="qty" name="qty" type="number" inputmode="numeric" min="1" max="${Math.min(p.stock, 10)}" value="1">
          <button type="button" data-step="1" aria-label="Ajouter un">+</button>
        </div>
        <small class="qty-left${p.stock <= 5 ? " low" : ""}">${p.stock <= 5 ? `Plus que ${p.stock} en stock` : `${p.stock} en stock`}</small></div>` : ""}
      <button type="submit" name="go" value="stay" class="btn ghost">Ajouter au panier</button>
      <button type="submit" name="go" value="checkout" class="btn primary-btn">Commander<small>Paiement à la livraison</small></button>
    </form>`
      : alerted
        ? `<div class="sold-box ok" id="alerte" role="status"><b>✓ C'est noté !</b> On vous prévient sur WhatsApp dès qu'il revient, ou dès qu'on trouve un modèle équivalent.</div>`
        : `<form class="sold-box alert-form" id="alerte" method="post" action="/alerte">
      <b>Cet article est vendu.</b>
      <span>Laissez votre numéro : on vous prévient sur WhatsApp dès qu'il revient, ou dès qu'on trouve un équivalent.</span>
      ${alertError ? `<p class="error">${esc(alertError)}</p>` : ""}
      <input type="hidden" name="product_id" value="${p.id}">
      <div class="alert-row">
        <input name="phone" type="tel" inputmode="tel" required maxlength="20" placeholder="06 12 34 56 78" autocomplete="tel" aria-label="Votre numéro WhatsApp">
        <button type="submit" class="btn btn-primary">Prévenez-moi</button>
      </div>
      <input name="name" maxlength="60" placeholder="Prénom (facultatif)" autocomplete="given-name" aria-label="Prénom">
      <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    </form>`;

  const jsonld = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    ...(p.brand ? { brand: { "@type": "Brand", name: p.brand } } : {}),
    description: p.description || p.name,
    image: p.images.map((id) => `${origin}/img/${id}`),
    sku: `TM-${p.id}`,
    itemCondition: p.condition === "neuf" ? "https://schema.org/NewCondition" : "https://schema.org/UsedCondition",
    offers: {
      "@type": "Offer",
      url: `${origin}/p/${p.slug}`,
      priceCurrency: "MAD",
      price: p.price,
      availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/SoldOut",
      itemCondition: p.condition === "neuf" ? "https://schema.org/NewCondition" : "https://schema.org/UsedCondition",
      seller: { "@type": "Organization", name: env.SHOP_NAME || "TECHMARE" },
      shippingDetails: { "@type": "OfferShippingDetails", shippingDestination: { "@type": "DefinedRegion", addressCountry: "MA" } },
    },
    ...(summary.count
      ? {
          aggregateRating: { "@type": "AggregateRating", ratingValue: summary.avg, reviewCount: summary.count, bestRating: 5 },
          review: reviews.slice(0, 5).map((r) => ({
            "@type": "Review",
            reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5 },
            author: { "@type": "Person", name: r.name },
            datePublished: String(r.created_at).slice(0, 10),
            ...(r.text ? { reviewBody: r.text } : {}),
          })),
        }
      : {}),
  };
  return layout(env, {
    jsonld: [jsonld, crumbsLd(crumbs, origin)],
    tabs: false,
    // SEO title: "Sony A7 IV (boîtier nu) d'occasion au Maroc" / "Canon EOS 2000D + 18-55mm neuf au Maroc"
    title: `${title} ${p.condition === "occasion" ? "d'occasion" : "neuf"} au Maroc`,
    description: `${fmt(p.price)} DH · ${String(p.description || "").split("\n")[0].slice(0, 120)} Livraison partout au Maroc, paiement à la livraison.`.slice(0, 160),
    image: p.images[0] ? `${origin}/img/${p.images[0]}` : "",
    url: `${origin}/p/${p.slug}`,
    body: `
${crumbsHtml(crumbs)}
${added ? `<div class="added" role="status">✓ Ajouté au panier. <a href="/panier">Voir le panier</a></div>` : ""}
<article class="product">
  <div class="media">
    <div class="vf-frame crop">${realPhotos ? `<span class="photo-real">📷 Photos réelles de l'article</span>` : ""}<div class="gallery" tabindex="0" aria-label="Photos du produit — touchez pour agrandir">${gallery}</div></div>
    <p class="frame-id p-frame"><span>${esc(p.condition === "occasion" ? invRef(p) : "01A")}</span><span>${esc(p.brand ? `${p.brand} ${p.name}` : p.name)}</span><span>${fmt(p.price)} DH</span></p>
    ${!realPhotos && !soon ? `<p class="photo-note">Photo d'illustration. <a href="https://wa.me/${esc(env.WHATSAPP)}?text=${encodeURIComponent(`Bonjour, pouvez-vous m'envoyer des photos de l'article réel : ${p.name} ?\n${origin}/p/${p.slug}`)}" target="_blank" rel="noopener">Demandez des photos de l'article sur WhatsApp</a></p>` : ""}
    ${p.credits && p.credits.length ? `<p class="credits">${p.credits.map((c) => `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.credit)}</a>`).join("<br>")}</p>` : ""}
    ${p.images.length > 1 ? `<nav class="thumbs" aria-label="Choisir une photo">${p.images.map((id, i) => `<a href="#photo-${i + 1}" aria-label="Photo ${i + 1}"><img src="/img/${id}/t" width="480" height="480" alt="" loading="lazy" decoding="async"></a>`).join("")}</nav>` : ""}
  </div>
  <div class="details">
    <div class="p-head">
      <div class="badges inline"><span class="badge ${p.condition === "occasion" ? "occasion" : "neuf"}">${p.condition === "occasion" ? `Occasion vérifiée${GRADES[p.grade] ? ` · ${esc(GRADES[p.grade].label)}` : ""}` : "Neuf"}</span>${badges(p)}</div>
      ${p.brand ? `<a class="brand-name annot" href="/marque/${esc(brandSlug(p.brand))}">${esc(p.brand)}</a>` : ""}
      <h1>${esc(p.name)}${p.category === "objectif" && p.mount ? ` <span class="h1-mount">Monture ${esc(MOUNTS[p.mount].label)}</span>` : ""}</h1>
      ${kind ? `<p class="p-kind">${esc(kind)}</p>` : ""}
      ${String(p.description || "").split("\n")[0].trim() ? `<p class="serif it p-lead">${esc(String(p.description).split("\n")[0].trim())}</p>` : ""}
      ${summary.count ? `<a class="mini-score" href="#avis-title">${stars(summary.avg)} <span>${summary.count} avis</span></a>` : ""}
    </div>
    <div class="pricebox">
      <div class="row big">${price(p)}</div>
      ${save ? `<p class="saving">Prix neuf : ${fmt(p.new_price)} DH · <b>vous économisez ${fmt(save)} DH</b> (−${Math.round((save / p.new_price) * 100)} %)</p>` : ""}
      <p class="stock-line${p.stock > 0 && !soon ? " ok" : ""}">${p.stock <= 0 ? "Vendu" : soon ? "<b>Exemplaire unique</b> · photos réelles en préparation" : p.condition === "occasion" ? "<b>En stock</b> · exemplaire unique : c'est cet appareil, dans cet état, que vous recevez" : p.stock <= 3 ? `<b>En stock</b> · plus que ${p.stock}` : "<b>En stock</b> · prêt à partir"}</p>
      ${p.stock > 0 ? deliveryHtml : ""}
    </div>
    ${buy}
    <div class="ask-row">
      <a class="wa-ask" href="https://wa.me/${esc(env.WHATSAPP)}?text=${waText}" target="_blank" rel="noopener">${ICONS.whatsapp}<span>Une question ? <b>Écrire sur WhatsApp</b></span></a>
      ${cmpBtn(p, "cmp cmp-lg")}
      ${favBtn(p, "fav fav-lg")}
    </div>
    <section class="qa" aria-labelledby="qa-ess"><h2 id="qa-ess">L'essentiel</h2>
      <dl class="facts spec-rows">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd${k === "Déclenchements" ? ' class="num"' : ""}>${esc(v)}</dd>`).join("")}</dl>
    </section>
    ${p.condition === "occasion" ? conditionReport(env, p, { lens, included, realPhotos, specSheet }) : ""}
    ${compatHtml || kit.length ? `<section class="qa" aria-labelledby="qa-compat"><h2 id="qa-compat">Compatibilité</h2>
      ${compatHtml}
      ${p.mount && MOUNTS[p.mount] && ["boitier", "objectif"].includes(p.category) ? `<p class="fine left"><a href="/systeme/${p.mount}">Tout le matériel ${esc(MOUNTS[p.mount].label)} en stock</a></p>` : ""}
    </section>` : ""}
    ${kit.length ? `<section class="kit qa" id="kit" aria-labelledby="kit-title">
      <h2 id="kit-title">${esc(kitTitle || "Complétez votre kit")}</h2>
      ${kitAdded ? `<div class="added" role="status">✓ Ajouté au panier. <a href="/panier">Voir le panier</a></div>` : ""}
      <ul>${kit.map((k) => `<li>
        <a href="/p/${esc(k.slug)}" class="kit-img" tabindex="-1" aria-hidden="true">${shownCover(k) ? `<img src="/img/${k.cover}/t" width="480" height="480" alt="" loading="lazy" decoding="async">` : PLACEHOLDER}</a>
        <a href="/p/${esc(k.slug)}" class="kit-name">${esc([k.brand, k.name].filter(Boolean).join(" "))}<span>${fmt(k.price)} DH</span></a>
        ${inCart.has(k.id) ? `<a class="in-cart" href="/panier" aria-label="${esc(k.name)} est dans le panier">✓ Dans le panier</a>` : `<form method="post" action="/panier"><input type="hidden" name="id" value="${k.id}"><input type="hidden" name="action" value="add"><input type="hidden" name="back" value="${esc(p.slug)}"><button type="submit" name="go" value="stay" aria-label="Ajouter ${esc(k.name)} au panier">+ Ajouter</button></form>`}
      </li>`).join("")}</ul>
    </section>` : ""}
    <section class="qa" aria-labelledby="qa-guar"><h2 id="qa-guar">Vos garanties</h2>${trustBlock(env, p)}</section>
    ${p.description || specSheet.length || specs.length ? `<section class="qa" aria-labelledby="qa-desc"><h2 id="qa-desc">En détail</h2>
      ${p.description ? descHtml(p.description) : ""}
      <details class="spec-sheet"${specSheet.length && specSheet.length <= 4 ? " open" : ""}><summary>Caractéristiques${specSheet.length ? ` <span class="muted">(${specSheet.length + specs.length})</span>` : ""}</summary><table>${specs.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join("")}${specSheet.map(([, k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table></details>
    </section>` : ""}
    ${p.stock > 0 && ["boitier", "objectif"].includes(p.category) ? `<a class="trade-in" href="https://wa.me/${esc(env.WHATSAPP)}?text=${encodeURIComponent(`Bonjour, je voudrais échanger mon matériel contre : ${[p.brand, p.name].filter(Boolean).join(" ")} (${fmt(p.price)} DH)
${origin}/p/${p.slug}

Mon matériel : (modèle, état, accessoires)`)}" target="_blank" rel="noopener">${ICONS.swap || "⇄"}<span>Vous avez un ancien appareil ou objectif ? <b>Proposez un échange</b></span></a>` : ""}
  </div>
</article>
${reviewsSection(reviews, summary, { title: "Avis sur ce produit" })}
${p.stock > 0 && !soon ? `<div class="buybar" id="buybar" hidden>
  <form method="post" action="/panier"><input type="hidden" name="id" value="${p.id}"><input type="hidden" name="action" value="add">
  <button type="submit" name="go" value="stay" class="btn ghost">Ajouter au panier</button>
  <button type="submit" name="go" value="checkout" class="btn primary-btn">Commander<small>Paiement à la livraison</small></button></form>
</div>` : ""}
<script type="application/json" id="seen-id">${p.id}</script>
<script src="/product.js?v=7" defer></script>
${similar.length ? `<section class="similar"><h2>Vous aimerez aussi</h2><div class="grid">${productCards(similar).replace(/fetchpriority="high"/g, 'loading="lazy"')}</div></section>` : ""}`,
  });
}

// A fresh random token for each drawing of the checkout form (see placeOrder).
const checkoutToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function cartPage(env, { items, total, notes }, { error = "", form = {}, rules = { default: null, freeOver: null, cities: [] }, fee = null, savedCity = "", suggest = [] } = {}) {
  if (!form.city && savedCity) form = { ...form, city: savedCity };
  const subtotal = total;
  const feeText = (f) => (f === null ? "Selon la ville" : f === 0 ? "Gratuite" : `${fmt(f)} DH`);
  const freeAnyway = rules.freeOver !== null && subtotal >= rules.freeOver;
  const flat = flatFee(rules);
  const shownFee = freeAnyway ? 0 : flat !== null ? flat : form.city ? fee : null; // one fee everywhere: shown at once; else once a city is given
  const grand = subtotal + (shownFee || 0);
  const rulesJson = esc(JSON.stringify({ d: rules.default, f: rules.freeOver, c: rules.cities.map((c) => [c.key, c.fee]), s: subtotal }));
  const cityList = [...new Set([...rules.cities.map((c) => c.city), ...CITIES])].sort((a, b) => a.localeCompare(b, "fr"));
  const inList = !form.city || cityList.some((c) => c.toLowerCase() === String(form.city).toLowerCase());
  const toFree = rules.freeOver !== null && subtotal < rules.freeOver ? rules.freeOver - subtotal : 0;
  const line = ({ product: p, qty }) => `<li class="line">
    <a href="/p/${esc(p.slug)}" class="line-img">${p.images[0] ? `<img src="/img/${p.images[0]}/t" width="480" height="480" alt="" loading="lazy">` : PLACEHOLDER}</a>
    <div class="line-info">
      <a href="/p/${esc(p.slug)}" class="line-name">${esc(p.brand && !p.name.toLowerCase().includes(String(p.brand).toLowerCase()) ? `${p.brand} ${p.name}` : p.name)}</a>
      <span class="line-cond ${p.condition}">${esc(condText(p))}</span>
      <div class="line-qty">
        <form method="post" action="/panier"><input type="hidden" name="id" value="${p.id}"><button name="action" value="dec" aria-label="Retirer un">−</button></form>
        <span aria-label="Quantité">${qty}</span>
        <form method="post" action="/panier"><input type="hidden" name="id" value="${p.id}"><button name="action" value="inc" aria-label="Ajouter un"${qty >= Math.min(p.stock, 10) ? " disabled" : ""}>+</button></form>
        <form method="post" action="/panier" class="rm-form"><input type="hidden" name="id" value="${p.id}"><button name="action" value="remove" class="link">Retirer</button></form>
      </div>
    </div>
    <b class="line-total">${fmt(p.price * qty)} DH</b>
  </li>`;
  const v = (k) => esc(form[k] || "");
  return layout(env, {
    title: "Panier",
    noindex: true,
    body: `${crumbsHtml([["Accueil", "/"], ["Panier", "/panier"]])}
<h1 class="page-title">Votre panier</h1>
${notes.map((n) => `<p class="notice">${esc(n)}</p>`).join("")}
${items.length
  ? `<div class="cart">
  <div class="cart-items">
  <h2 class="step-h" data-n="1">Vos articles</h2>
  <ul class="lines">${items.map(line).join("")}</ul>
  <ul class="cart-reassure">
    <li>${ICONS.cash}Rien à payer maintenant : vous payez le livreur, en espèces.</li>
    <li>${ICONS.eye}Vous ouvrez et testez le colis avant de payer.</li>
    <li>${ICONS.shield}Garantie ${esc(warrantySummary(env))}, test avant paiement.</li>
  </ul>
  <p class="fine left"><a href="/boutique">← Continuer mes achats</a></p>
  </div>
  <form class="order checkout" method="post" action="/commande" id="commande" data-rules="${rulesJson}" novalidate>
    <input type="hidden" name="ot" value="${checkoutToken()}">
    <input type="hidden" name="seen" value="${esc(items.map((i) => `${i.product.id}:${i.product.price}:${i.qty}`).join(","))}">
    <div class="sum-lines">
      <div><span>Sous-total</span><b>${fmt(subtotal)} DH</b></div>
      <div><span>Livraison${flat !== null ? ` <small>(partout au Maroc)</small>` : ""}${rules.freeOver !== null && subtotal < rules.freeOver ? ` <small>(offerte dès ${fmt(rules.freeOver)} DH)</small>` : ""}</span><b id="fee">${feeText(shownFee)}</b></div>
    </div>
    <div class="sum"><span>Total</span><b id="grand">${fmt(grand)} DH</b></div>
    ${toFree ? `<div class="free-bar"><span>Plus que <b>${fmt(toFree)} DH</b> pour la livraison offerte</span><progress max="${rules.freeOver}" value="${subtotal}" aria-hidden="true"></progress></div>` : rules.freeOver !== null ? `<p class="free-ok">✓ Livraison offerte sur cette commande</p>` : ""}
    <p class="fine left" id="fee-note"${shownFee === null ? "" : " hidden"}>Indiquez votre ville pour voir les frais de livraison${rules.default === null ? ", ou ils vous seront annoncés à l'appel de confirmation" : ""}. Vous testez avant de payer.</p>
    <h2 class="step-h" data-n="2">Livraison et coordonnées</h2>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
    <label>Nom complet<input name="name" required maxlength="80" autocomplete="name" value="${v("name")}" aria-describedby="name-err"><small class="field-err" id="name-err" hidden>Indiquez votre nom.</small></label>
    <label>Téléphone<input name="phone" type="tel" required inputmode="tel" placeholder="06 12 34 56 78" autocomplete="tel" value="${v("phone")}" aria-describedby="phone-err"><small class="field-err" id="phone-err" hidden>Numéro marocain de 10 chiffres, par exemple 06 12 34 56 78.</small></label>
    <label>Ville<select name="city" id="city-sel" required autocomplete="address-level2" aria-describedby="city-err">
      <option value="">Choisissez votre ville</option>
      ${cityList.map((c) => `<option value="${esc(c)}"${inList && String(form.city || "").toLowerCase() === c.toLowerCase() ? " selected" : ""}>${esc(c)}</option>`).join("")}
      <option value="__autre"${!inList ? " selected" : ""}>Autre ville…</option>
    </select><small class="field-err" id="city-err" hidden>Choisissez votre ville.</small></label>
    <label id="city-other"${inList ? " hidden" : ""}><span>Votre ville</span><input name="city_other" maxlength="60" value="${inList ? "" : v("city")}" placeholder="Ex : Azrou" aria-describedby="city_other-err"><small class="field-err" id="city_other-err" hidden>Écrivez le nom de votre ville.</small></label>
    <label><span>Adresse <small>quartier, rue, ou un repère</small></span><input name="address" required maxlength="200" autocomplete="street-address" placeholder="Ex : Hay Dakhla, rue 12, près de la mosquée" value="${v("address")}" aria-describedby="address-err"><small class="field-err" id="address-err" hidden>Indiquez un quartier, une rue ou un repère pour le livreur.</small></label>
    <label><span>Remarque <small>(facultatif)</small></span><textarea name="note" rows="2" maxlength="300">${v("note")}</textarea></label>
    <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <button type="submit" id="pay">Confirmer la commande</button>
    <p class="fine">Rien à payer maintenant. On vous appelle pour confirmer. À la livraison, vous testez : si ça ne vous va pas, vous refusez le colis sans rien payer.</p>
    <a class="quote-link" href="https://wa.me/${esc(env.WHATSAPP)}?text=${encodeURIComponent(`Bonjour, je voudrais un devis pour mon entreprise :
${items.map((i) => `• ${i.qty} × ${[i.product.brand, i.product.name].filter(Boolean).join(" ")} (${fmt(i.product.price)} DH)`).join("\n")}
Total : ${fmt(total)} DH

Raison sociale :
ICE :
Ville :`)}" target="_blank" rel="noopener">Pour une entreprise ? Demandez un devis ou une facture</a>
  </form>
</div>
<script src="/shop.js?v=8" defer></script>`
  : `<div class="empty-cart"><p>Votre panier est vide.</p><a class="btn" href="/boutique">Voir tout le matériel</a></div>
${suggest.length ? `<section class="similar cart-suggest"><h2>En stock maintenant</h2><div class="grid">${productCards(suggest).replace(/fetchpriority="high"/g, 'loading="lazy"')}</div></section>` : ""}`}`,
  });
}

export function reviewsPage(env, reviews, summary, origin) {
  return layout(env, {
    title: "Avis clients",
    description: summary.count ? `Note moyenne ${summary.avg}/5 sur ${summary.count} avis de clients vérifiés.` : "Avis de nos clients.",
    url: `${origin}/avis`,
    body: `${crumbsHtml([["Accueil", "/"], ["Avis clients", "/avis"]])}` + (summary.count
      ? `<div class="info-wide">${reviewsSection(reviews, summary, { title: "Avis clients" })}
  <p class="note">Seuls les clients ayant reçu leur commande peuvent laisser un avis, grâce à un lien personnel envoyé après la livraison.</p></div>`
      : `<section class="thanks"><h1>Avis clients</h1><p>Les premiers avis arrivent bientôt. Seuls les clients ayant reçu leur commande peuvent en laisser un.</p><a class="btn" href="/">Retour à la boutique</a></section>`),
  });
}

export function reviewFormPage(env, order, items, { error = "", done = false } = {}) {
  const body = done
    ? `<section class="thanks"><div class="check">✓</div><h1>Merci pour votre avis !</h1><p>Il sera publié après une rapide vérification.</p><a class="btn" href="/">Retour à la boutique</a></section>`
    : `<form class="order review-form" method="post" enctype="multipart/form-data">
  <h1>Votre avis compte</h1>
  <p class="fine left">Commande ${esc(order.ref)} : ${items.map((i) => esc(i.name)).join(", ")}</p>
  ${error ? `<p class="error">${esc(error)}</p>` : ""}
  <fieldset class="rate">
    <legend>Votre note</legend>
    <div class="rate-stars">${[5, 4, 3, 2, 1].map((n) => `<input type="radio" id="r${n}" name="rating" value="${n}" required><label for="r${n}" title="${n} sur 5"><span class="sr-only">${n} étoile${n > 1 ? "s" : ""}</span><svg viewBox="0 0 24 24" width="36" height="36" aria-hidden="true"><path d="m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8L12 2.8Z"/></svg></label>`).join("")}</div>
  </fieldset>
  <label><span>Votre commentaire <small>(facultatif)</small></span><textarea name="text" rows="4" maxlength="1000" placeholder="Qualité du matériel, livraison, échange avec nous…"></textarea></label>
  <label>Prénom affiché<input name="name" maxlength="40" value="${esc(order.customer_name.split(" ")[0])}"></label>
  <label><span>Une photo de votre matériel <small>(facultatif)</small></span><input type="file" name="photo" accept="image/jpeg,image/png,image/webp" data-shrink></label>
  <button type="submit">Publier mon avis</button>
  <p class="fine">Votre ville et votre prénom seront affichés, avec votre photo si vous en ajoutez une. Jamais votre téléphone.</p>
</form>
<script src="/review.js?v=1" defer></script>`;
  return layout(env, { title: "Donner mon avis", noindex: true, body });
}

export function thanksPage(env, order, items = []) {
  const waText = encodeURIComponent(
    `Bonjour, je confirme ma commande ${order.ref} : ${items.map((i) => `${i.name}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", ") || order.product_name} (${fmt(order.total ?? order.price)} DH). Livraison à ${order.city}.`
  );
  return layout(env, {
    title: "Commande reçue",
    noindex: true,
    body: `
<section class="thanks">
  <div class="check">✓</div>
  <h1>Merci ${esc(order.customer_name.split(" ")[0])} !</h1>
  <p>Votre commande <b>${esc(order.ref)}</b> est bien reçue.</p>
  <a class="btn wa wa-main" href="https://wa.me/${esc(env.WHATSAPP)}?text=${waText}" target="_blank" rel="noopener">${ICONS.whatsapp}Confirmer sur WhatsApp</a>
  <p class="muted">Un message déjà rempli avec votre commande : vous gardez une trace écrite, et on confirme plus vite. Sinon, on vous appelle au <b>${esc(order.phone)}</b>.</p>
  <div class="recap">
    ${items.map((i) => `<div><span>${esc(i.name)}${i.qty > 1 ? ` ×${i.qty}` : ""}</span><b>${fmt(i.price * i.qty)} DH</b></div>`).join("")}
    <div><span>Livraison</span><b>${order.delivery_fee == null ? "Annoncée à l'appel" : order.delivery_fee ? `${fmt(order.delivery_fee)} DH` : "Gratuite"}</b></div>
    <div><span>Total</span><b>${fmt(order.total ?? order.price)} DH</b></div>
    <div><span>Ville</span><b>${esc(order.city)}</b></div>
    <div><span>Paiement</span><b>À la livraison</b></div>
  </div>
  <div class="ref-box"><span>Numéro de commande</span><b id="order-ref">${esc(order.ref)}</b><button type="button" class="btn ghost btn-sm" data-copy="${esc(order.ref)}">Copier</button></div>
  <p class="fine">Gardez-le : avec votre téléphone, il permet de <a href="/suivi?ref=${encodeURIComponent(order.ref)}">suivre votre commande</a> à tout moment.</p>
  <section class="next-steps" aria-labelledby="next-h">
    <h2 id="next-h" class="annot">Et maintenant</h2>
    <ol>
      <li><b>On vous appelle pour confirmer</b><span>au ${esc(order.phone)}, ou sur WhatsApp si vous nous avez écrit.</span></li>
      <li><b>On expédie</b><span>Livraison en ${esc(env.DELIVERY_DELAY || "24 à 48 h")} après confirmation.</span></li>
      <li><b>Vous payez à la réception</b><span>en espèces au livreur. Si le colis ne vous convient pas, vous pouvez le refuser sans rien payer.</span></li>
    </ol>
  </section>
  <p class="fine">Une question ? <a href="/aide">Aide et contact</a></p>
  <a class="link" href="/">Continuer mes achats</a>
</section>`,
  });
}

export function messagePage(env, title, text, status = 200) {
  return new Response(
    layout(env, { title, body: `<section class="thanks"><h1>${esc(title)}</h1><p>${esc(text)}</p><a class="btn" href="/">Retour à la boutique</a></section>` }),
    { status, headers: { "content-type": "text/html; charset=utf-8" } }
  );
}

// ---------- Backoffice pages (English) ----------
const BO = { lang: "en", noindex: true };

export function codePage(env, { challenge, error = "" }) {
  return layout(env, {
    ...BO,
    title: "Two-step verification",
    body: `
<form class="order login" method="post" action="/admin/login">
  <h2>Two-step verification</h2>
  <p class="fine left">Open your authenticator app and enter the 6-digit code.</p>
  ${error ? `<p class="error">${esc(error)}</p>` : ""}
  <input type="hidden" name="challenge" value="${esc(challenge)}">
  <label>Code<input name="code" pattern="[0-9 ]{6,7}|[A-Za-z0-9]{4}-[A-Za-z0-9]{4}" maxlength="9" autocomplete="one-time-code" required autofocus></label>
  <p class="fine left">Lost your phone? Type one of your recovery codes (abcd-efgh) instead.</p>
  <button type="submit">Verify</button>
  <a class="link" href="/admin">Cancel</a>
</form>`,
  });
}

export function loginPage(env, { error = "", email = "" } = {}) {
  return layout(env, {
    ...BO,
    title: "Sign in",
    body: `
<form class="order login" method="post" action="/admin/login" autocomplete="on">
  <h2>Backoffice</h2>
  ${error ? `<p class="error">${esc(error)}</p>` : ""}
  <label>Email<input type="email" name="email" required value="${esc(email)}" autocomplete="username" autofocus></label>
  <label>Password<input type="password" name="password" required autocomplete="current-password"></label>
  <button type="submit">Sign in</button>
</form>`,
  });
}

export function setupPage(env, error = "") {
  return layout(env, {
    ...BO,
    title: "Setup",
    body: `
<form class="order login" method="post" action="/admin/setup">
  <h2>Create the owner account</h2>
  ${!env.SETUP_KEY ? `<p class="error">First add the SETUP_KEY secret in Cloudflare (Settings → Variables and Secrets).</p>` : ""}
  ${error ? `<p class="error">${esc(error)}</p>` : ""}
  <label>Setup key<input type="password" name="setup_key" required autocomplete="off"></label>
  <label>Name<input name="name" required maxlength="60"></label>
  <label>Email<input type="email" name="email" required autocomplete="username"></label>
  <label><span>Password <small>(10 characters min.)</small></span><input type="password" name="password" required minlength="10" autocomplete="new-password"></label>
  <button type="submit">Create account</button>
  <p class="fine">This page turns itself off once the first account exists.</p>
</form>`,
  });
}

export function adminPage(env, user, csrf) {
  // What this person's role allows (src/roles.js): the screens hide the rest; the server refuses it anyway.
  const config = { user: { ...user, perms: permsOf(user), role_label: roleLabel(user.role), need_2fa: needs2fa(user, env) && !user.totp_enabled }, csrf, shop: env.SHOP_NAME || "TECHMARE", delay: env.DELIVERY_DELAY || "24 à 48 h", checklists: CHECKLISTS, results: RESULTS };
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Backoffice — ${esc(env.SHOP_NAME)}</title>
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="/favicon.svg?v=2" type="image/svg+xml">
<link rel="stylesheet" href="${CSS_URL}">
<link rel="stylesheet" href="/admin.css?v=24">
</head><body class="admin ops">
<div class="ops-shell">
<aside class="ops-side" aria-label="Operations">
  <a href="/" class="ops-brand" aria-label="View the store"><b>TECHMARE</b><span class="ops-dot" aria-hidden="true"></span></a>
  <p class="ops-sub">Operations</p>
  <button type="button" class="ops-menu" id="menubtn" aria-expanded="false" aria-controls="opsnav"><span id="menucur">Menu</span><span class="badge" id="menubadge" hidden></span><span class="ops-burger" aria-hidden="true"></span></button>
  <div class="ops-nav" id="opsnav">
    <nav id="tabs" aria-label="Backoffice"></nav>
    <div class="ops-navfoot">
      <p class="ops-who">${esc(user.name || user.email)} · ${esc(roleLabel(user.role))}</p>
      <a class="ops-link" href="/" target="_blank" rel="noopener">View store ↗</a>
      <form method="post" action="/admin/logout"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="signout" type="submit">Sign out</button></form>
    </div>
  </div>
</aside>
<div class="ops-main">
<header class="ops-top">
  <form class="ops-search" id="gsearch" role="search"><label class="sr-only" for="gq">Search everything</label><input id="gq" type="search" placeholder="Search orders, products, TM-U refs, customers…" autocomplete="off"><kbd>/</kbd></form>
  <a class="ops-link ops-top-link" href="/" target="_blank" rel="noopener">View store ↗</a>
  <span class="ops-user">${esc(user.name || user.email)} · ${esc(roleLabel(user.role))}</span>
  <form class="ops-out" method="post" action="/admin/logout"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="signout" type="submit">Sign out</button></form>
</header>
<main id="app"><p class="empty">Loading…</p></main>
</div></div>
<script type="application/json" id="tm-config">${JSON.stringify(config).replace(/</g, "\\u003c")}</script>
<script src="/admin.js?v=32" type="module"></script>
</body></html>`;
}

export function favoritesPage(env, products) {
  return layout(env, {
    title: "Mes favoris",
    noindex: true,
    body: `${crumbsHtml([["Accueil", "/"], ["Mes favoris", "/favoris"]])}<h1 class="page-title">Mes favoris</h1>
${products.length
  ? `<p class="muted">Gardés sur ce téléphone. Touchez le cœur pour retirer un article.</p><section class="grid" aria-label="Favoris">${productCards(products)}</section>`
  : `<div class="empty"><p>Aucun favori pour l'instant.</p><p>Touchez le cœur sur un produit pour le retrouver ici.</p><a class="btn" href="/">Voir les produits</a></div>`}`,
  });
}
