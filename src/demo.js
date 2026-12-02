// Demo catalogue to make the store look alive while real products are being photographed.
// Every demo product is flagged (products.demo = 1) so it can be removed in one go.
import { createProduct } from "./db.js";

const D = (name, brand, category, condition, price, imgs, extra = {}) => ({ name, brand, category, condition, price, imgs, ...extra });

export const DEMO_PRODUCTS = [
  D("A7 IV (boîtier nu)", "Sony", "boitier", "occasion", 18500, ["a7iv", "a7iv-2"], { shutter_count: 8200, old_price: 19900,
    description: "Sony A7 IV d'occasion, hybride plein format 33 Mpx pour la photo et la vidéo 4K 60p 10 bits.\n• Stabilisation 5 axes, autofocus temps réel (yeux, visages, animaux)\n• Écran orientable, double slot de cartes\n• 8 200 déclenchements, très bon état, écran sans rayure\nInclus : boîtier, batterie NP-FZ100, chargeur, sangle." }),
  D("EOS R6", "Canon", "boitier", "occasion", 16900, ["r6", "r6-2"], { shutter_count: 21400,
    description: "Canon EOS R6 d'occasion, hybride plein format 20 Mpx, une référence en basse lumière.\n• Stabilisation intégrée jusqu'à 8 stops, Dual Pixel AF II\n• Vidéo 4K 60p, rafale 12 i/s (20 i/s en électronique)\n• 21 400 déclenchements, bon état général\nInclus : boîtier, 2 batteries LP-E6NH, chargeur." }),
  D("Z6 II", "Nikon", "boitier", "occasion", 13900, ["z6ii"], { shutter_count: 15600,
    description: "Nikon Z6 II d'occasion, hybride plein format 24,5 Mpx polyvalent photo et vidéo 4K.\n• Double processeur EXPEED 6, rafale 14 i/s\n• Stabilisation 5 axes, double slot de cartes\n• 15 600 déclenchements, petites marques d'usage sur la poignée\nInclus : boîtier, batterie, chargeur." }),
  D("X-T4", "Fujifilm", "boitier", "occasion", 11500, ["xt4", "xt4-2"], { shutter_count: 9800,
    description: "Fujifilm X-T4 d'occasion, hybride APS-C 26 Mpx au look rétro, idéal photo de rue et vidéo.\n• Stabilisation 5 axes, simulations de film Fujifilm\n• Vidéo 4K 60p, écran entièrement orientable\n• 9 800 déclenchements, état proche du neuf\nInclus : boîtier, batterie NP-W235, chargeur, boîte d'origine." }),
  D("EOS 2000D + 18-55mm", "Canon", "boitier", "neuf", 4990, ["2000d"], { stock: 3,
    description: "Canon EOS 2000D neuf avec objectif 18-55 mm : le reflex idéal pour débuter en photo.\n• Capteur APS-C 24,1 Mpx, vidéo Full HD\n• Wi-Fi et NFC pour transférer vos photos sur smartphone\n• Viseur optique, mode guidé pour apprendre\nInclus : boîtier, objectif EF-S 18-55 mm, batterie, chargeur. Garantie fabricant." }),
  D("ZV-E10 + 16-50mm", "Sony", "boitier", "neuf", 7490, ["zve10"], { stock: 2,
    description: "Sony ZV-E10 neuf avec objectif 16-50 mm, l'hybride pensé pour le vlog et les créateurs de contenu.\n• Capteur APS-C 24,2 Mpx, vidéo 4K\n• Écran orientable face caméra, micro directionnel avec bonnette\n• Objectifs interchangeables (monture Sony E)\nInclus : boîtier, objectif 16-50 mm, batterie, bonnette. Garantie fabricant." }),
  D("FE 24-70mm f/2.8 GM", "Sony", "objectif", "occasion", 12900, ["2470gm", "2470gm-2"], { old_price: 14500,
    description: "Objectif Sony FE 24-70 mm f/2.8 GM d'occasion, le zoom standard professionnel pour hybrides plein format Sony.\n• Ouverture f/2.8 constante, piqué G Master\n• Tropicalisé (poussière et humidité), filtre 82 mm\n• Optique impeccable : sans champignon, buée ni rayure\nInclus : objectif, pare-soleil, bouchons avant et arrière." }),
  D("16mm f/1.4 DC DN Contemporary", "Sigma", "objectif", "neuf", 3990, ["sigma16"], { stock: 2,
    description: "Objectif Sigma 16 mm f/1.4 DC DN Contemporary neuf, grand-angle très lumineux pour hybrides APS-C (équivalent 24 mm).\n• Parfait pour le vlog, le paysage et les photos de nuit\n• Autofocus rapide et silencieux, compatible vidéo\n• Monture Sony E\nInclus : objectif, pare-soleil, bouchons. Garantie fabricant." }),
  D("RF 24-105mm f/4L IS USM", "Canon", "objectif", "occasion", 7900, ["rf24105"], {
    description: "Objectif Canon RF 24-105 mm f/4L IS USM d'occasion, le zoom série L tout-terrain pour hybrides Canon R.\n• Stabilisé jusqu'à 5 stops, autofocus Nano USM silencieux\n• Ouverture f/4 constante, construction tropicalisée\n• Bagues souples, optique propre\nInclus : objectif, pare-soleil, bouchons." }),
  D("33mm f/1.4 AF", "Viltrox", "objectif", "neuf", 1890, ["viltrox33"], { stock: 4,
    description: "Objectif Viltrox 33 mm f/1.4 AF neuf, focale fixe lumineuse pour APS-C (équivalent 50 mm).\n• Joli flou d'arrière-plan pour le portrait\n• Autofocus STM rapide, compatible détection des yeux\n• Monture Fujifilm X\nInclus : objectif, pare-soleil, bouchons." }),
  D("RS 4 Mini (stabilisateur)", "DJI", "video", "neuf", 3990, ["rs4mini"], { stock: 2,
    description: "Stabilisateur DJI RS 4 Mini neuf, gimbal 3 axes compact pour hybrides et objectifs légers.\n• Charge jusqu'à 2 kg, passage au format vertical en un geste\n• Équilibrage rapide, écran tactile, application Ronin\n• Idéal pour le vlog, les mariages et les vidéos produits\nInclus : stabilisateur, plateau, trépied, câbles. Garantie fabricant." }),
  D("Mini 4 Pro (drone)", "DJI", "video", "neuf", 9490, ["mini4pro"], { stock: 1, old_price: 9990,
    description: "Drone DJI Mini 4 Pro neuf, moins de 249 g, vidéo 4K HDR et photo 48 Mpx.\n• Détection d'obstacles omnidirectionnelle\n• Ralenti 4K 100 i/s, mode vertical natif\n• Suivi intelligent ActiveTrack\nInclus : drone, radiocommande, batterie, hélices de rechange. Garantie fabricant." }),
  D("HERO12 Black", "GoPro", "video", "neuf", 3790, ["hero12"], { stock: 3,
    description: "Caméra d'action GoPro HERO12 Black neuve, vidéo 5,3K et photo 27 Mpx.\n• Stabilisation HyperSmooth 6.0, horizon toujours droit\n• Étanche jusqu'à 10 m sans caisson\n• Parfaite pour le sport, la moto, la mer et le voyage\nInclus : caméra, batterie Enduro, support, câble USB-C. Garantie fabricant." }),
  D("Panneau LED SL60W", "Godox", "video", "neuf", 1590, ["sl60w"], { stock: 3,
    description: "Lumière LED Godox SL60W neuve, éclairage continu 60 W en 5600K pour la vidéo et le studio.\n• Monture Bowens : compatible softbox et réflecteurs\n• Ventilation silencieuse pour l'interview et le podcast\n• Télécommande, intensité réglable\nInclus : lampe, réflecteur, télécommande, câble d'alimentation." }),
  D("Micro VideoMic GO II", "Rode", "accessoire", "neuf", 990, ["videomic"], { stock: 5,
    description: "Micro canon Rode VideoMic GO II neuf, ultra-léger (33 g) pour un son clair en vidéo.\n• Sans pile : alimenté par l'appareil photo\n• Sortie jack 3,5 mm et USB-C (appareil photo, smartphone, ordinateur)\n• Son directionnel qui réduit les bruits autour\nInclus : micro, support antichoc, bonnette, câbles." }),
  D("Trépied Befree Advanced", "Manfrotto", "accessoire", "neuf", 1690, ["befree"], { stock: 3,
    description: "Trépied de voyage Manfrotto Befree Advanced neuf, compact, léger et stable.\n• Charge jusqu'à 8 kg, rotule ball fluide\n• Verrouillage rapide des jambes par leviers\n• Se replie à environ 40 cm pour le sac à dos\nInclus : trépied, rotule, plateau rapide, housse." }),
  D("Carte SD Extreme PRO 128 Go", "SanDisk", "accessoire", "neuf", 290, ["sdcard"], { stock: 10,
    description: "Carte mémoire SanDisk Extreme PRO SDXC 128 Go neuve, rapide et fiable pour la photo et la vidéo 4K.\n• Lecture jusqu'à 200 Mo/s, écriture jusqu'à 90 Mo/s\n• Classes UHS-I, U3 et V30 pour la vidéo 4K\n• Résistante à l'eau, aux chocs et aux températures extrêmes\nNeuve, emballage scellé." }),
  D("Sac à dos photo 20 L", "Lowepro", "accessoire", "neuf", 1290, ["backpack"], { stock: 2,
    description: "Sac à dos photo Lowepro 20 L neuf, pour transporter tout votre matériel en sécurité.\n• Séparateurs modulables : 1 boîtier, 3 à 4 objectifs, accessoires\n• Poche pour ordinateur portable jusqu'à 14 pouces\n• Accès rapide, attache pour trépied\nNeuf." }),
  D("Batterie NP-FZ100", "Sony", "accessoire", "neuf", 450, ["npfz100"], { stock: 6,
    description: "Batterie Sony NP-FZ100 neuve, originale, pour hybrides Sony plein format et APS-C.\n• Compatible A7 III, A7 IV, A7R III, A7R IV, A7R V, A9, A1, FX3, A6600, A6700\n• Grande autonomie (2 280 mAh)\n• Idéale comme batterie de secours en reportage\nNeuve." }),
];

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function asset(env, origin, path) {
  const res = await env.ASSETS.fetch(new Request(`${origin}${path}`));
  if (!res.ok) throw new Error(`Missing demo image ${path}`);
  return toBase64(await res.arrayBuffer());
}

// Loads demo products a few at a time (Cloudflare's free plan limits work per request).
// Call again until `remaining` is 0. Products already loaded are skipped, so it can resume after any failure.
export async function loadDemo(env, origin, batch = 2) {
  const { results } = await env.DB.prepare(`SELECT name FROM products WHERE demo = 1`).all();
  const have = new Set(results.map((r) => r.name));
  const pending = DEMO_PRODUCTS.filter((d) => !have.has(d.name));
  // Keep descriptions of already-loaded demo products up to date.
  if (have.size) await env.DB.batch(DEMO_PRODUCTS.filter((d) => have.has(d.name)).map((d) => env.DB.prepare(`UPDATE products SET description = ? WHERE demo = 1 AND name = ?`).bind(d.description, d.name)));
  let added = 0;
  for (const d of pending.slice(0, batch)) {
    const images = [];
    for (const key of d.imgs) {
      images.push({ data: await asset(env, origin, `/demo/${key}.webp`), thumb: await asset(env, origin, `/demo/${key}-t.webp`), mime: "image/webp" });
    }
    const p = await createProduct(env.DB, { ...d, stock: d.stock ?? 1, active: true, images });
    await env.DB.prepare(`UPDATE products SET demo = 1 WHERE id = ?`).bind(p.id).run();
    added++;
  }
  return { added, total: DEMO_PRODUCTS.length, loaded: have.size + added, remaining: pending.length - added };
}

export async function removeDemo(env) {
  const { results } = await env.DB.prepare(`SELECT id FROM products WHERE demo = 1`).all();
  if (!results.length) return { removed: 0 };
  const ids = results.map((r) => r.id);
  const marks = ids.map(() => "?").join(",");
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM images WHERE product_id IN (${marks})`).bind(...ids),
    env.DB.prepare(`DELETE FROM products WHERE id IN (${marks})`).bind(...ids),
  ]);
  return { removed: ids.length };
}
