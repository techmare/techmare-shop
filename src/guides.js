// Buying guides ("Guides d'achat"): short, practical articles for beginners and people about to buy.
// Each guide ends with links into the matching catalogue pages, so a reader can go straight to the products.
import { layout, esc } from "./views.js";

import { GUIDES } from "./guides-data.js";
export { GUIDES };

const crumbs = (items) => `<nav class="crumbs" aria-label="Fil d'Ariane"><ol>${items.map(([l, h], i) => `<li>${i < items.length - 1 ? `<a href="${esc(h)}">${esc(l)}</a>` : `<span aria-current="page">${esc(l)}</span>`}</li>`).join("")}</ol></nav>`;
const crumbsLd = (items, origin) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map(([name, href], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${origin}${href}` })) });

const notesOf = (env) => env.SITE?.notes || GUIDES;
export function guideCards(list = GUIDES) {
  return list.map((g) => `<a class="guide-card" href="/guides/${g.slug}"><b>${esc(g.title)}</b><span>${esc(g.teaser)}</span><span class="guide-more">Lire le guide</span></a>`).join("");
}

export function guidesIndex(env, origin) {
  const c = [["Accueil", "/"], ["Notes", "/guides"]];
  return layout(env, {
    title: "Notes — guides d'achat photo et vidéo",
    description: "Nos guides pour bien choisir son appareil photo, acheter d'occasion et monter son kit vidéo.",
    url: `${origin}/guides`,
    jsonld: [crumbsLd(c, origin)],
    body: `${crumbs(c)}
<header class="list-intro"><p class="kicker">Guides d'achat</p><h1>Notes</h1><p>Des guides pour choisir le bon matériel, neuf ou d'occasion. Écrits pour être utiles, pas pour vendre plus.</p></header>
<div class="guide-grid">${guideCards(notesOf(env))}</div>`,
  });
}

export function guidePage(env, origin, slug) {
  const g = notesOf(env).find((x) => x.slug === slug);
  if (!g) return null;
  const c = [["Accueil", "/"], ["Notes", "/guides"], [g.title, `/guides/${g.slug}`]];
  // Sections get an anchor; a note with 3 sections or more opens with « Dans cette note ».
  const heads = [];
  const body = String(g.body).replace(/<h2(?:\s[^>]*)?>([\s\S]*?)<\/h2>/g, (m, inner) => {
    const id = "s-" + inner.replace(/<[^>]+>/g, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    heads.push([id, inner.replace(/<[^>]+>/g, "")]);
    return `<h2 id="${id}">${inner}</h2>`;
  });
  const toc = heads.length >= 3 ? `<nav class="note-toc" aria-label="Dans cette note"><p class="annot">Dans cette note</p><ol>${heads.map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join("")}</ol></nav>` : "";
  const all = notesOf(env), i = all.findIndex((x) => x.slug === slug);
  const prev = all[i - 1], next = all[i + 1];
  const pager = prev || next ? `<nav class="note-pager" aria-label="Notes précédente et suivante">${prev ? `<a class="prev" href="/guides/${esc(prev.slug)}"><span class="annot">← Note précédente</span>${esc(prev.title)}</a>` : "<span></span>"}${next ? `<a class="next" href="/guides/${esc(next.slug)}"><span class="annot">Note suivante →</span>${esc(next.title)}</a>` : ""}</nav>` : "";
  return layout(env, {
    title: g.title,
    description: g.description,
    url: `${origin}/guides/${g.slug}`,
    jsonld: [crumbsLd(c, origin), { "@context": "https://schema.org", "@type": "Article", headline: g.title, description: g.description, inLanguage: "fr-MA", mainEntityOfPage: `${origin}/guides/${g.slug}` }],
    body: `${crumbs(c)}
<article class="info-page guide">
  <p class="kicker">Guide d'achat</p>
  <h1>${esc(g.title)}</h1>
  ${toc}
  ${body}
  ${g.links.length ? `<aside class="guide-links"><b>Voir le matériel</b><div>${g.links.map(([l, h]) => `<a class="chip" href="${esc(h)}">${esc(l)}</a>`).join("")}</div></aside>` : ""}
  <aside class="info-cta">
    <b>Besoin d'un conseil personnalisé ?</b>
    <span>Dites-nous ce que vous voulez photographier et votre budget.</span>
    <a class="btn wa" href="https://wa.me/${esc(env.WHATSAPP)}?text=${encodeURIComponent(`Bonjour, j'ai lu le guide « ${g.title} » et j'aimerais un conseil.`)}" target="_blank" rel="noopener">Écrire sur WhatsApp</a>
  </aside>
  ${pager}
</article>
<section class="home-row"><div class="sys-group-head"><h2>Autres guides</h2><a class="link" href="/guides">Tous les guides</a></div><div class="guide-grid">${guideCards(notesOf(env).filter((x) => x.slug !== slug))}</div></section>`,
  });
}
