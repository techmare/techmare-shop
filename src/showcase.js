// Internal design-system showcase (/admin/design, staff only, never indexed).
// A validation page for the TECHMARE system: every component here is the real one, fed by the live catalogue
// and settings. Nothing on this page is a customer promise or sample inventory.
import { layout, productCards, featuredProduct, serviceSheet, pickMark, secLabel, specRows, keyFacts, availLine, condText, frameRef } from "./views.js";
import { fmt } from "./notify.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const COLORS = [
  ["paper", "Warm Paper", "#F2F0E9", "--bg", "Fond éditorial principal"],
  ["carbon", "Carbon", "#202326", "--fg, --bg-inverse", "Texte 13.8:1, bandes sombres"],
  ["white", "White", "#FFFFFF", "--surface", "Photos produit, champs, panneaux"],
  ["mist", "Mist", "#E2E3DF", "--surface-quiet", "Séparation douce"],
  ["grey", "Technical Grey", "#92999D", "--rule-soft", "Filets seulement. Jamais du texte (2.5:1)"],
  ["annot", "Annotation Grey", "#5E6569", "--fg-muted", "Texte secondaire 5.2:1"],
  ["signal", "Signal Orange", "#D96B42", "--mark", "Le cercle et le point du logo. Jamais sous du texte"],
  ["orange-ink", "Orange Ink", "#A84B29", "--action", "Achat. Texte blanc 5.7:1"],
  ["orange-light", "Orange Light", "#E8875F", "--accent-on-inverse", "Accent sur Carbon 6.1:1"],
  ["green", "Disponible", "#2E6A4A", "--ok", "« En stock » 5.6:1 (statut, hors palette éditoriale)"],
  ["red", "Défaut", "#A3261B", "--danger", "Défauts, erreurs 6.5:1"],
];

// Claims not yet confirmed (docs/commercial-claims.md): shown here, never on customer pages as promises.
const TO_CONFIRM = [
  ["Livraison partout au Maroc", "Partiel", "Couverture réelle du transporteur"],
  ["Délai 24 à 72 h", "Partiel", "Valeur de configuration, à confirmer comme engagement"],
  ["Tester avant de payer, refus sans frais", "Partiel", "Le transporteur autorise-t-il l'ouverture ? Qui paie le retour ?"],
  ["Retour sous 7 jours, remboursement sous 15 jours", "Non vérifié", "Délai, conditions et mode de remboursement réels"],
  ["Panne : réparation, échange ou remboursement", "Non vérifié", "Procédure après-vente réelle"],
];

export function designShowcase(env, { products = [], rules = null } = {}) {
  const live = products.filter((p) => p.active !== 0);
  const inStock = live.filter((p) => p.stock > 0);
  const usedPick = inStock.find((p) => p.condition === "occasion" && p.cover) || inStock.find((p) => p.condition === "occasion");
  const newPick = inStock.find((p) => p.condition === "neuf" && p.cover);
  const sold = live.find((p) => p.stock <= 0);
  const sample = usedPick || inStock[0];
  const grid = inStock.slice(0, 4);
  const avail = [inStock.find((p) => p.condition === "occasion"), inStock.find((p) => p.condition === "neuf" && p.stock > 1), inStock.find((p) => p.condition === "neuf" && p.stock === 1), sold].filter(Boolean);

  const body = `
<div class="ds">
  <header class="ds-head">
    <p class="annot">Interne · non indexé · réservé à l'équipe</p>
    <h1 class="display">Système TECHMARE</h1>
    <p class="lead">La planche contact, en composants réels. Les produits, prix et stocks viennent du catalogue en direct ; les informations commerciales viennent des réglages.</p>
  </header>

  <section class="ds-sec" aria-labelledby="ds-c">${secLabel(1, "Couleur", "Tokens · store.css §1")}
    <h2 id="ds-c" class="sr-only">Couleur</h2>
    <ul class="ds-swatches">${COLORS.map(([k, name, hex, token, role]) => `<li><span class="ds-sw ds-sw-${k}" aria-hidden="true"></span><b>${name}</b><code>${hex}</code><code>${token}</code><span>${role}</span></li>`).join("")}</ul>
  </section>

  <section class="ds-sec" aria-labelledby="ds-t">${secLabel(2, "Typographie", "Archivo · IBM Plex Mono · Instrument Serif · IBM Plex Sans Arabic")}
    <h2 id="ds-t" class="sr-only">Typographie</h2>
    <div class="ds-type">
      <div><span class="annot">Display · Archivo 800, largeur 108 %</span><p class="display" lang="en">Tools for those who see differently.</p></div>
      <div><span class="annot">Section · Archivo 700, 112 %</span><p class="ds-h2">L'univers du matériel</p></div>
      <div><span class="annot">Note · Instrument Serif</span><p class="note-title">Choisir son premier appareil photo</p></div>
      <div><span class="annot">Accent · Instrument Serif italique</span><p class="serif it">Une phrase, pas plus, pour situer un produit.</p></div>
      <div><span class="annot">Texte · Archivo 400, 16 px / 1.55</span><p class="lead">Chaque exemplaire d'occasion a sa référence, son état et ses déclenchements. Vous voyez ce que vous achetez.</p></div>
      <div><span class="annot">Annotation · Plex Mono 12 px</span><p class="annot strong">03 — Sélection · TM-U0002 · 01A</p></div>
      <div><span class="annot">Prix · Archivo 700, chiffres tabulaires</span><p><span class="price lg">${sample ? fmt(sample.price) : "—"} DH</span></p></div>
      <div dir="rtl" lang="ar"><span class="annot">العربية · IBM Plex Sans Arabic</span><p class="ds-ar">معدات التصوير الفوتوغرافي والفيديو، جديدة ومستعملة. ${sample ? `<bdi dir="ltr">${esc(sample.brand || "")} ${esc(sample.name)}</bdi> بسعر <bdi dir="ltr">${fmt(sample.price)} DH</bdi>` : ""}</p></div>
    </div>
  </section>

  <section class="ds-sec" aria-labelledby="ds-s">${secLabel(3, "Planche contact", "Numéros · cadres · traits de coupe · cercle")}
    <h2 id="ds-s" class="sr-only">Planche contact</h2>
    <div class="ds-sheet">
      ${sample && sample.cover ? `<figure class="ds-frame"><div class="crop"><img src="/img/${sample.cover}/m" width="800" height="800" alt="${esc(sample.name)}" loading="lazy"></div>
        <figcaption class="frame-id"><span>${esc(frameRef(sample, 1))}</span><span>${esc(sample.brand || "")} ${esc(sample.name)} · ${esc(condText(sample))}</span><span>${fmt(sample.price)} DH</span></figcaption></figure>` : `<p class="muted">Aucun produit avec photo en stock.</p>`}
      <div class="ds-rules">
        <p>${pickMark("Choisie", { draw: true })}</p>
        <p>Le cercle se trace en 400 ms à l'affichage, jamais plus d'une fois par écran. Avec « réduire les animations », il apparaît déjà tracé.</p>
        <p>Les numéros 01 → 07 rythment une page ; un cadre porte « 01A », ou la vraie référence d'un exemplaire d'occasion.</p>
        <p>Les traits de coupe entourent les photos, jamais les boutons, les champs ou le texte.</p>
      </div>
    </div>
  </section>

  <section class="ds-sec" aria-labelledby="ds-b">${secLabel(4, "Actions", "Tab pour voir le focus")}
    <h2 id="ds-b" class="sr-only">Actions</h2>
    <div class="ds-row">
      <button type="button" class="btn buy">Ajouter au panier</button>
      <button type="button" class="btn">Bouton principal</button>
      <button type="button" class="btn ghost">Bouton secondaire</button>
      <a class="link" href="/boutique">Lien texte</a>
      <a class="btn wa" href="#">WhatsApp</a>
      <button type="button" class="btn" disabled>Indisponible</button>
      <a class="chip" href="#">Filtre <span class="n">12</span></a><a class="chip on" href="#">Filtre actif <span class="n">4</span></a>
    </div>
    <div class="basket-note" role="status"><b>✓ Ajouté au panier</b><span>Retour d'information après « Ajouter au panier » (composant).</span><a href="/panier">Voir le panier</a></div>
  </section>

  <section class="ds-sec" aria-labelledby="ds-r">${secLabel(5, "Recherche", "Catalogue réel · /api/search")}
    <h2 id="ds-r" class="sr-only">Recherche</h2>
    <form class="search big-search ds-search" action="/" method="get" role="search"><input type="search" name="q" placeholder="Essayez « a7iv », « sony », « 50mm », « TM-U0002 »" aria-label="Rechercher un produit" data-suggest autocomplete="off"><button type="submit" class="btn">Chercher</button></form>
    <p class="muted">États : chargement (« Recherche… » après 350 ms), résultats (marque, référence ou rayon, nom, prix, disponibilité, état), aucun résultat (lien WhatsApp), et « Voir tous les résultats ». Flèches, Entrée et Échap au clavier.</p>
  </section>

  <section class="ds-sec" aria-labelledby="ds-p">${secLabel(6, "Commerce", "Disponibilité · état · prix · caractéristiques")}
    <h2 id="ds-p" class="sr-only">Commerce</h2>
    <div class="ds-states">
      <div><span class="annot">Disponibilité (statut d'achat)</span>${avail.map((p) => `<p>${availLine(p)} <small class="muted">${esc(p.name)}</small></p>`).join("")}${sold ? "" : `<p class="muted">Aucun article vendu dans le catalogue : l'état « Vendu » n'est pas montré.</p>`}</div>
      <div><span class="annot">État (fait sur l'exemplaire)</span>${[usedPick, newPick].filter(Boolean).map((p) => `<p><span class="cond ${p.condition}">${esc(condText(p))}</span></p>`).join("")}<p><span class="badge tag-deal">−20 % vs neuf</span> <span class="badge tag-new">Nouveau</span> <span class="badge sold">Vendu</span> <small class="muted">badges photo, exemples du composant</small></p></div>
      <div><span class="annot">Caractéristiques · ${sample ? esc(sample.name) : ""}</span>${sample ? specRows(keyFacts(sample)) : ""}</div>
    </div>
    <h3 class="ds-h3">Cartes produit</h3>
    <div class="grid">${productCards(grid)}</div>
    <h3 class="ds-h3">Produit à la une</h3>
    ${usedPick ? featuredProduct(env, usedPick, { line: "" }) : `<p class="muted">Pas d'occasion en stock.</p>`}
    ${sold ? `<h3 class="ds-h3">Produit à la une, vendu</h3>${featuredProduct(env, sold, { label: "", alt: ["/occasion", "Voir les occasions disponibles"] })}` : ""}
  </section>

  <section class="ds-sec" aria-labelledby="ds-i">${secLabel(7, "Informations commerciales", "docs/commercial-claims.md")}
    <h2 id="ds-i" class="sr-only">Informations commerciales</h2>
    <div class="ds-two">
      <div><span class="annot">Publiable (réglages)</span>${serviceSheet(env, rules)}</div>
      <div><span class="annot">À confirmer avant publication</span>
        <table class="ds-claims"><thead><tr><th scope="col">Affirmation</th><th scope="col">Statut</th><th scope="col">À clarifier</th></tr></thead>
        <tbody>${TO_CONFIRM.map(([c, st, q]) => `<tr><td>${c}</td><td>${st}</td><td>${q}</td></tr>`).join("")}</tbody></table>
      </div>
    </div>
  </section>

  <section class="ds-sec" aria-labelledby="ds-g">${secLabel(8, "Grille et responsive")}
    <h2 id="ds-g" class="sr-only">Grille</h2>
    <dl class="spec-rows">
      <dt>Largeur</dt><dd>1312 px de contenu, marges de 16 à 64 px</dd>
      <dt>Points</dt><dd class="num">520 · 720 · 980 · 1040 · 1120</dd>
      <dt>Téléphone</dt><dd>En-tête logo + WhatsApp, recherche pleine largeur dessous, barre du bas Accueil · Menu · Panier · WhatsApp</dd>
      <dt>Ordinateur</dt><dd>Logo, recherche, panier ; dessous : Tout le matériel, chaque rayon (≥ 1120 px), Occasion, Marques, Notes &amp; guides, Aide</dd>
    </dl>
  </section>
</div>`;
  return layout(env, { title: "Système de design (interne)", noindex: true, body });
}
