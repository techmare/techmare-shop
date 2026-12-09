// Store structure: product families (menu), subcategories ("types"), lens mounts ("systems") and sensor sizes.
// Type, mount and sensor can be set per product in the backoffice; when left empty they are worked out
// from the name, brand, specs and description, so older products fit the new menu without retyping anything.

export const FAMILIES = {
  boitier: { label: "Appareils photo", slug: "appareils-photo", intro: "Hybrides, reflex et caméras d'action, neufs et d'occasion vérifiés." },
  objectif: { label: "Objectifs", slug: "objectifs", intro: "Zooms et focales fixes pour chaque monture, neufs et d'occasion vérifiés." },
  audio: { label: "Audio", slug: "audio", intro: "Micros pour un son clair en vidéo, en interview et en podcast." },
  eclairage: { label: "Éclairage", slug: "eclairage", intro: "Lumières LED et flashs pour la vidéo, le studio et le portrait." },
  support: { label: "Supports & stabilisation", short: "Supports", slug: "supports", intro: "Trépieds et stabilisateurs pour des images nettes et fluides." },
  accessoire: { label: "Accessoires", slug: "accessoires", intro: "Batteries, cartes mémoire, sacs et filtres." },
};

export const TYPES = {
  hybride: { cat: "boitier", label: "Hybrides", one: "Hybride", slug: "hybrides" },
  reflex: { cat: "boitier", label: "Reflex", one: "Reflex", slug: "reflex" },
  action: { cat: "boitier", label: "Caméras d'action & vlog", one: "Caméra d'action", slug: "cameras-action" },
  zoom: { cat: "objectif", label: "Zooms", one: "Zoom", slug: "zooms" },
  fixe: { cat: "objectif", label: "Focales fixes", one: "Focale fixe", slug: "focales-fixes" },
  micro: { cat: "audio", label: "Micros", one: "Micro", slug: "micros" },
  led: { cat: "eclairage", label: "Lumières LED", one: "LED", slug: "led" },
  flash: { cat: "eclairage", label: "Flashs", one: "Flash", slug: "flashs" },
  trepied: { cat: "support", label: "Trépieds", one: "Trépied", slug: "trepieds" },
  stabilisateur: { cat: "support", label: "Stabilisateurs", one: "Stabilisateur", slug: "stabilisateurs" },
  batterie: { cat: "accessoire", label: "Batteries", one: "Batterie", slug: "batteries" },
  carte: { cat: "accessoire", label: "Cartes mémoire", one: "Carte mémoire", slug: "cartes-memoire" },
  sac: { cat: "accessoire", label: "Sacs", one: "Sac", slug: "sacs" },
  filtre: { cat: "accessoire", label: "Filtres", one: "Filtre", slug: "filtres" },
};

export const MOUNTS = {
  "sony-e": { label: "Sony E", brand: "sony", models: "A7, A6000, ZV-E10, FX3…" },
  "canon-rf": { label: "Canon RF", brand: "canon", models: "EOS R, R6, R8, R50…" },
  "canon-ef": { label: "Canon EF", brand: "canon", models: "EOS 2000D, 250D, 90D, 5D…" },
  "nikon-z": { label: "Nikon Z", brand: "nikon", models: "Z5, Z6, Z50, Zf…" },
  "nikon-f": { label: "Nikon F", brand: "nikon", models: "D3500, D7500, D750…" },
  "fujifilm-x": { label: "Fujifilm X", brand: "fujifilm", models: "X-T4, X-S20, X-T30…" },
};

export const SENSORS = { ff: "Plein format", apsc: "APS-C" };

const low = (x) => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function inferMount(p) {
  const b = low(p.brand), n = low(p.name), d = low(`${p.specs || ""}\n${p.description || ""}`);
  const fromText = () => {
    const m = d.match(/monture\s*:?\s*(sony e|sony fe|canon rf|canon ef(?:-s)?|nikon z|nikon f|fujifilm x|fuji x)/);
    if (!m) return null;
    return { "sony e": "sony-e", "sony fe": "sony-e", "canon rf": "canon-rf", "nikon z": "nikon-z", "nikon f": "nikon-f", "fujifilm x": "fujifilm-x", "fuji x": "fujifilm-x" }[m[1]] || (m[1].startsWith("canon ef") ? "canon-ef" : null);
  };
  if (p.category === "boitier") {
    if (/gopro|hero\d|osmo|insta360/.test(`${b} ${n}`)) return null;
    if (b === "canon") return /\beos r\d|\beos r\b|\br\d{1,2}\b|\brp\b/.test(n) ? "canon-rf" : "canon-ef";
    if (b === "nikon") return /\bz ?\d|\bzf|\bz30/.test(n) ? "nikon-z" : "nikon-f";
    if (b === "sony") return "sony-e";
    if (b === "fujifilm") return "fujifilm-x";
    return fromText();
  }
  if (p.category === "objectif") {
    if (/\brf\b/.test(n)) return "canon-rf";
    if (/\bef(-s|-m)?\b/.test(n)) return "canon-ef";
    if (b === "sony" || /\bfe\b/.test(n)) return "sony-e";
    if (b === "nikon") return /\bz\b|nikkor z/.test(n) ? "nikon-z" : "nikon-f";
    if (b === "fujifilm" || /\bxf\b/.test(n)) return "fujifilm-x";
    return fromText();
  }
  return null;
}

function inferType(p) {
  const t = low(`${p.brand} ${p.name}`);
  switch (p.category) {
    case "boitier":
      if (/gopro|hero\d|osmo|insta360|action/.test(t)) return "action";
      return ["canon-ef", "nikon-f"].includes(p.mount || inferMount(p)) ? "reflex" : "hybride";
    case "objectif": return /\d+\s*-\s*\d+\s*mm/.test(t) ? "zoom" : "fixe";
    case "audio": return "micro";
    case "eclairage": return /flash|speedlite/.test(t) ? "flash" : "led";
    case "support": return /stabil|gimbal|\brs ?\d|ronin|crane|smooth/.test(t) ? "stabilisateur" : "trepied";
    case "accessoire":
      if (/batterie|\bnp-|lp-e|en-el|battery/.test(t)) return "batterie";
      if (/carte|\bsd\b|cfexpress|micro ?sd/.test(t)) return "carte";
      if (/\bsac\b|backpack|sacoche|housse/.test(t)) return "sac";
      if (/filtre|\bnd\b|\buv\b|polar/.test(t)) return "filtre";
      return null;
  }
  return null;
}

function inferSensor(p) {
  if (!["boitier", "objectif"].includes(p.category)) return null;
  const d = low(`${p.specs || ""}\n${p.description || ""}\n${p.name}`);
  if (/aps-c|\bdc\b|ef-s/.test(d)) return "apsc";
  if (/plein format|full frame|\bfe\b/.test(d)) return "ff";
  return null;
}

// "Compatible avec" list for batteries and similar: the "Compatibilité : ..." spec line.
function inferCompat(p) {
  const m = String(p.specs || "").match(/^\s*Compatibilit[ée]\s*:\s*(.+)$/im);
  return m ? m[1].trim() : "";
}

// Fill type / mount / sensor / compat (stored value first, otherwise worked out). Returns the same object.
export function enrich(p) {
  if (!p || p._e) return p;
  p.mount = MOUNTS[p.mount] ? p.mount : inferMount(p);
  p.type = TYPES[p.type] && TYPES[p.type].cat === p.category ? p.type : inferType(p);
  p.sensor = SENSORS[p.sensor] ? p.sensor : inferSensor(p);
  p.compat = p.compat || inferCompat(p);
  p._e = true;
  return p;
}

export const familyBySlug = (slug) => Object.entries(FAMILIES).find(([, f]) => f.slug === slug)?.[0] || null;
export const typeBySlug = (cat, slug) => Object.entries(TYPES).find(([, t]) => t.cat === cat && t.slug === slug)?.[0] || null;
export const familyUrl = (cat) => (FAMILIES[cat] ? `/${FAMILIES[cat].slug}` : "/");
export const typeUrl = (type) => (TYPES[type] ? `/${FAMILIES[TYPES[type].cat].slug}/${TYPES[type].slug}` : "/");
export const mountUrl = (mount, cat = "objectif") => (cat === "objectif" ? `/objectifs/${mount}` : `/systeme/${mount}`);
export const brandSlug = (b) => low(b).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Mount line shown under the product name: "Monture Sony E · APS-C".
export function mountLine(p) {
  enrich(p);
  if (!p.mount || !["objectif", "boitier"].includes(p.category)) return "";
  // Non-breaking hyphen so "APS-C" never splits over two lines on a small card.
  return [p.category === "objectif" ? `Monture ${MOUNTS[p.mount].label}` : MOUNTS[p.mount].label, p.sensor ? SENSORS[p.sensor].replace("-", "\u2011") : ""].filter(Boolean).join(", ");
}

// Display title: lenses get their mount ("Viltrox 33mm f/1.4 AF — Fujifilm X").
export function fullTitle(p) {
  enrich(p);
  const base = `${p.brand && !low(p.name).includes(low(p.brand)) ? p.brand + " " : ""}${p.name}`;
  return p.category === "objectif" && p.mount ? `${base} — ${MOUNTS[p.mount].label}` : base;
}

// A used item is a single unit: it is shown with photos of that unit, or not at all. Until the shop adds its own
// photos (uploaded, not credited, not a demo drawing), it has no photo on the site and cannot be ordered.
export const needsPhotos = (p) => !!p && p.condition === "occasion" && (!!p.demo || !(p.own_photos > 0));
// The photo the storefront may show for a product (null when it must not show one).
export const shownCover = (p) => (p && p.cover && !needsPhotos(p) ? p.cover : null);
