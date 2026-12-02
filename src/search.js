// Store search engine. The catalogue is small, so products are ranked in memory:
// accent-insensitive, every word must match, synonyms ("appareil photo" → camera bodies),
// prefix matching ("sony a7" → "A7 IV"), and typo tolerance ("canonn", "objectiff").
import { CATEGORIES, CONDITIONS } from "./db.js";

export const norm = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9.\/+-]+/g, " ")
    .trim();

const STOP = new Set(["de", "du", "des", "le", "la", "les", "un", "une", "pour", "et", "avec", "a", "en", "mm"]);

// Generic words → the category/condition they stand for. Specific words (drone, micro, batterie…)
// are NOT here: they must match the product itself, so "drone" only returns drones.
const SYNONYMS = {
  boitier: ["appareil", "appareils", "camera", "cameras", "boitier", "boitiers", "hybride", "hybrides", "reflex", "dslr", "mirrorless", "body", "photo"],
  objectif: ["objectif", "objectifs", "lens", "lense", "zoom", "focale", "optique", "grand-angle", "teleobjectif"],
  video: ["video", "videos", "vlog"],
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
function tokenScore(t, f) {
  let best = 0;
  const words = (field) => field.split(/[\s\/+-]+/);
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

export function rank(products, q) {
  const tokens = tokenize(q);
  if (!tokens.length) return { results: products, tokens, partial: false };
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
    return { p, per };
  });
  // If a word clearly matches some product names/brands, ignore weak description-only matches for that word.
  tokens.forEach((_, i) => {
    if (scored.some((s) => s.per[i] >= 7)) for (const s of scored) if (s.per[i] <= 2) s.per[i] = 0;
  });
  for (const s of scored) {
    s.matched = s.per.filter((x) => x > 0).length;
    s.score = s.per.reduce((a, b) => a + b, 0) + (s.p.stock > 0 ? 3 : 0);
  }
  let results = scored.filter((s) => s.matched === tokens.length);
  let partial = false;
  if (!results.length) {
    // Nothing matches every word: show the closest products instead, clearly labelled.
    results = scored.filter((s) => s.matched > 0 && s.score >= 5);
    partial = results.length > 0;
  }
  results.sort((a, b) => b.matched - a.matched || b.score - a.score);
  return { results: results.map((s) => s.p), tokens, partial };
}

export const POPULAR = ["Sony", "Canon", "Objectif", "Occasion", "Drone", "Micro"];
