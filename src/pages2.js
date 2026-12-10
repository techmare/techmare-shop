// FAQ, order tracking ("Suivre ma commande") and "Vendez votre matériel" pages.
import { layout, esc } from "./views.js";
import { helpPage, waLink } from "./help.js";
import { CATEGORIES } from "./db.js";
import { fmt } from "./notify.js";
import { POPULAR } from "./search.js";
import { faqItems, faqId } from "./policy.js";


// ---------------- FAQ ----------------
export function faqPage(env, origin, rules) {
  const groups = faqItems(env, rules);
  const gid = (t) => "f-" + faqId(t).slice(2);
  const jsonld = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: groups.flatMap(([, qs]) => qs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } }))),
  };
  return helpPage(env, origin, {
    path: "/faq",
    title: "Questions fréquentes",
    description: "Commande, paiement à la livraison, délais, retours, garantie, occasion : toutes les réponses.",
    jsonld,
    body: `<p class="kicker">Aide</p>
  <h1>Questions fréquentes</h1>
  <nav class="faq-jump" aria-label="Sujets"><ul>${groups.map(([t]) => `<li><a href="#${gid(t)}">${esc(t)}</a></li>`).join("")}</ul></nav>
  ${groups
    .map(
      ([title, qs]) => `<section class="faq-group" aria-labelledby="${gid(title)}"><h2 id="${gid(title)}">${esc(title)}</h2>
  <div class="faq">${qs
    .map(([q, a]) => `<details id="${faqId(q)}"><summary>${esc(q)}</summary><p>${esc(a)
      .replace("« Suivre ma commande »", `<a href="/suivi">« Suivre ma commande »</a>`)
      .replace("« Vendez votre matériel »", `<a href="/vendre">« Vendez votre matériel »</a>`)
      .replace("nos Notes", `nos <a href="/guides">Notes</a>`)
      .replace("Nos Notes", `Nos <a href="/guides">Notes</a>`)}</p></details>`)
    .join("")}</div></section>`
    )
    .join("")}`,
  });
}

// ---------------- Order tracking ----------------
// The timeline is built only from what happened to the order (its status changes, with their dates).
const STEPS = [
  ["nouvelle", "Commande reçue", "On vous appelle pour confirmer."],
  ["confirmée", "Confirmée", "Votre commande est confirmée et préparée pour l'envoi."],
  ["expédiée", "Remise au livreur", "Le colis est en route."],
  ["livrée", "Livrée", "Merci pour votre confiance !"],
];
const day = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "");

export function trackPage(env, { order = null, error = "", ref = "", phone = "", notFound = false } = {}) {
  let result = "";
  if (order) {
    const st = order.status;
    const ended = st === "annulée" || st === "retournée";
    const failed = st === "échec";
    const at = Object.fromEntries((order.events || []).filter((e) => e.to_status).map((e) => [e.to_status, e.created_at]));
    at.nouvelle = at.nouvelle || order.created_at;
    const idx = Math.max(0, STEPS.findIndex(([k]) => k === (failed || st === "retournée" ? "expédiée" : st)));
    const nowText = failed
      ? "Le livreur n'a pas pu vous remettre le colis. On vous rappelle pour organiser une nouvelle livraison."
      : st === "retournée" ? "Ce colis nous est revenu."
      : st === "annulée" ? "Cette commande a été annulée."
      : st === "expédiée" ? `Livraison en général sous ${esc(env.DELIVERY_DELAY || "24 à 48 h")}. Gardez votre téléphone allumé : le livreur vous appelle. À la réception, vous testez avant de payer.`
      : esc(STEPS[idx]?.[2] || "");
    const items = STEPS.map(([k, label], i) => {
      // done = it happened; now = where the order is today.
      const cls = failed && k === "expédiée" ? "done" : i < idx ? "done" : i === idx ? (ended ? "done" : "done now") : "";
      return `<li class="${cls}"><b>${label}</b>${at[k] ? `<span class="annot">${day(at[k])}</span>` : ""}</li>`;
    });
    if (failed) items.splice(idx + 1, 0, `<li class="warn now"><b>Livraison échouée</b>${at["échec"] ? `<span class="annot">${day(at["échec"])}</span>` : ""}</li>`);
    if (ended) items.push(`<li class="end now"><b>${st === "annulée" ? "Annulée" : "Revenue chez nous"}</b>${at[st] ? `<span class="annot">${day(at[st])}</span>` : ""}</li>`);
    result = `<section class="track-result" aria-labelledby="track-h">
  <div class="track-head"><h2 id="track-h">Commande ${esc(order.ref)}</h2><span class="annot">Passée le ${day(order.created_at)}</span></div>
  <p class="track-now" role="status">${nowText}${ended || failed ? ` <a href="${waLink(env, `Bonjour, à propos de ma commande ${order.ref}`)}" target="_blank" rel="noopener">Une question ? Écrivez-nous</a>.` : ""}</p>
  <ol class="timeline">${items.join("")}</ol>
  <div class="recap">
    ${order.items.map((i) => `<div><span>${esc(i.name)}${i.qty > 1 ? ` ×${i.qty}` : ""}</span><b>${fmt(i.price * i.qty)} DH</b></div>`).join("")}
    ${order.delivery_fee != null ? `<div><span>Livraison</span><b>${order.delivery_fee ? `${fmt(order.delivery_fee)} DH` : "Gratuite"}</b></div>` : ""}
    <div><span>${st === "livrée" ? "Total payé à la livraison" : "Total à payer à la livraison"}</span><b>${fmt(order.total ?? order.price)} DH</b></div>
    <div><span>Ville</span><b>${esc(order.city)}</b></div>
  </div>
</section>`;
  }
  return helpPage(env, "", {
    path: "/suivi",
    title: "Suivre ma commande",
    noindex: true,
    narrow: true,
    body: `<p class="kicker">Commande</p>
  <h1>Suivre ma commande</h1>
  <p class="intro">Le numéro de commande (TM-…) figure sur la page de confirmation et dans votre message WhatsApp. <a href="${waLink(env, "Bonjour, je ne trouve pas mon numéro de commande.")}" target="_blank" rel="noopener">Je ne trouve pas mon numéro</a></p>
  <form class="order track-form" method="post" action="/suivi" novalidate data-track>
    ${error ? `<p class="error" role="alert">${esc(error)}${notFound ? " Vérifiez le numéro (5 caractères après TM-) et utilisez le téléphone donné lors de la commande." : ""} <a href="${waLink(env, `Bonjour, je n'arrive pas à suivre ma commande ${ref}`)}" target="_blank" rel="noopener">Besoin d'aide ?</a></p>` : ""}
    <label><span>Numéro de commande <small>(ex : TM-AB12C)</small></span><input name="ref" required maxlength="12" value="${esc(ref)}" autocapitalize="characters" autocomplete="off" spellcheck="false" pattern="\s*(TM|tm|Tm|tM)?[\s\-]*[A-Za-z0-9]{5}\s*" aria-describedby="ref-err"><small class="field-err" id="ref-err" hidden>Format attendu : TM- suivi de 5 caractères (ex : TM-AB12C).</small></label>
    <label><span>Téléphone utilisé pour la commande</span><input name="phone" type="tel" inputmode="tel" required maxlength="20" value="${esc(phone)}" autocomplete="tel" placeholder="06 12 34 56 78" aria-describedby="phone-err"><small class="field-err" id="phone-err" hidden>Numéro marocain attendu (ex : 06 12 34 56 78).</small></label>
    <button type="submit" data-busy="Recherche…">Voir ma commande</button>
    <p class="fine left">Votre commande n'est montrée qu'avec son numéro et le bon téléphone. On n'affiche ni votre nom ni votre adresse.</p>
  </form>
  ${result}`,
  });
}

// ---------------- Sell your gear ----------------
export function sellPage(env, { error = "", form = {}, done = null } = {}, origin = "") {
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
  return helpPage(env, origin, {
    path: "/vendre",
    title: "Vendez votre matériel",
    crumbLabel: "Vendre mon matériel",
    description: "Vendez ou échangez votre appareil photo, objectif ou matériel vidéo. Proposition rapide et sans engagement.",
    narrow: true,
    body: `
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
  </form>`,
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
