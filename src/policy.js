// Customer-facing policy wording, written once and reused by the FAQ, the delivery page and the homepage,
// so every page explains delivery fees, returns and warranty the same way.
import { fmt } from "./notify.js";
import { warrantyUsed, warrantyNew } from "./site.js";

// One fee for every city: a default fee is set and no city has a different one (Backoffice → Settings → Delivery).
// Every page words delivery from this, so the homepage, product page, basket and policy never disagree.
export const flatFee = (rules) => (rules && rules.default !== null && rules.default !== undefined && rules.cities.every((c) => c.fee === rules.default) ? rules.default : null);

// Short line: "40 DH, partout au Maroc" or "Partout au Maroc, frais selon la ville".
export function deliveryShort(rules) {
  const f = flatFee(rules);
  return f === 0 ? "Offerte, partout au Maroc" : f !== null ? `${fmt(f)} DH, partout au Maroc` : "Partout au Maroc, frais selon la ville";
}

// Delivery fees, from the real settings (Backoffice → Settings → Delivery).
export function deliveryFeesText(rules) {
  const r = rules || { default: null, freeOver: null, cities: [] };
  const free = r.freeOver !== null ? ` La livraison est offerte dès ${fmt(r.freeOver)} DH d'achat.` : "";
  const flat = flatFee(r);
  if (flat !== null) return `${flat === 0 ? "La livraison est offerte" : `${fmt(flat)} DH`}, quelle que soit la ville. Affichés dans le panier avant de commander.${free} Rien n'est ajouté à la réception.`;
  if (r.default === null && !r.cities.length)
    return `Les frais dépendent de votre ville. On vous les annonce à l'appel de confirmation, avant l'envoi : vous validez le total avant que le colis parte.${free} Rien n'est ajouté à la réception.`;
  return `Les frais dépendent de votre ville et s'affichent dans le panier dès que vous la choisissez, avant de commander.${free}${r.default === null ? " Si votre ville n'a pas encore de tarif affiché, on vous l'annonce à l'appel de confirmation, avant l'envoi." : ""} Rien n'est ajouté à la réception.`;
}

export function faqItems(env, rules) {
  const delay = env.DELIVERY_DELAY || "24 à 48 h";
  // Grouped by what the customer wants to do (the question texts are kept: the homepage links to their anchors).
  const excl = env.SITE?.warrantyExcl || [];
  return [
    ["Commander", [
      ["Comment passer commande ?", "Ajoutez vos articles au panier, puis indiquez votre nom, votre téléphone et votre ville. C'est tout : pas de compte à créer. On vous appelle ensuite pour confirmer la commande avant l'envoi."],
      ["Puis-je modifier ou annuler ma commande ?", "Oui, tant qu'elle n'est pas expédiée. Écrivez-nous sur WhatsApp avec votre numéro de commande."],
      ["Comment suivre ma commande ?", "Sur la page « Suivre ma commande », avec votre numéro de commande (ex : TM-AB12C) et votre téléphone."],
    ]],
    ["Payer", [
      ["Dois-je payer en ligne ?", "Non. Vous payez en espèces au livreur, à la réception du colis. Aucune carte bancaire n'est demandée sur le site."],
      ["Puis-je tester le matériel avant de payer ?", "Oui. À la livraison, ouvrez le colis devant le livreur et essayez le matériel. S'il ne vous convient pas, vous refusez le colis sans rien payer : ni l'article, ni la livraison."],
    ]],
    ["Livraison", [
      ["Livrez-vous dans ma ville ?", "Oui, nous livrons partout au Maroc."],
      ["Quels sont les délais ?", `En général ${delay} après la confirmation de votre commande par téléphone.`],
      ["Combien coûte la livraison ?", deliveryFeesText(rules)],
    ]],
    ["Retours", [
      ["Puis-je retourner un article ?", env.SITE?.returns || ""],
    ]],
    ["Garantie", [
      ["Mon appareil tombe en panne, que faire ?", "Écrivez-nous sur WhatsApp avec votre numéro de commande et une vidéo du problème. On examine le problème et on vous répond avec la solution prévue par la garantie."],
      ...(excl.length ? [["Qu'est-ce que la garantie ne couvre pas ?", excl.map((x) => x.replace(/\.$/, "")).join(" ; ") + "."]] : []),
    ]],
    ["Matériel neuf", [
      ["Le matériel neuf est-il garanti ?", `Oui : ${warrantyNew(env)} mois à partir de la livraison.`],
    ]],
    ["Matériel d'occasion", [
      ["Comment savoir si un appareil d'occasion est en bon état ?", "Chaque appareil est contrôlé avant la mise en vente : capteur, autofocus, écran, boutons, batterie et nombre de déclenchements. Les éventuels défauts sont écrits dans le rapport d'état de l'annonce, et on vous envoie des photos réelles sur WhatsApp si vous le souhaitez."],
      ["Qu'est-ce que le nombre de déclenchements ?", "C'est le nombre de photos prises par l'appareil, comme le kilométrage d'une voiture. Plus il est bas, moins l'obturateur est usé. Nous l'indiquons pour chaque boîtier d'occasion."],
      ["L'occasion est-elle garantie ?", `Oui : ${warrantyUsed(env)} mois de garantie à partir de la livraison. Le matériel neuf est garanti ${warrantyNew(env)} mois.`],
    ]],
    ["Conseil", [
      ["Pouvez-vous m'aider à choisir ?", "Oui. Écrivez-nous sur WhatsApp ce que vous voulez photographier ou filmer et votre budget. Nos Notes répondent aussi aux questions les plus fréquentes."],
    ]],
    ["Vendre ou échanger", [
      ["Rachetez-vous du matériel ?", "Oui. Décrivez votre appareil sur la page « Vendez votre matériel » et on vous fait une proposition, sans engagement."],
    ]],
  ];
}

// Stable anchor for a question on /faq, so the homepage can link to one answer (it opens on arrival, see ui.js).
export const faqId = (q) => "q-" + q.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
