import { CATEGORIES, CONDITIONS } from "./db.js";
import { fmt } from "./notify.js";
import CSS from "../public/style.css";

// Storefront CSS is inlined in each page (allowed by a CSP hash), so the first paint needs no extra request.
export { CSS };

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const LOGO = `<svg class="logo" viewBox="0 0 220 56" role="img" aria-label="techmare">
  <g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round">
    <path d="M4 16V4h12M204 4h12v12M216 40v12h-12M16 52H4V40"/>
  </g>
  <text x="104" y="37" text-anchor="middle" font-family="ui-rounded, 'SF Pro Rounded', system-ui, sans-serif" font-size="27" font-weight="700" letter-spacing="-0.5" fill="currentColor">techmare</text>
  <circle cx="181" cy="17" r="4.5" fill="#e5484d"/>
</svg>`;

export function layout(env, { title, description = "", image = "", body, url = "", noindex = false, jsonld = null, preload = "", lang = "fr" }) {
  const shop = env.SHOP_NAME || "Techmare Camera";
  const fullTitle = title ? `${title} — ${shop}` : `${shop} — Boutique photo & vidéo 100 % en ligne au Maroc`;
  const desc = description || "La boutique 100 % en ligne de Techmare : appareils photo, objectifs et accessoires vidéo. Livraison partout au Maroc, paiement à la livraison.";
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
<meta name="theme-color" content="#f6f4f0">
${noindex ? `<meta name="robots" content="noindex, nofollow">` : ""}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-192.png">
<link rel="manifest" href="/manifest.webmanifest">
<style>${CSS}</style>
</head>
<body>
<header class="top">
  <a href="/" class="brand" aria-label="Techmare Camera — accueil">${LOGO}<span class="sub">camera</span></a>
  ${lang === "en" ? `<a class="wa-top" href="/">View store</a>` : `<a class="wa-top" href="https://wa.me/${esc(env.WHATSAPP)}" target="_blank" rel="noopener">WhatsApp</a>`}
</header>
<main>${body}</main>
${lang === "en" ? "" : `<footer class="foot">
  <div class="perks">
    <div><b>100 % en ligne</b><span>commande en 1 minute</span></div>
    <div><b>Livraison</b><span>partout au Maroc</span></div>
    <div><b>Paiement</b><span>à la livraison</span></div>
    <div><b>Matériel</b><span>testé et vérifié</span></div>
  </div>
  <p>Une question ? <a href="https://wa.me/${esc(env.WHATSAPP)}" target="_blank" rel="noopener">Écrivez-nous sur WhatsApp</a></p>
</footer>`}
</body>
</html>`;
}

function price(p) {
  return `<span class="price">${fmt(p.price)} DH</span>${p.old_price && p.old_price > p.price ? ` <s class="old">${fmt(p.old_price)} DH</s>` : ""}`;
}

function badges(p) {
  const b = [];
  b.push(`<span class="badge ${p.condition}">${esc(CONDITIONS[p.condition] || p.condition)}</span>`);
  if (p.stock <= 0) b.push(`<span class="badge sold">Vendu</span>`);
  return b.join("");
}

// Grid photos: small thumbnail on phones, sharper version on big screens. First row loads eagerly (it's what people see first).
function cardImg(p, i) {
  const eager = i < 4;
  return `<img src="/img/${p.cover}/t" srcset="/img/${p.cover}/t 480w, /img/${p.cover} 1400w"
    sizes="(min-width: 1100px) 260px, (min-width: 980px) 24vw, (min-width: 720px) 32vw, 48vw"
    width="480" height="480" alt="${esc([p.brand, p.name].filter(Boolean).join(" "))}" decoding="async"${eager ? ` fetchpriority="high"` : ` loading="lazy"`}>`;
}

const PLACEHOLDER = `<div class="ph"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="6" y="18" width="52" height="36" rx="6"/><path d="M22 18l4-7h12l4 7"/><circle cx="32" cy="36" r="10"/></svg></div>`;

export function homePage(env, products, { cat, cond, q }, origin = "") {
  const chip = (key, val, label) => {
    const params = new URLSearchParams();
    const next = { cat, cond, q, [key]: val };
    for (const [k, v] of Object.entries(next)) if (v) params.set(k, v);
    const active = (key === "cat" ? cat : cond) === val;
    return `<a class="chip${active ? " on" : ""}" href="/?${params}">${label}</a>`;
  };
  const cards = products
    .map(
      (p, i) => `<a class="card${p.stock <= 0 ? " is-sold" : ""}" href="/p/${esc(p.slug)}">
  <div class="thumb">${p.cover ? cardImg(p, i) : PLACEHOLDER}<div class="badges">${badges(p)}</div></div>
  <div class="info">
    ${p.brand ? `<div class="brand-name">${esc(p.brand)}</div>` : ""}
    <div class="name">${esc(p.name)}</div>
    ${p.condition === "occasion" && p.shutter_count != null ? `<div class="shutter">${fmt(p.shutter_count)} déclenchements</div>` : ""}
    <div class="row">${price(p)}</div>
  </div>
</a>`
    )
    .join("");
  return layout(env, {
    url: cat || cond || q ? "" : `${origin}/`,
    jsonld: {
      "@context": "https://schema.org",
      "@type": "Store",
      name: env.SHOP_NAME || "Techmare Camera",
      url: `${origin}/`,
      telephone: `+${env.WHATSAPP}`,
      address: { "@type": "PostalAddress", addressCountry: "MA" },
      paymentAccepted: "Cash",
      currenciesAccepted: "MAD",
    },
    body: `
<section class="hero">
  <p class="eyebrow"><span class="dot" aria-hidden="true"></span>Notre première boutique 100 % en ligne</p>
  <h1>Matériel photo &amp; vidéo,<br>prêt à filmer.</h1>
  <p class="lead">Commandez en 1 minute, sans compte et sans carte bancaire. Livraison partout au Maroc, vous payez à la réception.</p>
  <form class="search" action="/" method="get">
    <input type="search" name="q" value="${esc(q || "")}" placeholder="Rechercher : Sony, Canon, 50mm…" aria-label="Rechercher un produit" enterkeyhint="search">
    ${cat ? `<input type="hidden" name="cat" value="${esc(cat)}">` : ""}
    ${cond ? `<input type="hidden" name="cond" value="${esc(cond)}">` : ""}
  </form>
</section>
<nav class="chips" aria-label="Filtres">
  ${chip("cat", "", "Tout")}
  ${Object.entries(CATEGORIES).map(([k, v]) => chip("cat", k, v)).join("")}
  <span class="sep"></span>
  ${Object.entries(CONDITIONS).map(([k, v]) => chip("cond", cond === k ? "" : k, v)).join("")}
</nav>
${products.length ? `<h2 class="sr-only">Produits</h2><section class="grid">${cards}</section>` : `<p class="empty">Aucun produit pour l'instant. Revenez bientôt !</p>`}`,
  });
}

const CITIES = ["Agadir", "Marrakech", "Ouarzazate", "Casablanca", "Rabat", "Fès", "Tanger", "Meknès", "Oujda", "Kénitra", "Tétouan", "Safi", "El Jadida", "Béni Mellal", "Nador", "Laâyoune", "Essaouira", "Taroudant", "Tiznit", "Errachidia"];

export function productPage(env, p, origin, error = "") {
  const gallery = p.images.length
    ? p.images
        .map(
          (id, i) => `<img id="photo-${i + 1}" src="/img/${id}" srcset="/img/${id}/t 480w, /img/${id} 1400w" sizes="(min-width: 860px) 560px, 100vw"
          width="1400" height="1400" alt="${esc(p.name)} — photo ${i + 1}" decoding="async"${i ? ` loading="lazy"` : ` fetchpriority="high"`}>`
        )
        .join("")
    : PLACEHOLDER;
  const waText = encodeURIComponent(`Bonjour, je suis intéressé(e) par : ${p.name} (${fmt(p.price)} DH)\n${origin}/p/${p.slug}`);
  const specs = [
    p.brand && ["Marque", esc(p.brand)],
    ["Catégorie", esc(CATEGORIES[p.category] || p.category)],
    ["État", esc(CONDITIONS[p.condition] || p.condition)],
    p.condition === "occasion" && p.shutter_count != null && ["Déclenchements", `${fmt(p.shutter_count)}`],
    ["Disponibilité", p.stock > 0 ? (p.stock === 1 ? "Dernière pièce" : "En stock") : "Vendu"],
  ].filter(Boolean);
  const form =
    p.stock > 0
      ? `<form class="order" method="post" action="/commande" id="commander">
  <h2>Commander — paiement à la livraison</h2>
  ${error ? `<p class="error">${esc(error)}</p>` : ""}
  <input type="hidden" name="product_id" value="${p.id}">
  <label>Nom complet<input name="name" required maxlength="80" autocomplete="name"></label>
  <label>Téléphone<input name="phone" type="tel" required inputmode="tel" placeholder="06 12 34 56 78" autocomplete="tel"></label>
  <label>Ville<input name="city" required list="cities" maxlength="60" autocomplete="address-level2"></label>
  <datalist id="cities">${CITIES.map((c) => `<option value="${c}">`).join("")}</datalist>
  <label><span>Adresse <small>(facultatif)</small></span><input name="address" maxlength="200" autocomplete="street-address"></label>
  <label><span>Remarque <small>(facultatif)</small></span><textarea name="note" rows="2" maxlength="300"></textarea></label>
  <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
  <button type="submit">Commander · ${fmt(p.price)} DH</button>
  <p class="fine">On vous appelle pour confirmer avant l'envoi. Aucun paiement en ligne.</p>
</form>`
      : `<div class="order sold-box"><h2>Cet article est vendu</h2><p>Écrivez-nous, on peut vous trouver le même ou un équivalent.</p></div>`;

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
      seller: { "@type": "Organization", name: env.SHOP_NAME || "Techmare Camera" },
      shippingDetails: { "@type": "OfferShippingDetails", shippingDestination: { "@type": "DefinedRegion", addressCountry: "MA" } },
    },
  };
  return layout(env, {
    jsonld,
    title: p.name,
    description: `${CONDITIONS[p.condition]} · ${fmt(p.price)} DH · ${String(p.description || "").slice(0, 140)}`,
    image: p.images[0] ? `${origin}/img/${p.images[0]}` : "",
    url: `${origin}/p/${p.slug}`,
    body: `
<a class="back" href="/">← Tous les produits</a>
<article class="product">
  <div class="media">
    <div class="gallery" tabindex="0" aria-label="Photos du produit">${gallery}</div>
    ${p.images.length > 1 ? `<nav class="thumbs" aria-label="Choisir une photo">${p.images.map((id, i) => `<a href="#photo-${i + 1}" aria-label="Photo ${i + 1}"><img src="/img/${id}/t" width="480" height="480" alt="" loading="lazy" decoding="async"></a>`).join("")}</nav>` : ""}
  </div>
  <div class="details">
    <div class="badges inline">${badges(p)}</div>
    ${p.brand ? `<div class="brand-name">${esc(p.brand)}</div>` : ""}
    <h1>${esc(p.name)}</h1>
    <div class="row big">${price(p)}</div>
    <div class="actions">
      ${p.stock > 0 ? `<a class="btn" href="#commander">Commander</a>` : ""}
      <a class="btn ghost" href="https://wa.me/${esc(env.WHATSAPP)}?text=${waText}" target="_blank" rel="noopener">Demander sur WhatsApp</a>
    </div>
    <dl class="specs">${specs.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
    ${p.description ? `<div class="desc">${esc(p.description).replace(/\n/g, "<br>")}</div>` : ""}
    ${form}
  </div>
</article>`,
  });
}

export function thanksPage(env, order) {
  const waText = encodeURIComponent(
    `Bonjour, je confirme ma commande ${order.ref} : ${order.product_name} (${fmt(order.price)} DH). Livraison à ${order.city}.`
  );
  return layout(env, {
    title: "Commande reçue",
    body: `
<section class="thanks">
  <div class="check">✓</div>
  <h1>Merci ${esc(order.customer_name.split(" ")[0])} !</h1>
  <p>Votre commande <b>${esc(order.ref)}</b> est bien reçue.</p>
  <div class="recap">
    <div><span>Produit</span><b>${esc(order.product_name)}</b></div>
    <div><span>Total</span><b>${fmt(order.price)} DH</b></div>
    <div><span>Livraison</span><b>${esc(order.city)}</b></div>
    <div><span>Paiement</span><b>À la livraison</b></div>
  </div>
  <p>On vous appelle très vite au <b>${esc(order.phone)}</b> pour confirmer. Pour aller plus vite :</p>
  <a class="btn wa" href="https://wa.me/${esc(env.WHATSAPP)}?text=${waText}" target="_blank" rel="noopener">Confirmer sur WhatsApp</a>
  <a class="link" href="/">Continuer mes achats</a>
</section>`,
  });
}

export function messagePage(env, title, text, status = 200) {
  return new Response(
    layout(env, { title, body: `<section class="thanks"><h1>${esc(title)}</h1><p>${esc(text)}</p><a class="link" href="/">Retour à la boutique</a></section>` }),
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
  <label>Code<input name="code" inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" autocomplete="one-time-code" required autofocus></label>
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
  const config = { user, csrf };
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Backoffice — ${esc(env.SHOP_NAME)}</title>
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/style.css?v=5">
<link rel="stylesheet" href="/admin.css?v=5">
</head><body class="admin">
<header class="top">
  <a href="/" class="brand" aria-label="View the store">${LOGO}<span class="sub">backoffice</span></a>
  <form method="post" action="/admin/logout"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="wa-top" type="submit">Sign out</button></form>
</header>
<nav class="tabs" id="tabs"></nav>
<main id="app"><p class="empty">Loading…</p></main>
<script type="application/json" id="tm-config">${JSON.stringify(config).replace(/</g, "\\u003c")}</script>
<script src="/admin.js?v=5" type="module"></script>
</body></html>`;
}
