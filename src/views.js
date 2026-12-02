import { CATEGORIES, CONDITIONS } from "./db.js";
import { fmt } from "./notify.js";

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const LOGO = `<svg class="logo" viewBox="0 0 220 56" role="img" aria-label="techmare">
  <g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round">
    <path d="M4 16V4h12M204 4h12v12M216 40v12h-12M16 52H4V40"/>
  </g>
  <text x="104" y="37" text-anchor="middle" font-family="ui-rounded, 'SF Pro Rounded', system-ui, sans-serif" font-size="27" font-weight="700" letter-spacing="-0.5" fill="currentColor">techmare</text>
  <circle cx="181" cy="17" r="4.5" fill="#e5484d"/>
</svg>`;

export function layout(env, { title, description = "", image = "", body, url = "", noindex = false }) {
  const shop = env.SHOP_NAME || "Techmare Camera";
  const fullTitle = title ? `${title} — ${shop}` : `${shop} — Matériel photo & vidéo au Maroc`;
  const desc = description || "Appareils photo, objectifs et accessoires vidéo. Livraison partout au Maroc, paiement à la livraison.";
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
${url ? `<meta property="og:url" content="${esc(url)}">` : ""}
${image ? `<meta property="og:image" content="${esc(image)}">` : ""}
<meta name="theme-color" content="#f6f4f0">
${noindex ? `<meta name="robots" content="noindex, nofollow">` : ""}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/style.css?v=3">
</head>
<body>
<header class="top">
  <a href="/" class="brand">${LOGO}<span class="sub">camera</span></a>
  <a class="wa-top" href="https://wa.me/${esc(env.WHATSAPP)}" target="_blank" rel="noopener">WhatsApp</a>
</header>
<main>${body}</main>
<footer class="foot">
  <div class="perks">
    <div><b>Livraison</b><span>partout au Maroc</span></div>
    <div><b>Paiement</b><span>à la livraison</span></div>
    <div><b>Matériel</b><span>testé et vérifié</span></div>
  </div>
  <p>Une question ? <a href="https://wa.me/${esc(env.WHATSAPP)}" target="_blank" rel="noopener">Écrivez-nous sur WhatsApp</a></p>
</footer>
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

const PLACEHOLDER = `<div class="ph"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="6" y="18" width="52" height="36" rx="6"/><path d="M22 18l4-7h12l4 7"/><circle cx="32" cy="36" r="10"/></svg></div>`;

export function homePage(env, products, { cat, cond, q }) {
  const chip = (key, val, label) => {
    const params = new URLSearchParams();
    const next = { cat, cond, q, [key]: val };
    for (const [k, v] of Object.entries(next)) if (v) params.set(k, v);
    const active = (key === "cat" ? cat : cond) === val;
    return `<a class="chip${active ? " on" : ""}" href="/?${params}">${label}</a>`;
  };
  const cards = products
    .map(
      (p) => `<a class="card${p.stock <= 0 ? " is-sold" : ""}" href="/p/${esc(p.slug)}">
  <div class="thumb">${p.cover ? `<img src="/img/${p.cover}" alt="${esc(p.name)}" loading="lazy">` : PLACEHOLDER}<div class="badges">${badges(p)}</div></div>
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
    body: `
<section class="hero">
  <h1>Matériel photo &amp; vidéo,<br>prêt à filmer.</h1>
  <p>Boîtiers, objectifs et accessoires. Livrés partout au Maroc, vous payez à la réception.</p>
  <form class="search" action="/" method="get">
    <input type="search" name="q" value="${esc(q || "")}" placeholder="Rechercher : Sony, Canon, 50mm…">
    ${cat ? `<input type="hidden" name="cat" value="${esc(cat)}">` : ""}
    ${cond ? `<input type="hidden" name="cond" value="${esc(cond)}">` : ""}
  </form>
</section>
<nav class="chips">
  ${chip("cat", "", "Tout")}
  ${Object.entries(CATEGORIES).map(([k, v]) => chip("cat", k, v)).join("")}
  <span class="sep"></span>
  ${Object.entries(CONDITIONS).map(([k, v]) => chip("cond", cond === k ? "" : k, v)).join("")}
</nav>
${products.length ? `<section class="grid">${cards}</section>` : `<p class="empty">Aucun produit pour l'instant. Revenez bientôt !</p>`}`,
  });
}

const CITIES = ["Agadir", "Marrakech", "Ouarzazate", "Casablanca", "Rabat", "Fès", "Tanger", "Meknès", "Oujda", "Kénitra", "Tétouan", "Safi", "El Jadida", "Béni Mellal", "Nador", "Laâyoune", "Essaouira", "Taroudant", "Tiznit", "Errachidia"];

export function productPage(env, p, origin, error = "") {
  const gallery = p.images.length
    ? p.images.map((id, i) => `<img src="/img/${id}" alt="${esc(p.name)} — photo ${i + 1}"${i ? ` loading="lazy"` : ""}>`).join("")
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

  return layout(env, {
    title: p.name,
    description: `${CONDITIONS[p.condition]} · ${fmt(p.price)} DH · ${String(p.description || "").slice(0, 140)}`,
    image: p.images[0] ? `${origin}/img/${p.images[0]}` : "",
    url: `${origin}/p/${p.slug}`,
    body: `
<a class="back" href="/">← Tous les produits</a>
<article class="product">
  <div class="gallery">${gallery}</div>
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

export function codePage(env, { challenge, error = "" }) {
  return layout(env, {
    title: "Validation",
    noindex: true,
    body: `
<form class="order login" method="post" action="/admin/login">
  <h2>Validation en deux étapes</h2>
  <p class="fine left">Ouvrez votre application d'authentification et entrez le code à 6 chiffres.</p>
  ${error ? `<p class="error">${esc(error)}</p>` : ""}
  <input type="hidden" name="challenge" value="${esc(challenge)}">
  <label>Code<input name="code" inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" autocomplete="one-time-code" required autofocus></label>
  <button type="submit">Valider</button>
  <a class="link" href="/admin">Annuler</a>
</form>`,
  });
}

export function loginPage(env, { error = "", email = "" } = {}) {
  return layout(env, {
    title: "Connexion",
    noindex: true,
    body: `
<form class="order login" method="post" action="/admin/login" autocomplete="on">
  <h2>Backoffice</h2>
  ${error ? `<p class="error">${esc(error)}</p>` : ""}
  <label>Email<input type="email" name="email" required value="${esc(email)}" autocomplete="username" autofocus></label>
  <label>Mot de passe<input type="password" name="password" required autocomplete="current-password"></label>
  <button type="submit">Se connecter</button>
</form>`,
  });
}

export function setupPage(env, error = "") {
  return layout(env, {
    title: "Configuration",
    noindex: true,
    body: `
<form class="order login" method="post" action="/admin/setup">
  <h2>Créer le compte propriétaire</h2>
  ${!env.SETUP_KEY ? `<p class="error">Ajoutez d'abord le secret SETUP_KEY dans Cloudflare (Settings → Variables and Secrets).</p>` : ""}
  ${error ? `<p class="error">${esc(error)}</p>` : ""}
  <label>Clé de configuration<input type="password" name="setup_key" required autocomplete="off"></label>
  <label>Nom<input name="name" required maxlength="60"></label>
  <label>Email<input type="email" name="email" required autocomplete="username"></label>
  <label><span>Mot de passe <small>(10 caractères min.)</small></span><input type="password" name="password" required minlength="10" autocomplete="new-password"></label>
  <button type="submit">Créer le compte</button>
  <p class="fine">Cette page se désactive dès que le premier compte existe.</p>
</form>`,
  });
}

export function adminPage(env, user, csrf) {
  const config = { categories: CATEGORIES, conditions: CONDITIONS, user, csrf };
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Backoffice — ${esc(env.SHOP_NAME)}</title>
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/style.css?v=3">
<link rel="stylesheet" href="/admin.css?v=3">
</head><body class="admin">
<header class="top">
  <a href="/" class="brand">${LOGO}<span class="sub">backoffice</span></a>
  <form method="post" action="/admin/logout"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="wa-top" type="submit">Déconnexion</button></form>
</header>
<nav class="tabs" id="tabs"></nav>
<main id="app"><p class="empty">Chargement…</p></main>
<script type="application/json" id="tm-config">${JSON.stringify(config).replace(/</g, "\\u003c")}</script>
<script src="/admin.js?v=3" type="module"></script>
</body></html>`;
}
