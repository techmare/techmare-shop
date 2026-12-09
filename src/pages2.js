// FAQ, order tracking ("Suivre ma commande") and "Vendez votre matériel" pages.
import { layout, esc } from "./views.js";
import { CATEGORIES } from "./db.js";
import { fmt } from "./notify.js";
import { POPULAR } from "./search.js";
import { faqItems, faqId } from "./policy.js";

const waLink = (env, text) => `https://wa.me/${esc(env.WHATSAPP)}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

// ---------------- FAQ ----------------
export function faqPage(env, origin, rules) {
  const groups = faqItems(env, rules);
  const jsonld = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: groups.flatMap(([, qs]) => qs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } }))),
  };
  return layout(env, {
    title: "Questions fréquentes",
    description: "Commande, paiement à la livraison, délais, garantie, occasion : toutes les réponses.",
    url: `${origin}/faq`,
    jsonld,
    body: `<article class="info-page">
  <p class="kicker">Aide</p>
  <h1>Questions fréquentes</h1>
  ${groups
    .map(
      ([title, qs]) => `<h2>${esc(title)}</h2>
  <div class="faq">${qs
    .map(([q, a]) => `<details id="${faqId(q)}"><summary>${esc(q)}</summary><p>${esc(a)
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
    const cancelled = order.status === "annulée" || order.status === "retournée";
    const failed = order.status === "échec";
    const idx = STEPS.findIndex(([k]) => k === (failed ? "expédiée" : order.status));
    result = `<section class="track-result">
  <div class="track-head"><b>${esc(order.ref)}</b><span class="muted">${esc(String(order.created_at).slice(0, 10).split("-").reverse().join("/"))}</span></div>
  ${cancelled
    ? `<p class="notice">${order.status === "retournée" ? "Ce colis nous est revenu." : "Cette commande a été annulée."} Une question ? <a href="${waLink(env, `Bonjour, à propos de ma commande ${order.ref}`)}" target="_blank" rel="noopener">Écrivez-nous</a>.</p>`
    : `<div class="track-progress" role="img" aria-label="Avancement : étape ${idx + 1} sur ${STEPS.length}"><span class="tp${Math.max(idx, 0)}"></span></div>
  <p class="track-now"><b>${esc(STEPS[idx]?.[1] || order.status)}</b> · ${esc(STEPS[idx]?.[2] || "")}${failed ? " Le livreur n'a pas pu vous remettre le colis : on vous rappelle pour une nouvelle livraison." : ""}${order.status === "expédiée" ? ` Livraison en général sous ${esc(env.DELIVERY_DELAY || "24 à 48 h")}. Gardez votre téléphone allumé : le livreur vous appelle.` : ""}</p>
  <ol class="timeline">${STEPS.map(([k, label, hint], i) => `<li class="${i < idx ? "done" : i === idx ? "now" : ""}"><b>${label}</b>${i === idx ? `<span>${hint}</span>` : ""}</li>`).join("")}</ol>`}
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
  <p class="muted">Le numéro de commande figure sur la page de confirmation et dans votre message WhatsApp.</p>
  <form class="order track-form" method="post" action="/suivi" novalidate data-track>
    ${error ? `<p class="error" role="alert">${esc(error)} <a href="${waLink(env, `Bonjour, je n'arrive pas à suivre ma commande ${ref}`)}" target="_blank" rel="noopener">Besoin d'aide ?</a></p>` : ""}
    <label><span>Numéro de commande <small>(ex : TM-AB12C)</small></span><input name="ref" required maxlength="12" value="${esc(ref)}" autocapitalize="characters" autocomplete="off" spellcheck="false" pattern="\s*(TM|tm|Tm|tM)?[\s\-]*[A-Za-z0-9]{5}\s*" aria-describedby="ref-err"><small class="field-err" id="ref-err" hidden>Format attendu : TM- suivi de 5 caractères (ex : TM-AB12C).</small></label>
    <label><span>Téléphone utilisé pour la commande</span><input name="phone" type="tel" inputmode="tel" required maxlength="20" value="${esc(phone)}" autocomplete="tel" placeholder="06 12 34 56 78" aria-describedby="phone-err"><small class="field-err" id="phone-err" hidden>Numéro marocain attendu (ex : 06 12 34 56 78).</small></label>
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
    <input type="search" name="q" placeholder="Sony, objectif 50mm, micro…" aria-label="Rechercher un produit" enterkeyhint="search" autofocus data-suggest>
  </form>
  <p class="muted">Recherches populaires</p>
  <div class="popular">${POPULAR.map((t) => `<a class="chip" href="/?q=${encodeURIComponent(t)}">${esc(t)}</a>`).join("")}</div>
</section>
`,
  });
}
