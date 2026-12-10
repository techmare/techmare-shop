// One frame for every help page (Aide, FAQ, suivi, livraison & retours, garantie, vendre, à propos):
// breadcrumb, the help menu, the page, then the same support block. The support page (/aide) lists only
// the channels that exist: WhatsApp, the tracking page, and the social accounts set in the backoffice.
import { layout, esc, crumbsHtml } from "./views.js";
import { warrantyRemedy } from "./site.js";

export const HELP_NAV = [
  ["/aide", "Aide & contact"],
  ["/faq", "Questions fréquentes"],
  ["/suivi", "Suivre ma commande"],
  ["/livraison-retours", "Livraison & retours"],
  ["/garantie", "Garantie"],
  ["/vendre", "Vendre mon matériel"],
];

// "212780899022" → "07 80 89 90 22" (how people write it in Morocco).
export const waDisplay = (n) => {
  const d = String(n || "").replace(/\D/g, "").replace(/^212/, "0");
  return d.length === 10 ? d.replace(/(\d{2})(?=\d)/g, "$1 ").trim() : d;
};
export const waLink = (env, text) => `https://wa.me/${esc(env.WHATSAPP)}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

export function supportBlock(env) {
  const hours = env.SITE?.waHours ? ` · ${esc(env.SITE.waHours)}` : "";
  return `<aside class="info-cta help-cta" aria-label="Nous contacter">
    <b>Une question ?</b>
    <span>WhatsApp ${esc(waDisplay(env.WHATSAPP))}${hours}. On répond en français ou en darija.</span>
    <a class="btn wa" href="${waLink(env)}" target="_blank" rel="noopener">Écrire sur WhatsApp</a>
    <a class="link" href="/aide">Toutes les façons de nous joindre</a>
  </aside>`;
}

// path: the page's own path; section: false for pages outside « Aide » (à propos).
export function helpPage(env, origin, { path, title, description = "", body, narrow = false, noindex = false, jsonld = null, section = true, support = true, crumbLabel = title }) {
  const crumbs = section
    ? [["Accueil", "/"], ...(path === "/aide" ? [] : [["Aide", "/aide"]]), [crumbLabel, path]]
    : [["Accueil", "/"], [crumbLabel, path]];
  const crumbsLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map(([name, href], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${origin}${href}` })),
  };
  // Wide screens: one row of links. Phones: one 44 px line showing where you are, which opens the same list.
  const links = HELP_NAV.map(([href, label]) => `<li><a href="${href}"${href === path ? ' aria-current="page"' : ""}>${esc(label)}</a></li>`).join("");
  const here = (HELP_NAV.find(([href]) => href === path) || [, title])[1];
  const nav = section
    ? `<nav class="help-nav" aria-label="Rubriques d'aide"><ul>${links}</ul></nav>
  <details class="help-nav-m"><summary><span class="annot">Rubrique</span><b>${esc(here)}</b></summary><nav aria-label="Rubriques d'aide"><ul>${links}</ul></nav></details>`
    : "";
  return layout(env, {
    title,
    description,
    noindex,
    url: noindex ? "" : `${origin}${path}`,
    jsonld: jsonld ? [jsonld, crumbsLd] : crumbsLd,
    body: `<div class="help-frame">
  ${crumbsHtml(crumbs)}
  ${nav}
  <article class="info-page${narrow ? " narrow" : ""}">${body}
  ${support ? supportBlock(env) : ""}
  </article>
</div>`,
  });
}

// ---------------- /aide: what is it about? ----------------
export function helpHome(env, origin) {
  const returns = env.SITE?.returns || "";
  const topics = [
    ["commande", "Une question sur ma commande", "Où en est-elle, la modifier ou l'annuler avant l'envoi.", [["/suivi", "Suivre ma commande"]], "Bonjour, une question sur ma commande TM-"],
    ["livraison", "Un problème de livraison", "Livreur pas passé, colis en retard, adresse à corriger.", [["/livraison-retours", "Livraison & retours"]], "Bonjour, un problème avec la livraison de ma commande TM-"],
    ["retour", "Refuser ou retourner un article", returns, [["/livraison-retours#retours", "Ce qui s'applique"]], ""],
    ["garantie", "Une panne sous garantie", `Envoyez votre numéro de commande et une vidéo du problème. ${warrantyRemedy(env)}`, [["/garantie", "La garantie en détail"]], "Bonjour, une panne sous garantie. Commande TM-"],
    ["conseil", "Un conseil avant d'acheter", "Dites-nous ce que vous voulez photographier ou filmer et votre budget.", [["/guides", "Lire nos Notes"]], "Bonjour, j'ai besoin d'un conseil pour choisir "],
  ];
  const social = [env.SITE?.instagram ? ["Instagram", env.SITE.instagram] : null, env.SITE?.tiktok ? ["TikTok", env.SITE.tiktok] : null].filter(Boolean);
  return helpPage(env, origin, {
    path: "/aide",
    title: "Aide & contact",
    description: "Commande, livraison, retours, garantie, conseil : la bonne réponse ou la bonne personne, vite.",
    support: false,
    body: `
<p class="kicker">Aide</p>
<h1>Aide &amp; contact</h1>
<p class="intro">Choisissez votre sujet : vous trouvez la réponse, ou un message WhatsApp déjà prêt à envoyer.</p>
<ol class="help-topics">
${topics.map(([id, title, text, links, msg], i) => `  <li class="help-topic" id="${id}">
    <span class="annot">${String(i + 1).padStart(2, "0")}</span>
    <div><h2>${esc(title)}</h2><p>${esc(text)}</p>
    <p class="help-acts">${links.map(([h, l]) => `<a href="${h}">${esc(l)} →</a>`).join("")}${msg ? `<a class="wa-link" aria-label="Écrire sur WhatsApp — ${esc(title)}" href="${waLink(env, msg)}" target="_blank" rel="noopener">Écrire sur WhatsApp</a>` : ""}</p></div>
  </li>`).join("\n")}
</ol>
<h2>Nous joindre</h2>
<dl class="help-contact">
  <dt>WhatsApp</dt><dd><a href="${waLink(env)}" target="_blank" rel="noopener">${esc(waDisplay(env.WHATSAPP))}</a>${env.SITE?.waHours ? ` · ${esc(env.SITE.waHours)}` : ""}</dd>
  <dt>Suivi</dt><dd><a href="/suivi">Suivre ma commande</a> avec votre numéro (TM-…) et votre téléphone</dd>
  ${social.length ? `<dt>Réseaux</dt><dd>${social.map(([l, h]) => `<a href="${esc(h)}" target="_blank" rel="noopener">${l}</a>`).join(" · ")}</dd>` : ""}
</dl>
<p class="fine left">Pour une question sur une commande, gardez votre numéro de commande (ex : TM-AB12C) : il sert aussi de preuve d'achat pour la garantie.</p>`,
  });
}
