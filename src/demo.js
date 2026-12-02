// Demo catalogue to make the store look alive while real products are being photographed.
// Every demo product is flagged (products.demo = 1) so it can be removed in one go.
import { createProduct } from "./db.js";

const D = (name, brand, category, condition, price, imgs, extra = {}) => ({ name, brand, category, condition, price, imgs, ...extra });

export const DEMO_PRODUCTS = [
  D("A7 IV (boîtier nu)", "Sony", "boitier", "occasion", 18500, ["a7iv", "a7iv-2"], { shutter_count: 8200, old_price: 19900,
    description: "Plein format 33 Mpx, vidéo 4K 60p. Très bon état, aucune rayure sur l'écran.\nLivré avec batterie, chargeur et sangle." }),
  D("EOS R6", "Canon", "boitier", "occasion", 16900, ["r6", "r6-2"], { shutter_count: 21400,
    description: "Plein format 20 Mpx, stabilisation intégrée, excellent en basse lumière.\nLivré avec 2 batteries et chargeur." }),
  D("Z6 II", "Nikon", "boitier", "occasion", 13900, ["z6ii"], { shutter_count: 15600,
    description: "Plein format 24 Mpx, double slot de cartes. Petites marques d'usage sur la poignée.\nLivré avec batterie et chargeur." }),
  D("X-T4", "Fujifilm", "boitier", "occasion", 11500, ["xt4", "xt4-2"], { shutter_count: 9800,
    description: "APS-C 26 Mpx, stabilisation intégrée, simulations de film Fujifilm.\nÉtat proche du neuf, boîte d'origine." }),
  D("EOS 2000D + 18-55mm", "Canon", "boitier", "neuf", 4990, ["2000d"], { stock: 3,
    description: "Le kit idéal pour débuter : 24 Mpx, Wi-Fi, objectif 18-55mm inclus.\nNeuf, garantie fabricant." }),
  D("ZV-E10 + 16-50mm", "Sony", "boitier", "neuf", 7490, ["zve10"], { stock: 2,
    description: "Pensé pour la vidéo et les créateurs de contenu : écran orientable, micro intégré directionnel.\nNeuf, garantie fabricant." }),
  D("FE 24-70mm f/2.8 GM", "Sony", "objectif", "occasion", 12900, ["2470gm", "2470gm-2"], { old_price: 14500,
    description: "Le zoom pro polyvalent. Optique impeccable, sans champignon ni rayure.\nLivré avec pare-soleil et bouchons." }),
  D("16mm f/1.4 DC DN Contemporary", "Sigma", "objectif", "neuf", 3990, ["sigma16"], { stock: 2,
    description: "Grand-angle très lumineux pour APS-C, parfait pour le vlog et le paysage.\nNeuf, garantie fabricant." }),
  D("RF 24-105mm f/4L IS USM", "Canon", "objectif", "occasion", 7900, ["rf24105"], {
    description: "Zoom série L stabilisé, idéal en voyage. Bagues souples, optique propre.\nLivré avec pare-soleil." }),
  D("33mm f/1.4 AF", "Viltrox", "objectif", "neuf", 1890, ["viltrox33"], { stock: 4,
    description: "Focale fixe lumineuse avec autofocus, superbe flou d'arrière-plan à petit prix.\nNeuf." }),
  D("RS 4 Mini (stabilisateur)", "DJI", "video", "neuf", 3990, ["rs4mini"], { stock: 2,
    description: "Stabilisateur 3 axes compact pour hybrides, mode vertical en un geste.\nNeuf, garantie fabricant." }),
  D("Mini 4 Pro (drone)", "DJI", "video", "neuf", 9490, ["mini4pro"], { stock: 1, old_price: 9990,
    description: "Moins de 249 g, vidéo 4K HDR, détection d'obstacles omnidirectionnelle.\nNeuf, garantie fabricant." }),
  D("HERO12 Black", "GoPro", "video", "neuf", 3790, ["hero12"], { stock: 3,
    description: "Caméra d'action 5.3K, étanche à 10 m, stabilisation HyperSmooth.\nNeuf, garantie fabricant." }),
  D("Panneau LED SL60W", "Godox", "video", "neuf", 1590, ["sl60w"], { stock: 3,
    description: "Lumière continue 60 W, température 5600K, silencieuse. Idéale pour l'interview et le studio.\nNeuf." }),
  D("Micro VideoMic GO II", "Rode", "accessoire", "neuf", 990, ["videomic"], { stock: 5,
    description: "Micro canon ultra-léger pour appareil photo, sans pile. Son clair et directionnel.\nNeuf." }),
  D("Trépied Befree Advanced", "Manfrotto", "accessoire", "neuf", 1690, ["befree"], { stock: 3,
    description: "Trépied de voyage compact et stable, rotule ball incluse, charge max 8 kg.\nNeuf." }),
  D("Carte SD Extreme PRO 128 Go", "SanDisk", "accessoire", "neuf", 290, ["sdcard"], { stock: 10,
    description: "Jusqu'à 200 Mo/s, V30 pour la vidéo 4K.\nNeuve, emballage scellé." }),
  D("Sac à dos photo 20 L", "Lowepro", "accessoire", "neuf", 1290, ["backpack"], { stock: 2,
    description: "Sac à dos avec séparateurs modulables pour un boîtier, 3 à 4 objectifs et un ordinateur 14\".\nNeuf." }),
  D("Batterie NP-FZ100", "Sony", "accessoire", "neuf", 450, ["npfz100"], { stock: 6,
    description: "Batterie compatible A7 III, A7 IV, A7R, A9 et FX3.\nNeuve." }),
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
