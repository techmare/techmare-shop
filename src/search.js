// Store search engine. The catalogue is small, so products are ranked in memory:
// accent-insensitive, every word must match, synonyms ("appareil photo" → camera bodies),
// prefix matching ("sony a7" → "A7 IV"), and typo tolerance ("canonn", "objectiff").
import { CATEGORIES, CONDITIONS } from "./db.js";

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
  boitier: ["appareil", "appareils", "camera", "cameras", "boitier", "boitiers", "hybride", "hybrides", "reflex", "dslr", "mirrorless", "body", "photo"],
  objectif: ["objectif", "objectifs", "lens", "lense", "zoom", "focale", "optique", "grand-angle", "teleobjectif"],
  video: ["video", "videos", "vlog"],
  audio: ["audio", "son", "sons"],
  eclairage: ["eclairage", "eclairages", "lumiere", "lumieres", "lampe", "lampes", "lighting", "light"],
  accessoire: ["accessoire", "accessoires"],
  occasion: ["occasion", "occasions", "used", "seconde", "reconditionne"],
  neuf: ["neuf", "neufs", "neuve", "new"],
};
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

export function tokenize(q) {
  return norm(q).split(/\s+/).filter((t) => t && !STOP.has(t)).slice(0, 8);
}

// Score one product for one token. 0 = no match.
const ROMAN = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7" };
const short = (t) => t.length <= 2 && !/^[a-z]\d|\d[a-z]$/.test(t); // "a", "7", "4", "ii" — but not "r6", "a7"

function tokenScore(t, f) {
  let best = 0;
  const words = (field) => field.split(/[\s\/+-]+/).flatMap((w) => (ROMAN[w] ? [w, ROMAN[w]] : [w]));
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
    if (best < prefix && t.length >= 3 && field.replace(/[\s-]/g, "").includes(t)) best = Math.max(best, prefix - 1); // "a7iv", "2470"
  };
  check(f.name, 10, 7, 4);
  check(f.brand, 9, 7, 5);
  for (const target of SYN_INDEX[t] || []) if (f.category === target || f.condition === target) best = Math.max(best, 6);
  check(f.catLabel, 5, 4, 2);
  check(f.desc, 2, 1, 0);
  return best;
}

// Compact model code: "Sony α7 IV" → "a74", "Z6 II" → "z62", "X-T4" → "xt4", "a7 mark 4" → "a74", "24-70" → "2470".
export function compact(s, brands = []) {
  let x = norm(s).replace(/\balpha\b/g, "a").replace(/\b(mark|mk|m)\s*(?=(i{1,3}|iv|v|vi|\d)\b)/g, " ");
  for (const b of brands) if (b) x = x.replace(new RegExp(`\\b${b}\\b`, "g"), " ");
  x = x.replace(/\b(i{1,3}|iv|vi?|vii)\b/g, (r) => ROMAN[r] || r);
  return x.replace(/[^a-z0-9]/g, "");
}

export function rank(products, q) {
  const tokens = tokenize(q);
  if (!tokens.length) return { results: products, tokens, partial: false };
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
    };
    const per = tokens.map((t) => tokenScore(t, f));
    // Model code match: the query's code appears in the product's code ("a74" in "a74boitiernu").
    let code = 0;
    if (qCode.length >= 2 && /\d/.test(qCode)) {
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
    results = scored.filter((s) => s.matched > 0 && s.score >= 5);
    partial = results.length > 0;
  }
  results.sort((a, b) => b.code - a.code || b.matched - a.matched || b.score - a.score);
  // When there is a clear winner, drop the weak tail (e.g. other Sony items for "sony a7 iv").
  const top = results[0];
  if (top && (top.code >= 18 || top.score >= 20)) results = results.filter((s) => s.code > 0 || s.score >= top.score * 0.6);
  return { results: results.map((s) => s.p), tokens, partial };
}

export const POPULAR = ["Sony", "Canon", "Objectif", "Occasion", "Micro", "Trépied"];
