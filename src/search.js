// Store search engine. The catalogue is small, so products are ranked in memory:
// accent-insensitive, every word must match, synonyms ("appareil photo" → camera bodies),
// prefix matching ("sony a7" → "A7 IV"), and typo tolerance ("canonn", "objectiff").
import { CATEGORIES, CONDITIONS } from "./db.js";
import { MOUNTS, SENSORS, enrich } from "./catalog.js";

export const norm = (s) =>
  String(s || "")
    .replace(/[αΑ]/g, "a")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9.\/+-]+/g, " ")
    .trim();

const STOP = new Set(["de", "du", "des", "le", "la", "les", "un", "une", "pour", "et", "avec", "a", "en", "mm"]);

// Generic words → the category/condition they stand for. Specific words (micro, batterie, trépied…)
// are NOT here: they must match the product itself, so "micro" only returns microphones.
const SYNONYMS = {
  boitier: ["appareil", "appareils", "camera", "cameras", "boitier", "boitiers", "body", "photo"],
  objectif: ["objectif", "objectifs", "lens", "lense", "lenses", "optique", "grand-angle", "teleobjectif"],
  audio: ["audio", "son", "sons"],
  support: ["support", "supports"],
  eclairage: ["eclairage", "eclairages", "lumiere", "lumieres", "lampe", "lampes", "lighting", "light"],
  accessoire: ["accessoire", "accessoires"],
  occasion: ["occasion", "occasions", "used", "seconde", "reconditionne"],
  neuf: ["neuf", "neufs", "neuve", "new"],
};
// Words that name a subcategory: matched against the product's type field only (never its description),
// so "reflex" doesn't return mirrorless cameras and "micro" only returns microphones.
const TYPE_WORDS = {
  hybride: ["hybride", "hybrides", "mirrorless"],
  reflex: ["reflex", "dslr"],
  action: ["gopro", "vlog"],
  zoom: ["zoom", "zooms"],
  fixe: ["fixe", "fixes", "prime"],
  micro: ["micro", "micros", "microphone", "microphones", "mic", "mics"],
  led: ["led", "leds"],
  flash: ["flash", "flashs", "speedlite"],
  trepied: ["trepied", "trepieds", "tripod", "tripode"],
  stabilisateur: ["stabilisateur", "stabilisateurs", "gimbal", "gimbals", "stabilizer"],
  batterie: ["batterie", "batteries", "battery"],
  carte: ["carte", "cartes", "card", "sd"],
  sac: ["sac", "sacs", "bag", "backpack"],
  filtre: ["filtre", "filtres", "filter"],
};
const TYPE_INDEX = {};
for (const [type, words] of Object.entries(TYPE_WORDS)) for (const w of words) (TYPE_INDEX[w] ||= []).push(type);
// English words people type → the French ones used in the catalogue.
const EN = [[/\bwireless\b/g, "sans fil"], [/\blights?\b/g, "eclairage"], [/\bused\b/g, "occasion"]];
const LENS_WORDS = new Set(["objectif", "objectifs", "lens", "lenses", "optique", "zoom", "zooms", "fixe"]);

const SYN_INDEX = {};
for (const [target, words] of Object.entries(SYNONYMS)) for (const w of words) (SYN_INDEX[w] ||= []).push(target);

function editDistanceAtMost1(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

// Arabic and Darija (Arabic script or Latin letters) → the French words the catalogue uses.
// Without this, norm() drops Arabic letters and an Arabic search finds nothing.
const ar = (w) => w.replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
const AR_PHRASES = [["الة تصوير", "appareil photo"], ["اله تصوير", "appareil photo"], ["بطاقه ذاكره", "carte memoire"], ["كارت ميموري", "carte memoire"], ["كاميرا رياضيه", "gopro"]];
const AR_WORDS = {
  كاميرا: "appareil", كاميره: "appareil", كامرا: "appareil", كامره: "appareil", كاميرات: "appareil", تصوير: "photo",
  عدسه: "objectif", عدسات: "objectif", لونتي: "objectif",
  ميكرو: "micro", ميكروفون: "micro", مايك: "micro", ميك: "micro",
  اضاءه: "eclairage", ضوء: "eclairage", لمبه: "eclairage", بروجكتور: "eclairage", فلاش: "flash",
  ترايبود: "trepied", تريبود: "trepied", حامل: "trepied", جيمبال: "stabilisateur", مثبت: "stabilisateur", ستابلايزر: "stabilisateur",
  بطاريه: "batterie", بطاريات: "batterie", باتري: "batterie", بطري: "batterie",
  ميموري: "carte", كارت: "carte",
  حقيبه: "sac", شنطه: "sac", صاك: "sac", فلتر: "filtre",
  مستعمل: "occasion", مستعمله: "occasion", اوكازيون: "occasion", اوكازيو: "occasion", جديد: "neuf", جديده: "neuf",
  سوني: "sony", كانون: "canon", نيكون: "nikon", غوبرو: "gopro", جوبرو: "gopro", قوبرو: "gopro", رود: "rode", غودوكس: "godox", مانفروتو: "manfrotto", سانديسك: "sandisk",
};
const DARIJA = { camira: "appareil", kamira: "appareil", kamera: "appareil", camera: "appareil", mosta3mal: "occasion", msta3mal: "occasion", mosta3mel: "occasion", mosta3mla: "occasion", jdid: "neuf", jdida: "neuf", batri: "batterie", batteri: "batterie", tripod: "trepied", lumiere: "eclairage" };
export function fromArabic(q) {
  let x = ar(String(q || ""));
  for (const [a, b] of AR_PHRASES) x = x.split(a).join(` ${b} `);
  return x.split(/\s+/).map((w) => {
    if (/[\u0600-\u06FF]/.test(w)) { const bare = w.replace(/^(وال|بال|لل|ال|و)/, ""); return AR_WORDS[w] || AR_WORDS[bare] || w; }
    return DARIJA[w.toLowerCase()] || w;
  }).join(" ").trim();
}

export function tokenize(q) {
  let x = norm(fromArabic(q));
  for (const [re, to] of EN) x = x.replace(re, to);
  return x.split(/\s+/).filter((t) => t && !STOP.has(t)).slice(0, 8);
}

// Score one product for one token. 0 = no match.
const ROMAN = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7" };
const short = (t) => t.length <= 2 && !/^[a-z]\d|\d[a-z]$/.test(t); // "a", "7", "4", "ii" — but not "r6", "a7"

function tokenScore(t, f) {
  let best = 0;
  const words = (field) => field.split(/[\s\/+-]+/).flatMap((w) => (ROMAN[w] ? [w, ROMAN[w]] : [w]));
  // Type words: the product's subcategory decides.
  if (TYPE_INDEX[t]) {
    if (TYPE_INDEX[t].includes(f.type)) return 9;
    return words(f.name).includes(t) ? 7 : 0;
  }
  // Focal lengths match whole values: "50mm" is a 50 mm, not a 16-50mm zoom.
  if (/^\d+mm$/.test(t) || (/^\d{2,3}$/.test(t) && t.length >= 2)) {
    const n = t.replace(/mm$/, "");
    return f.name.split(/[\s\/+]+/).some((w) => w === n || w === n + "mm") ? 9 : 0;
  }
  if (short(t) || /^\d+$/.test(t)) {
    // Short words and plain numbers only count as whole words ("4" must not match "24-70").
    const t2 = ROMAN[t] || t;
    if (words(f.name).some((w) => w === t || w === t2)) best = 8;
    else if (words(f.brand).some((w) => w === t)) best = 8;
    else if (words(f.desc).some((w) => w === t || w === t2)) best = 1;
    return best;
  }
  const check = (field, exact, prefix, fuzzy) => {
    if (!field) return;
    for (const w of words(field)) {
      if (w === t) best = Math.max(best, exact);
      else if (t.length >= 2 && w.startsWith(t)) best = Math.max(best, prefix);
      else if (t.length >= 4 && editDistanceAtMost1(t, w)) best = Math.max(best, fuzzy);
    }
    if (best < prefix && t.length >= 3 && /\d/.test(t) && field.replace(/[\s-]/g, "").includes(t)) best = Math.max(best, prefix - 1); // "a7iv", "2470"
  };
  check(f.name, 10, 7, 4);
  check(f.brand, 9, 7, 5);
  check(f.sys, 8, 6, 0); // "sony" finds a Sigma lens for Sony E
  for (const target of SYN_INDEX[t] || []) if (f.category === target || f.condition === target) best = Math.max(best, 6);
  check(f.catLabel, 5, 4, 2);
  if (!SYN_INDEX[t]) check(f.desc, 2, t.length >= 4 ? 1 : 0, 0); // category words never match from descriptions ("basse lumière")
  return best;
}

// Compact model code: "Sony α7 IV" → "a74", "Z6 II" → "z62", "X-T4" → "xt4", "a7 mark 4" → "a74", "24-70" → "2470".
export function compact(s, brands = []) {
  let x = norm(s).replace(/\balpha\b/g, "a").replace(/\b(mark|mk|m)\s*(?=(i{1,3}|iv|v|vi|\d)\b)/g, " ");
  for (const b of brands) if (b) x = x.replace(new RegExp(`\\b${b}\\b`, "g"), " ");
  x = x.replace(/\b(i{1,3}|iv|vi?|vii)\b/g, (r) => ROMAN[r] || r);
  return x.replace(/[^a-z0-9]/g, "");
}

// Mount and sensor words, matched against the product's structured fields (mount, sensor), not its text:
// "monture RF", "Canon RF", "RF mount", "Sony E", "FE" → every body and lens on that mount;
// "plein format", "full-frame", "APS-C" → every body and lens of that format.
const MOUNT_RE = {
  "sony-e": /\b(?:sony\s?f?e(?:[\s-]?mount)?|f?e[\s-]?mount|monture\s(?:sony\s)?f?e|fe)\b/,
  "canon-rf": /\b(?:canon\s?rf|rf[\s-]?mount|monture\s(?:canon\s)?rf|rf)\b/,
  "canon-ef": /\b(?:canon\s?ef(?:-s)?|ef(?:-s)?[\s-]?mount|monture\s(?:canon\s)?ef(?:-s)?|ef-s|ef)\b/,
  "nikon-z": /\b(?:nikon\sz|z[\s-]?mount|monture\s(?:nikon\s)?z)\b/,
  "nikon-f": /\b(?:nikon\sf|f[\s-]?mount|monture\s(?:nikon\s)?f)\b/,
  "fujifilm-x": /\b(?:fuji(?:film)?\sx|x[\s-]?mount|monture\s(?:fuji(?:film)?\s)?x)\b/,
};
const SENSOR_RE = { ff: /\b(?:plein[\s-]?format|full[\s-]?frame|fullframe|24x36|ff)\b/, apsc: /\b(?:aps[\s-]?c|apsc|dx)\b/ };
export function facets(q) {
  let x = ` ${norm(q)} `;
  const out = {};
  for (const [k, re] of Object.entries(MOUNT_RE)) if (re.test(x)) { out.mount = k; x = x.replace(re, " "); break; }
  for (const [k, re] of Object.entries(SENSOR_RE)) if (re.test(x)) { out.sensor = k; x = x.replace(re, " "); break; }
  if (out.mount || out.sensor) x = x.replace(/\b(?:monture|mount|format|capteur|sensor|compatible|compatibles)\b/g, " ");
  return { ...out, rest: x.replace(/\s+/g, " ").trim() };
}

// "objectif pour r6", "batterie a7 iv", "objectif ef pour r6": a camera model plus a lens or battery word.
// Answers come only from structured fields: the body's `mount` for lenses, the battery's `compat` list for
// batteries. A lens on another mount is never offered as compatible, and nothing is said about adapters.
const FIT_WORDS = ["objectif", "objectifs", "lens", "pour", "for", "batterie", "batteries", "compatible", "compatibles", "avec", "monture", "mount"];
const looksLikeModel = (c) => c.length >= 2 && /[a-z]/.test(c) && /\d/.test(c) && !/^\d+mm$|^f\d/.test(c) && (/^[a-z]/.test(c) || c.length >= 3);
function fitFor(products, q, fq) {
  const tokens = tokenize(fromArabic(q));
  const wantsLens = tokens.some((t) => LENS_WORDS.has(t)), wantsBattery = tokens.some((t) => TYPE_INDEX[t]?.includes("batterie"));
  if (!wantsLens && !wantsBattery) return null;
  products.forEach(enrich);
  const brands = [...new Set(products.map((p) => norm(p.brand)).filter(Boolean))];
  const qc = compact(fq.mount || fq.sensor ? fq.rest : fromArabic(q), [...brands, ...STOP, ...FIT_WORDS]);
  if (!looksLikeModel(qc)) return null;
  const asked = norm(fromArabic(q)).split(/\s+/).some((t) => ["pour", "for", "compatible", "compatibles", "avec"].includes(t)); // tokenize() drops "pour"
  const codeOf = (p) => compact(p.name.replace(/\(.*?\)|\+.*$/g, ""), brands);
  const bodies = products.filter((p) => p.category === "boitier" && p.mount);
  // The model: its exact code ("a74"), or its code without a range prefix ("r6" is the EOS R6, "2000d" the EOS 2000D).
  const sameModel = (c, code) => c === code || (c.endsWith(code) && /^[a-z]+$/.test(c.slice(0, -code.length)));
  const body = bodies.find((p) => codeOf(p) === qc) || bodies.find((p) => sameModel(codeOf(p), qc));
  const modelName = (p) => `${p.brand} ${p.name.replace(/\s*\(.*?\)|\s*\+.*$/g, "")}`;
  const lensesOn = (mount) => products.filter((p) => p.category === "objectif" && p.mount === mount).sort((a, b) => (b.stock > 0) - (a.stock > 0));
  const unknown = (what) => {
    if (!asked) return null; // "objectif canon 2000" without "pour": an ordinary search
    const r = rankText(products, q);
    return { ...r, note: `Nous ne trouvons pas ce boîtier (« ${qc.toUpperCase()} ») dans notre catalogue : ${what}.` }; // escaped by the page
  };
  if (wantsLens) {
    let mount = body?.mount, who = body ? `le ${modelName(body)}` : "";
    if (!body) {
      // A range typed without its version ("a7"): fine when every body of that range shares one mount.
      const family = bodies.filter((p) => { const c = codeOf(p); const i = c.indexOf(qc); return i >= 0 && /^[a-z]*$/.test(c.slice(0, i)) && c.length > qc.length; });
      const mounts = [...new Set(family.map((p) => p.mount))];
      if (mounts.length !== 1) return unknown("vérifiez la monture de votre appareil avant de commander un objectif");
      mount = mounts[0];
      who = `les boîtiers ${family.map(modelName).join(", ")}`;
    }
    if (fq.mount && fq.mount !== mount)
      return { results: lensesOn(fq.mount), tokens, partial: false, note: `Objectifs en monture ${MOUNTS[fq.mount].label}. Attention : ${who} ${body ? "est" : "sont"} en monture ${MOUNTS[mount].label}, pas ${MOUNTS[fq.mount].label} : ces objectifs ne s'y montent pas directement.` };
    const results = lensesOn(mount);
    const crop = body?.sensor === "ff" && results.some((p) => p.sensor === "apsc") ? " Les objectifs APS-C fonctionnent dessus, mais recadrent l'image." : "";
    return { results, tokens, partial: false, note: `Objectifs compatibles avec ${who} (monture ${MOUNTS[mount].label}).${crop}${results.length ? "" : " Aucun en stock pour le moment."}` };
  }
  // Batteries: the battery's own compatibility list, whether or not we sell that camera.
  const code = body ? codeOf(body) : qc;
  const results = products.filter((p) => p.type === "batterie" && p.compat && p.compat.split(",").some((m) => sameModel(compact(m, brands), code)));
  const label = body ? modelName(body) : qc.toUpperCase();
  if (results.length) return { results, tokens, partial: false, note: `Batteries compatibles avec le ${label}.` };
  if (body) return { results: [], tokens, partial: false, note: `Aucune batterie compatible avec le ${label} en stock pour le moment.` };
  return unknown("vérifiez la référence de batterie de votre appareil avant de commander");
}

export function rank(products, q) {
  // Mount or sensor in the query: keep the products with that mount / format, rank the rest of the words among them.
  const fq = facets(q);
  if (!/^(?:tm[\s-]?)?u[\s-]?\d/i.test(String(q).trim())) {
    const fit = fitFor(products, q, fq);
    if (fit) return fit;
  }
  if ((fq.mount || fq.sensor) && !/^(?:tm[\s-]?)?u[\s-]?\d/i.test(String(q).trim())) {
    products.forEach(enrich);
    const pool = products.filter((p) => (!fq.mount || p.mount === fq.mount) && (!fq.sensor || p.sensor === fq.sensor));
    if (pool.length) {
      const label = [fq.mount ? `monture ${MOUNTS[fq.mount].label}` : "", fq.sensor ? (/^[A-Z0-9-]+$/.test(SENSORS[fq.sensor]) ? SENSORS[fq.sensor] : SENSORS[fq.sensor].toLowerCase()) : ""].filter(Boolean).join(", ");
      if (!fq.rest) {
        const order = { boitier: 0, objectif: 1 };
        const results = pool.sort((a, b) => (b.stock > 0) - (a.stock > 0) || (order[a.category] ?? 2) - (order[b.category] ?? 2));
        return { results, tokens: tokenize(q), partial: false, note: `Boîtiers et objectifs : ${label}.` };
      }
      const inner = rankText(pool, fq.rest);
      if (inner.results.length && !inner.partial) return { ...inner, note: `Parmi le matériel ${label}.` };
    }
  }
  return rankText(products, q);
}

function rankText(products, q) {
  // A used unit's reference (TM-U0003, tmu3, "u0003") goes straight to that unit.
  const ref = String(q || "").trim().match(/^(?:tm[\s-]?)?u[\s-]?0*(\d{1,6})$/i);
  if (ref) {
    const hit = products.filter((p) => p.condition === "occasion" && p.id === +ref[1]);
    if (hit.length) return { results: hit, tokens: [], partial: false };
  }
  q = fromArabic(q);
  const tokens = tokenize(q);
  if (!tokens.length) return { results: products, tokens, partial: false };
  products.forEach(enrich);
  const brands = [...new Set(products.map((p) => norm(p.brand)).filter(Boolean))];
  const qBrands = brands.filter((b) => tokens.includes(b) || norm(q).includes(b));
  const qCode = compact(q, [...brands, ...[...STOP]]); // model part of the query, brand removed
  const scored = products.map((p) => {
    const f = {
      name: norm(p.name),
      brand: norm(p.brand),
      category: p.category,
      condition: p.condition,
      catLabel: norm(`${CATEGORIES[p.category] || ""} ${CONDITIONS[p.condition] || ""}`),
      desc: norm(p.description),
      type: p.type,
      sys: p.mount ? norm(MOUNTS[p.mount].label) : "",
    };
    const per = tokens.map((t) => tokenScore(t, f));
    // Model code match: the query's code appears in the product's code ("a74" in "a74boitiernu").
    let code = 0;
    if (qCode.length >= 2 && /\d/.test(qCode) && !/^\d+mm$|^\d{2,3}$/.test(qCode)) {
      const nameCode = compact(p.name, brands);
      const words = norm(p.name).split(/\s+/).map((w) => compact(w));
      if (words.some((w) => w === qCode) || nameCode.startsWith(qCode)) code = 30;
      else if (nameCode.includes(qCode)) code = 18;
    }
    const brandOk = !qBrands.length || qBrands.includes(f.brand);
    return { p, per, code: brandOk ? code : 0 };
  });
  // If a word clearly matches some product names/brands, ignore weak description-only matches for that word.
  tokens.forEach((_, i) => {
    if (scored.some((s) => s.per[i] >= 7)) for (const s of scored) if (s.per[i] <= 2) s.per[i] = 0;
  });
  for (const s of scored) {
    s.matched = s.per.filter((x) => x > 0).length;
    s.score = s.per.reduce((a, b) => a + b, 0) + s.code + (s.p.stock > 0 ? 3 : 0);
  }
  // A product qualifies if it matches every word, or if its model code matches (typed in pieces: "a 7 4").
  let results = scored.filter((s) => s.matched === tokens.length || s.code > 0);
  let partial = false;
  if (!results.length) {
    // Nothing matches every word: show the closest products instead, clearly labelled.
    // Only real matches count (not a word found in a description), and the most telling word wins:
    // a type word ("micro sans fil" → microphones), a focal length ("sony 50mm" → lenses).
    results = scored.filter((s) => s.per.some((x) => x >= 4));
    const ti = tokens.findIndex((t) => TYPE_INDEX[t]);
    if (ti >= 0 && results.some((s) => s.per[ti] > 0)) results = results.filter((s) => s.per[ti] > 0);
    else if (tokens.some((t) => /^\d+mm$/.test(t)) && results.some((s) => s.p.category === "objectif")) results = results.filter((s) => s.p.category === "objectif");
    partial = results.length > 0;
  }
  results.sort((a, b) => b.code - a.code || b.matched - a.matched || b.score - a.score);
  // When there is a clear winner, drop the weak tail (e.g. other Sony items for "sony a7 iv").
  const top = results[0];
  if (top && (top.code >= 18 || top.score >= 20)) results = results.filter((s) => s.code > 0 || s.score >= top.score * 0.6);
  return { results: results.map((s) => s.p), tokens, partial };
}

export const POPULAR = ["Sony", "Canon", "Objectif", "Occasion", "Micro", "Trépied"];
