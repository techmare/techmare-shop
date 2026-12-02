// FAQ, order tracking ("Suivre ma commande") and "Vendez votre matériel" pages.
import { layout, esc } from "./views.js";
import { CATEGORIES } from "./db.js";
import { fmt } from "./notify.js";
import { POPULAR } from "./search.js";

const waLink = (env, text) => `https://wa.me/${esc(env.WHATSAPP)}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

// ---------------- FAQ ----------------
function faqItems(env) {
  const months = env.WARRANTY_USED_MONTHS || "3";
  const delay = env.DELIVERY_DELAY || "24 à 72 h";
  return [
    ["Commande & paiement", [
      ["Comment passer commande ?", "Ajoutez vos articles au panier, puis indiquez votre nom, votre téléphone et votre ville. C'est tout : pas de compte à créer. On vous appelle ensuite pour confirmer la commande avant l'envoi."],
      ["Dois-je payer en ligne ?", "Non. Vous payez en espèces au livreur, à la réception du colis. Aucune carte bancaire n'est demandée sur le site."],
      ["Puis-je tester le matériel avant de payer ?", "Oui. À la livraison, ouvrez le colis devant le livreur et essayez le matériel. S'il ne vous convient pas, vous pouvez refuser le colis sans rien payer."],
      ["Puis-je modifier ou annuler ma commande ?", "Oui, tant qu'elle n'est pas expédiée. Écrivez-nous sur WhatsApp avec votre numéro de commande."],
    ]],
    ["Livraison", [
      ["Livrez-vous dans ma ville ?", "Oui, nous livrons partout au Maroc."],
      ["Quels sont les délais ?", `En général ${delay} après la confirmation de votre commande par téléphone.`],
      ["Combien coûte la livraison ?", "Les frais dépendent de votre ville. Ils s'affichent dans le panier quand vous indiquez votre ville, ou vous sont annoncés à l'appel de confirmation. Jamais de surprise à la réception."],
      ["Comment suivre ma commande ?", "Sur la page « Suivre ma commande », avec votre numéro de commande (ex : TM-AB12C) et votre téléphone."],
    ]],
    ["Matériel d'occasion", [
      ["Comment savoir si un appareil d'occasion est en bon état ?", "Chaque appareil est contrôlé avant la mise en vente : capteur, autofocus, écran, boutons, batterie et nombre de déclenchements. Les éventuels défauts sont montrés en photo et écrits dans l'annonce."],
      ["Qu'est-ce que le nombre de déclenchements ?", "C'est le nombre de photos prises par l'appareil, comme le kilométrage d'une voiture. Plus il est bas, moins l'obturateur est usé. Nous l'indiquons pour chaque boîtier d'occasion."],
      ["L'occasion est-elle garantie ?", `Oui, ${months} mois de garantie à partir de la livraison. Le matériel neuf bénéficie de la garantie du fabricant.`],
    ]],
    ["Retours & garantie", [
      ["Puis-je retourner un article ?", "Oui, vous avez 7 jours après la réception pour nous le retourner, complet et dans l'état où vous l'avez reçu. Remboursement sous 15 jours maximum."],
      ["Mon appareil tombe en panne, que faire ?", "Écrivez-nous sur WhatsApp avec votre numéro de commande et une vidéo du problème. Après diagnostic, on répare, on remplace ou on rembourse."],
    ]],
    ["Vendre ou échanger", [
      ["Rachetez-vous du matériel ?", "Oui. Décrivez votre appareil sur la page « Vendez votre matériel » et on vous fait une proposition, sans engagement."],
    ]],
  ];
}

export function faqPage(env, origin) {
  const groups = faqItems(env);
  const jsonld = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: groups.flatMap(([, qs]) => qs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } }))),
  };
  return layout(env, {
    title: "Questions fréquentes",
    description: "Commande, paiement à la livraison, délais, garantie, occasion, retours : toutes les réponses.",
    url: `${origin}/faq`,
    jsonld,
    body: `<article class="info-page">
  <p class="kicker">Aide</p>
  <h1>Questions fréquentes</h1>
  ${groups
    .map(
      ([title, qs]) => `<h2>${esc(title)}</h2>
  <div class="faq">${qs
    .map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)
      .replace("« Suivre ma commande »", `<a href="/suivi">« Suivre ma commande »</a>`)
      .replace("« Vendez votre matériel »", `<a href="/vendre">« Vendez votre matériel »</a>`)}</p></details>`)
    .join("")}</div>`
    )
    .join("")}
  <aside class="info-cta">
    <b>Vous ne trouvez pas votre réponse ?</b>
    <span>Posez-nous la question directement.</span>
    <a class="btn wa" href="${waLink(env)}" target="_blank" rel="noopener">Écrire sur WhatsApp</a>
  </aside>
</article>`,
  });
}

// ---------------- Order tracking ----------------
const STEPS = [
  ["nouvelle", "Commande reçue", "On vous appelle pour confirmer."],
  ["confirmée", "Confirmée", "Votre commande est en préparation."],
  ["expédiée", "Expédiée", "Le colis est en route."],
  ["livrée", "Livrée", "Merci pour votre confiance !"],
];

export function trackPage(env, { order = null, error = "", ref = "", phone = "" } = {}) {
  let result = "";
  if (order) {
    const cancelled = order.status === "annulée";
    const idx = STEPS.findIndex(([k]) => k === order.status);
    result = `<section class="track-result">
  <div class="track-head"><b>${esc(order.ref)}</b><span class="muted">${esc(String(order.created_at).slice(0, 10).split("-").reverse().join("/"))}</span></div>
  ${cancelled
    ? `<p class="notice">Cette commande a été annulée. Une question ? <a href="${waLink(env, `Bonjour, à propos de ma commande ${order.ref}`)}" target="_blank" rel="noopener">Écrivez-nous</a>.</p>`
    : `<ol class="timeline">${STEPS.map(([k, label, hint], i) => `<li class="${i < idx ? "done" : i === idx ? "now" : ""}"><b>${label}</b>${i === idx ? `<span>${hint}</span>` : ""}</li>`).join("")}</ol>`}
  <div class="recap">
    ${order.items.map((i) => `<div><span>${esc(i.name)}${i.qty > 1 ? ` ×${i.qty}` : ""}</span><b>${fmt(i.price * i.qty)} DH</b></div>`).join("")}
    ${order.delivery_fee != null ? `<div><span>Livraison</span><b>${order.delivery_fee ? `${fmt(order.delivery_fee)} DH` : "Gratuite"}</b></div>` : ""}
    <div><span>Total à payer à la livraison</span><b>${fmt(order.total ?? order.price)} DH</b></div>
    <div><span>Ville</span><b>${esc(order.city)}</b></div>
  </div>
</section>`;
  }
  return layout(env, {
    title: "Suivre ma commande",
    noindex: true,
    body: `<div class="info-page narrow">
  <p class="kicker">Commande</p>
  <h1>Suivre ma commande</h1>
  <form class="order" method="post" action="/suivi">
    ${error ? `<p class="error">${esc(error)}</p>` : ""}
    <label><span>Numéro de commande <small>(ex : TM-AB12C)</small></span><input name="ref" required maxlength="12" value="${esc(ref)}" autocapitalize="characters" autocomplete="off"></label>
    <label>Téléphone utilisé pour la commande<input name="phone" type="tel" inputmode="tel" required maxlength="20" value="${esc(phone)}" autocomplete="tel"></label>
    <button type="submit">Voir ma commande</button>
  </form>
  ${result}
</div>`,
  });
}

// ---------------- Sell your gear ----------------
export function sellPage(env, { error = "", form = {}, done = null } = {}) {
  const v = (k) => esc(form[k] || "");
  if (done) {
    const msg = `Bonjour, je viens d'envoyer une demande de rachat (${done}). Voici les photos de mon matériel :`;
    return layout(env, {
      title: "Demande envoyée",
      noindex: true,
      body: `<section class="thanks"><div class="check">✓</div><h1>Demande reçue !</h1>
  <p>Référence <b>${esc(done)}</b>. On vous répond rapidement avec une proposition.</p>
  <p>Pour une offre plus précise, envoyez-nous 3 à 5 photos de votre matériel (face, dos, écran, capteur, défauts éventuels).</p>
  <a class="btn wa" href="${waLink(env, msg)}" target="_blank" rel="noopener">Envoyer les photos sur WhatsApp</a>
  <a class="link" href="/">Retour à la boutique</a></section>`,
    });
  }
  const opt = (val, label, cur) => `<option value="${esc(val)}"${val === (cur || "") ? " selected" : ""}>${esc(label)}</option>`;
  return layout(env, {
    title: "Vendez votre matériel",
    description: "Vendez ou échangez votre appareil photo, objectif ou matériel vidéo. Proposition rapide et sans engagement.",
    url: "",
    body: `<div class="info-page narrow">
  <p class="kicker">Rachat</p>
  <h1>Vendez votre matériel</h1>
  <p class="intro">Un boîtier, un objectif ou du matériel vidéo qui dort dans un placard ? Décrivez-le, on vous fait une proposition rapide et sans engagement.</p>
  <ol class="steps-list">
    <li><b>Décrivez</b> votre matériel ci-dessous.</li>
    <li><b>Envoyez des photos</b> sur WhatsApp.</li>
    <li><b>Recevez une offre</b>. Si elle vous convient, on organise la remise.</li>
  </ol>
  <form class="order" method="post" action="/vendre">
    ${error ? `<p class="error">${esc(error)}</p>` : ""}
    <div class="two">
      <label>Type<select name="category">${Object.entries(CATEGORIES).map(([k, l]) => opt(k, l, form.category)).join("")}</select></label>
      <label>État<select name="condition">${["Comme neuf", "Très bon état", "Bon état", "Traces d'usure", "Défaut / panne"].map((c) => opt(c, c, form.condition || "Très bon état")).join("")}</select></label>
    </div>
    <label><span>Marque et modèle</span><input name="model" required maxlength="100" placeholder="Ex : Canon EOS R10 + 18-45mm" value="${v("model")}"></label>
    <div class="two">
      <label><span>Déclenchements <small>(si connu)</small></span><input name="shutter_count" type="number" min="0" inputmode="numeric" value="${v("shutter_count")}"></label>
      <label><span>Prix souhaité <small>(DH)</small></span><input name="asking_price" type="number" min="0" inputmode="numeric" value="${v("asking_price")}"></label>
    </div>
    <label><span>Accessoires inclus <small>(facultatif)</small></span><input name="accessories" maxlength="200" placeholder="Batterie, chargeur, boîte, facture…" value="${v("accessories")}"></label>
    <label><span>Remarque <small>(facultatif)</small></span><textarea name="note" rows="2" maxlength="400">${v("note")}</textarea></label>
    <h2>Vos coordonnées</h2>
    <label>Nom<input name="name" required maxlength="80" autocomplete="name" value="${v("name")}"></label>
    <div class="two">
      <label>Téléphone<input name="phone" type="tel" inputmode="tel" required maxlength="20" placeholder="06 12 34 56 78" autocomplete="tel" value="${v("phone")}"></label>
      <label>Ville<input name="city" required maxlength="60" autocomplete="address-level2" value="${v("city")}"></label>
    </div>
    <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <button type="submit">Envoyer ma demande</button>
    <p class="fine">Gratuit et sans engagement. On vous recontacte sur WhatsApp ou par téléphone.</p>
  </form>
</div>`,
  });
}

// ---------------- Search page (from the header search button) ----------------
export function searchPage(env) {
  return layout(env, {
    title: "Rechercher",
    noindex: true,
    body: `<section class="search-page">
  <h1 class="sr-only">Rechercher</h1>
  <form class="search big" action="/" method="get" role="search">
    <input type="search" name="q" placeholder="Que cherchez-vous ? Sony, objectif 50mm, drone…" aria-label="Rechercher un produit" enterkeyhint="search" autofocus data-suggest>
  </form>
  <p class="muted">Recherches populaires</p>
  <div class="popular">${POPULAR.map((t) => `<a class="chip" href="/?q=${encodeURIComponent(t)}">${esc(t)}</a>`).join("")}</div>
</section>
<script src="/search.js?v=1" defer></script>`,
  });
}
