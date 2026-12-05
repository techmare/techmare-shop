// Buying guides ("Guides d'achat"): short, practical articles for beginners and people about to buy.
// Each guide ends with links into the matching catalogue pages, so a reader can go straight to the products.
import { layout, esc } from "./views.js";

export const GUIDES = [
  {
    slug: "premier-appareil-photo",
    title: "Choisir son premier appareil photo",
    teaser: "Hybride ou reflex, capteur, budget : les 5 questions à se poser avant d'acheter.",
    description: "Guide pour choisir son premier appareil photo au Maroc : hybride ou reflex, taille du capteur, objectif fourni, budget neuf ou occasion.",
    body: `
<p>Un premier appareil doit surtout vous donner envie de sortir photographier. Voici les cinq questions qui suffisent à faire le bon choix.</p>
<h2>1. Photo, vidéo, ou les deux ?</h2>
<p>Pour la photo seule, presque tous les appareils récents conviennent. Pour la vidéo (vlog, réseaux sociaux, YouTube), regardez trois points : un écran qui se tourne vers vous, une prise micro et la vidéo 4K. Les hybrides pensés pour les créateurs, comme la gamme Sony ZV, cochent ces trois cases.</p>
<h2>2. Hybride ou reflex ?</h2>
<p>Le <b>reflex</b> a un viseur optique, une grande autonomie et des prix d'entrée très bas, surtout en occasion. L'<b>hybride</b> est plus léger, son autofocus suit mieux les visages et les yeux, et c'est là que les marques sortent leurs nouveautés. Pour débuter aujourd'hui, l'hybride est le choix le plus durable ; le reflex reste une excellente affaire pour un petit budget.</p>
<h2>3. APS-C ou plein format ?</h2>
<p>L'<b>APS-C</b> est plus compact et moins cher, objectifs compris. Le <b>plein format</b> gère mieux la faible lumière et donne plus de flou d'arrière-plan, mais tout coûte plus cher. Pour un premier appareil, l'APS-C suffit largement.</p>
<h2>4. L'objectif compte autant que le boîtier</h2>
<p>Le zoom fourni en kit (18-55 mm ou 16-50 mm) est parfait pour commencer. Le premier achat qui change vraiment vos photos est souvent une focale fixe lumineuse (un 50 mm f/1.8 ou équivalent) : plus de lumière, un joli flou, pour un prix raisonnable.</p>
<h2>5. Neuf ou occasion ?</h2>
<p>Un boîtier d'occasion en bon état coûte nettement moins cher et fonctionne comme un neuf. Ce qu'il faut vérifier est expliqué dans notre guide <a href="/guides/acheter-occasion">Acheter du matériel photo d'occasion</a>.</p>`,
    links: [["Appareils photo", "/appareils-photo"], ["Hybrides", "/appareils-photo/hybrides"], ["Reflex", "/appareils-photo/reflex"], ["Occasions vérifiées", "/occasion"]],
  },
  {
    slug: "acheter-occasion",
    title: "Acheter du matériel photo d'occasion",
    teaser: "Déclenchements, capteur, objectif, batterie : ce qu'il faut vérifier, et pourquoi.",
    description: "Ce qu'il faut vérifier avant d'acheter un appareil photo ou un objectif d'occasion : nombre de déclenchements, capteur, lentilles, autofocus, batterie.",
    body: `
<p>L'occasion permet d'acheter plus haut de gamme pour le même budget. Encore faut-il savoir quoi regarder.</p>
<h2>Le nombre de déclenchements</h2>
<p>C'est le compteur kilométrique de l'appareil : le nombre de photos prises. Sous 10 000, l'usure est très faible ; sous 50 000, elle reste faible pour un boîtier amateur. Les boîtiers experts et professionnels sont conçus pour bien plus. Sur nos fiches, le nombre est indiqué pour chaque appareil d'occasion.</p>
<h2>Le capteur et l'écran</h2>
<p>Photographiez un ciel ou un mur blanc à petite ouverture (f/16) : des taches sombres signalent de la poussière sur le capteur. Vérifiez aussi l'écran (rayures, pixels morts) et le viseur.</p>
<h2>Les lentilles d'un objectif</h2>
<p>Regardez à travers l'objectif face à une lumière : pas de champignon (filaments), pas de buée, pas de rayure profonde. Une petite poussière n'a aucun effet sur l'image. Testez l'autofocus de près et de loin, et la stabilisation si l'objectif en a une.</p>
<h2>Les boutons, les caches et la batterie</h2>
<p>Essayez chaque bouton et molette, ouvrez la trappe batterie et la trappe carte. Une batterie fatiguée se vide vite : prévoyez-en une seconde si besoin.</p>
<h2>Ce que vous apporte une boutique</h2>
<p>Chez nous, chaque article d'occasion est testé avant la mise en vente, son état est noté (de « Comme neuf » à « Traces d'usure ») et ses défauts sont écrits sur la fiche. Vous pouvez en plus tester le matériel à la livraison avant de payer. Les détails sont sur la page <a href="/garantie">Garantie</a>.</p>`,
    links: [["Occasions vérifiées", "/occasion"], ["Nos états d'occasion", "/garantie#etats"], ["Appareils d'occasion", "/occasion/appareils-photo"], ["Objectifs d'occasion", "/occasion/objectifs"]],
  },
  {
    slug: "kit-video-createur",
    title: "Le kit vidéo du créateur de contenu",
    teaser: "Appareil, micro, lumière, stabilisation : l'essentiel pour des vidéos propres.",
    description: "Le matériel essentiel pour filmer des vidéos de qualité : appareil, micro, éclairage, trépied ou stabilisateur, cartes mémoire.",
    body: `
<p>Une vidéo réussie tient d'abord au son et à la lumière. Voici l'ordre dans lequel investir.</p>
<h2>1. Un appareil qui filme bien</h2>
<p>Écran orientable vers l'avant, autofocus qui suit le visage, 4K et prise micro. Un smartphone récent peut suffire pour commencer ; un hybride vous donne un vrai flou d'arrière-plan et des objectifs interchangeables. Pour le sport et l'action, une caméra d'action étanche et stabilisée.</p>
<h2>2. Un micro, avant tout le reste</h2>
<p>On pardonne une image moyenne, jamais un mauvais son. Un micro canon sur l'appareil améliore tout de suite les vidéos face caméra ; un micro-cravate ou sans fil est idéal pour les interviews.</p>
<h2>3. La lumière</h2>
<p>Une lumière LED avec softbox, placée à 45° de votre visage, suffit à donner un rendu professionnel. Choisissez une lumière silencieuse si vous filmez des interviews ou des podcasts.</p>
<h2>4. Stabilité</h2>
<p>Un trépied pour les plans fixes et les vidéos produits ; un stabilisateur (gimbal) pour filmer en marchant, en mariage ou en vlog.</p>
<h2>5. Cartes mémoire et batteries</h2>
<p>Pour la 4K, prenez une carte classée V30 au minimum, et au moins une batterie de rechange : la vidéo vide une batterie bien plus vite que la photo.</p>`,
    links: [["Audio", "/audio"], ["Éclairage", "/eclairage"], ["Supports & stabilisation", "/supports"], ["Accessoires", "/accessoires"]],
  },
];

const crumbs = (items) => `<nav class="crumbs" aria-label="Fil d'Ariane"><ol>${items.map(([l, h], i) => `<li>${i < items.length - 1 ? `<a href="${esc(h)}">${esc(l)}</a>` : `<span aria-current="page">${esc(l)}</span>`}</li>`).join("")}</ol></nav>`;
const crumbsLd = (items, origin) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map(([name, href], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${origin}${href}` })) });

export function guideCards(list = GUIDES) {
  return list.map((g) => `<a class="guide-card" href="/guides/${g.slug}"><b>${esc(g.title)}</b><span>${esc(g.teaser)}</span><span class="guide-more">Lire le guide</span></a>`).join("");
}

export function guidesIndex(env, origin) {
  const c = [["Accueil", "/"], ["Guides d'achat", "/guides"]];
  return layout(env, {
    title: "Guides d'achat photo et vidéo",
    description: "Nos guides pour bien choisir son appareil photo, acheter d'occasion et monter son kit vidéo.",
    url: `${origin}/guides`,
    jsonld: [crumbsLd(c, origin)],
    body: `${crumbs(c)}
<header class="list-intro"><h1>Guides d'achat</h1><p>Des conseils simples pour choisir le bon matériel, neuf ou d'occasion.</p></header>
<div class="guide-grid">${guideCards()}</div>`,
  });
}

export function guidePage(env, origin, slug) {
  const g = GUIDES.find((x) => x.slug === slug);
  if (!g) return null;
  const c = [["Accueil", "/"], ["Guides d'achat", "/guides"], [g.title, `/guides/${g.slug}`]];
  return layout(env, {
    title: g.title,
    description: g.description,
    url: `${origin}/guides/${g.slug}`,
    jsonld: [crumbsLd(c, origin), { "@context": "https://schema.org", "@type": "Article", headline: g.title, description: g.description, inLanguage: "fr-MA", mainEntityOfPage: `${origin}/guides/${g.slug}` }],
    body: `${crumbs(c)}
<article class="info-page guide">
  <p class="kicker">Guide d'achat</p>
  <h1>${esc(g.title)}</h1>
  ${g.body}
  <aside class="guide-links"><b>Voir le matériel</b><div>${g.links.map(([l, h]) => `<a class="chip" href="${esc(h)}">${esc(l)}</a>`).join("")}</div></aside>
  <aside class="info-cta">
    <b>Besoin d'un conseil personnalisé ?</b>
    <span>Dites-nous ce que vous voulez photographier et votre budget.</span>
    <a class="btn wa" href="https://wa.me/${esc(env.WHATSAPP)}?text=${encodeURIComponent(`Bonjour, j'ai lu le guide « ${g.title} » et j'aimerais un conseil.`)}" target="_blank" rel="noopener">Écrire sur WhatsApp</a>
  </aside>
</article>
<section class="home-row"><div class="sys-group-head"><h2>Autres guides</h2><a class="link" href="/guides">Tous les guides</a></div><div class="guide-grid">${guideCards(GUIDES.filter((x) => x.slug !== slug))}</div></section>`,
  });
}
