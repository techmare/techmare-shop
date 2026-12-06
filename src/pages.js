// Info pages: À propos, Livraison & retours, Garantie.
// Warranty comes from Backoffice → Storefront (site.js); delivery delay from wrangler.jsonc "vars".
import { layout, esc } from "./views.js";
import { warrantyUsed, warrantyNew, warrantySummary } from "./site.js";
import { GRADES } from "./db.js";
import { deliveryFeesText } from "./policy.js";

export const INFO_PAGES = ["/a-propos", "/livraison-retours", "/garantie"];

function page(env, origin, path, { title, description, body }) {
  return layout(env, {
    title,
    description,
    url: `${origin}${path}`,
    body: `<article class="info-page">${body}
  <aside class="info-cta">
    <b>Une question ?</b>
    <span>On répond vite sur WhatsApp.</span>
    <a class="btn wa" href="https://wa.me/${esc(env.WHATSAPP)}" target="_blank" rel="noopener">Écrire sur WhatsApp</a>
  </aside>
</article>`,
  });
}

export function infoPage(env, origin, path, rules) {
  const wUsed = warrantyUsed(env), wNew = warrantyNew(env);
  const delay = esc(env.DELIVERY_DELAY || "24 à 72 h");

  if (path === "/a-propos")
    return page(env, origin, path, {
      title: "À propos",
      description: "Techmare Camera, boutique 100&nbsp;% en ligne de matériel photo et vidéo au Maroc. Testez avant de payer, livraison partout au Maroc.",
      body: `
<p class="kicker">À propos</p>
<h1>Du matériel photo &amp; vidéo, sans prise de risque.</h1>
<p class="intro">Techmare Camera est une boutique 100&nbsp;% en ligne de matériel photo et vidéo au Maroc. Notre idée est simple : vous permettre d'acheter un appareil, neuf ou d'occasion, sans vous déplacer et sans mauvaise surprise.</p>

<h2>Pourquoi nous faire confiance</h2>
<ul class="points">
  <li><b>Vous testez avant de payer.</b> À la livraison, vous ouvrez le colis et vous essayez le matériel. S'il ne vous convient pas, vous ne payez rien.</li>
  <li><b>Chaque occasion est vérifiée.</b> Nombre de déclenchements, capteur, autofocus, écran, boutons et batterie : on contrôle tout avant de mettre en vente.</li>
  <li><b>Des défauts montrés, pas cachés.</b> Chaque particularité d'un exemplaire est écrite dans sa fiche. Quand la fiche n'a que des photos d'illustration, c'est indiqué, et on vous envoie des photos réelles sur WhatsApp.</li>
  <li><b>Une vraie garantie.</b> ${warrantySummary(env)}, à partir de la livraison. <a href="/garantie">Voir la garantie</a></li>
  <li><b>Des prix clairs.</b> Le prix affiché est le prix payé pour l'article, sans frais cachés.</li>
</ul>

<h2>Ce que nous proposons</h2>
<p>Boîtiers, objectifs, matériel vidéo et accessoires, neufs et d'occasion. Nous vendons uniquement du matériel : pas de prestation de tournage ou de photo.</p>

<h2>Comment ça marche</h2>
<ol class="steps-list">
  <li><b>Choisissez</b> votre matériel sur le site.</li>
  <li><b>Commandez en 1 minute</b> : nom, téléphone et ville. Sans compte, sans carte bancaire.</li>
  <li><b>On vous appelle</b> pour confirmer la commande et la livraison.</li>
  <li><b>Recevez, testez, payez.</b> Livraison en ${delay}, partout au Maroc.</li>
</ol>

${env.SITE?.tiktok || env.SITE?.instagram ? `<h2>Suivez-nous</h2>
<p>On publie nos arrivages, nos tests et nos conseils en vidéo.</p>
<div class="social-btns">
  ${env.SITE?.tiktok ? `<a class="btn ghost" href="${esc(env.SITE.tiktok)}" target="_blank" rel="noopener">TikTok</a>` : ""}
  ${env.SITE?.instagram ? `<a class="btn ghost" href="${esc(env.SITE.instagram)}" target="_blank" rel="noopener">Instagram</a>` : ""}
</div>` : ""}`,
    });

  if (path === "/livraison-retours")
    return page(env, origin, path, {
      title: "Livraison & retours",
      description: `Livraison partout au Maroc en ${env.DELIVERY_DELAY || "24 à 72 h"}, paiement à la livraison, test avant paiement et retours sous 7 jours.`,
      body: `
<p class="kicker">Aide</p>
<h1>Livraison &amp; retours</h1>

<h2>Livraison</h2>
<ul class="points">
  <li><b>Partout au Maroc.</b> Nous livrons dans toutes les villes.</li>
  <li><b>Délai : ${delay}</b> après la confirmation de votre commande par téléphone.</li>
  <li><b>Frais de livraison :</b> ${esc(deliveryFeesText(rules))}</li>
  <li><b>Paiement à la livraison</b>, en espèces, au livreur. Aucun paiement en ligne.</li>
</ul>

<h2>À la réception : testez avant de payer</h2>
<p>Ouvrez le colis devant le livreur, vérifiez que tout est complet et essayez le matériel. Si quelque chose ne va pas, vous pouvez refuser le colis sans rien payer.</p>

<h2>Retours</h2>
<ul class="points">
  <li><b>7 jours pour changer d'avis</b> après la réception.</li>
  <li>L'article doit être retourné <b>complet et dans l'état où vous l'avez reçu</b> (accessoires, boîte, câbles).</li>
  <li><b>Remboursement sous 15 jours</b> maximum après la réception du retour.</li>
  <li>Si l'article est défectueux ou ne correspond pas à l'annonce, le retour est à notre charge.</li>
</ul>

<h2>Comment faire un retour</h2>
<ol class="steps-list">
  <li>Écrivez-nous sur WhatsApp avec votre <b>numéro de commande</b> (ex : TM-AB12C).</li>
  <li>Expliquez la raison du retour, avec une photo ou une vidéo si possible.</li>
  <li>On vous indique comment nous renvoyer l'article.</li>
</ol>`,
    });

  if (path === "/garantie")
    return page(env, origin, path, {
      title: "Garantie",
      description: `Garantie ${warrantySummary(env)}. Matériel photo testé, retour sous 7 jours.`,
      body: `
<p class="kicker">Aide</p>
<h1>Garantie</h1>

<div class="cards2">
  <div class="infocard">
    <span class="badge occasion">Occasion</span>
    <b>${wUsed} mois de garantie</b>
    <p>À partir de la date de livraison. Chaque article est testé et vérifié avant l'envoi.</p>
  </div>
  <div class="infocard">
    <span class="badge neuf">Neuf</span>
    <b>${wNew} mois de garantie</b>
    <p>À partir de la date de livraison. Matériel neuf, vérifié avant l'envoi.</p>
  </div>
</div>

<h2 id="etats">Nos états d'occasion</h2>
<p>Chaque article d'occasion est testé, puis noté selon son aspect. L'état ne change rien au fonctionnement : tout est vérifié et garanti.</p>
<dl class="grades">${Object.values(GRADES).map((g) => `<dt>${esc(g.label)}</dt><dd>${esc(g.desc)}</dd>`).join("")}</dl>
<p class="fine left">Le nombre de déclenchements (l'« odomètre » d'un appareil photo) est indiqué sur chaque boîtier d'occasion. Un éventuel défaut est toujours précisé dans « À savoir sur cet exemplaire ».</p>
<h2>Ce qui est couvert</h2>
<p>Les pannes de fonctionnement qui ne sont pas dues à une mauvaise utilisation : l'appareil ne s'allume plus, l'autofocus ne fonctionne plus, un bouton ou l'écran ne répond plus, etc.</p>

<h2>Ce qui n'est pas couvert</h2>
<ul class="points">
  <li>Les chutes, chocs et casses.</li>
  <li>L'eau, l'humidité, le sable et l'oxydation.</li>
  <li>Un appareil ouvert ou réparé par quelqu'un d'autre.</li>
  <li>L'usure normale et les marques esthétiques déjà signalées dans l'annonce.</li>
</ul>

<h2>Comment l'utiliser</h2>
<ol class="steps-list">
  <li>Écrivez-nous sur WhatsApp avec votre <b>numéro de commande</b>.</li>
  <li>Décrivez le problème, avec une vidéo si possible.</li>
  <li>Après diagnostic, on <b>répare</b>, on <b>remplace</b> l'article, ou on vous <b>rembourse</b> s'il ne peut pas être réparé.</li>
</ol>
<p class="note">Gardez votre numéro de commande : il sert de preuve d'achat.</p>`,
    });

  return null;
}
