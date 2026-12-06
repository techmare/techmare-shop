// Finds CSS declarations that can never apply: a later rule with the exact same selector, in the same or a wider
// @media/@supports context, sets the same property (as Chrome expands it, so `margin` covers `margin-top`) with at
// least the same !important. Such a declaration always loses the cascade, whatever the page.
//   node tests/visual/css-overrides.mjs public/style.css            → report
//   node tests/visual/css-overrides.mjs public/style.css --write    → remove them (and rules left empty)
// Left alone on purpose: vendor-prefixed properties or values (Safari fallbacks), @keyframes, @font-face,
// and a property repeated inside one rule (a deliberate fallback like `height: 100vh; height: 100dvh`).
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const file = process.argv[2];
const write = process.argv.includes("--write");
const src = readFileSync(file, "utf8");

// ---- a small parser that keeps character offsets ----
const rules = []; // { sel: [..], ctx: [..], start, end, decls: [{prop, value, important, start, end}] }
let i = 0;
function skipWs() {
  for (;;) {
    while (i < src.length && /\s/.test(src[i])) i++;
    if (src.startsWith("/*", i)) { i = src.indexOf("*/", i + 2) + 2; continue; }
    return;
  }
}
function readUntil(chars) {
  let s = i, depth = 0, q = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (src.startsWith("/*", i)) { i = src.indexOf("*/", i + 2) + 1; continue; }
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (!depth && chars.includes(c)) break;
  }
  return src.slice(s, i);
}
const norm = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*([>+~,])\s*/g, "$1").trim();
function parseBlock(ctx, raw) {
  for (;;) {
    skipWs();
    if (i >= src.length || src[i] === "}") { i++; return; }
    const start = i;
    const prelude = readUntil("{;");
    if (src[i] === ";") { i++; continue; } // @import / @charset
    i++; // {
    const p = norm(prelude);
    if (p.startsWith("@media") || p.startsWith("@supports") || p.startsWith("@layer") || p.startsWith("@container")) {
      parseBlock([...ctx, p], raw);
    } else if (p.startsWith("@")) {
      readBody(); // @keyframes, @font-face: skipped
    } else {
      const decls = [];
      const bodyStart = i;
      readBodyDecls(decls);
      rules.push({ sel: splitSel(p), ctx, start, end: i, bodyStart, decls });
    }
  }
}
function readBody() { let d = 1; for (; i < src.length && d; i++) { if (src.startsWith("/*", i)) { i = src.indexOf("*/", i + 2) + 1; continue; } if (src[i] === "{") d++; else if (src[i] === "}") d--; } }
function readBodyDecls(decls) {
  for (;;) {
    skipWs();
    if (src[i] === "}") { i++; return; }
    const start = i;
    const text = readUntil(";}");
    const end = src[i] === ";" ? i + 1 : i;
    if (src[i] === ";") i++;
    const m = text.match(/^\s*([-\w]+)\s*:\s*([\s\S]*?)\s*$/);
    if (!m) continue;
    let value = m[2], important = false;
    if (/!\s*important\s*$/i.test(value)) { important = true; value = value.replace(/!\s*important\s*$/i, "").trim(); }
    decls.push({ prop: m[1].toLowerCase(), value, important, start, end });
  }
}
function splitSel(p) { let out = [], d = 0, s = 0; for (let k = 0; k < p.length; k++) { if ("([".includes(p[k])) d++; else if (")]".includes(p[k])) d--; else if (p[k] === "," && !d) { out.push(p.slice(s, k).trim()); s = k + 1; } } out.push(p.slice(s).trim()); return out; }
parseBlock([], src);

// ---- longhands, as Chrome sees them ----
const browser = await chromium.launch();
const page = await browser.newPage();
const all = [...new Set(rules.flatMap((r) => r.decls.map((d) => `${d.prop}:${d.value}`)))];
const expanded = await page.evaluate((list) => {
  const el = document.createElement("div");
  return Object.fromEntries(list.map((d) => {
    el.removeAttribute("style");
    const [prop, ...v] = d.split(":");
    if (prop.startsWith("--")) return [d, [prop]];
    el.style.setProperty(prop, v.join(":"));
    return [d, [...el.style]];
  }));
}, all);
await browser.close();

const prefixed = (d) => /^-(webkit|moz|ms|o)-/.test(d.prop) || /-(webkit|moz|ms|o)-/.test(d.value);
const covers = (outer, inner) => outer.length <= inner.length && outer.every((c, k) => c === inner[k]);

const dead = [];
rules.forEach((r, ri) => {
  for (const d of r.decls) {
    if (prefixed(d)) continue;
    const longs = expanded[`${d.prop}:${d.value}`];
    if (!longs || !longs.length) continue; // invalid in Chrome: leave it, not ours to judge
    const ok = r.sel.every((s) => longs.every((l) => rules.some((r2, rj) => rj > ri && covers(r2.ctx, r.ctx) && r2.sel.includes(s)
      && r2.decls.some((d2) => !prefixed(d2) && (d2.important || !d.important) && (expanded[`${d2.prop}:${d2.value}`] || []).includes(l)))));
    if (ok) dead.push({ d, r });
  }
});

const lineOf = (o) => src.slice(0, o).split("\n").length;

// --drop-classes=a,b,c : remove every selector that needs one of these classes (markup that no longer exists).
const dropArg = process.argv.find((a) => a.startsWith("--drop-classes="));
if (dropArg) {
  const gone = dropArg.split("=")[1].split(",").filter(Boolean);
  const needs = (sel) => gone.some((c) => new RegExp(`\\.${c}(?![\\w-])`).test(sel));
  const edits = [];
  for (const r of rules) {
    const keep = r.sel.filter((s) => !needs(s));
    if (keep.length === r.sel.length) continue;
    edits.push(keep.length ? [r.start, r.bodyStart - 1, keep.join(", ") + " "] : [r.start, r.end, ""]);
  }
  edits.sort((a, b) => b[0] - a[0]);
  let out = src;
  for (const [s, e, t] of edits) out = out.slice(0, s) + t + out.slice(e);
  out = out.replace(/@media[^{]*\{\s*\}/g, "").replace(/\n{3,}/g, "\n\n");
  writeFileSync(file, out);
  console.log(`${edits.length} rules changed; ${src.length} → ${out.length} bytes`);
  process.exit(0);
}
if (process.argv.includes("--merge") || process.argv.includes("--dupes")) { /* handled below */ } else if (!write) {
  for (const { d, r } of dead) console.log(`${lineOf(d.start)}\t${r.sel.join(", ").slice(0, 60)}\t${d.prop}: ${d.value.slice(0, 50)}${d.important ? " !important" : ""}`);
  console.log(`\n${dead.length} dead declarations in ${rules.length} rules`);
} else {
  // Remove from the end so offsets stay valid; then drop rules left with no declarations and no comments.
  const emptied = rules.filter((r) => r.decls.length && r.decls.every((d) => dead.some((x) => x.d === d)));
  const cuts = [
    ...emptied.map((r) => [r.start, r.end]),
    ...dead.filter(({ r }) => !emptied.includes(r)).map(({ d }) => [d.start, d.end]),
  ];
  cuts.sort((a, b) => b[0] - a[0]);
  let out = src, last = Infinity;
  for (const [s, e] of cuts) { if (e > last) continue; out = out.slice(0, s) + out.slice(e); last = s; }
  out = out.replace(/[ \t]+\n/g, "\n").replace(/\{\s*\}/g, "{}").replace(/\n{3,}/g, "\n\n");
  writeFileSync(file, out);
  console.log(`removed ${dead.length} declarations, ${emptied.length} rules emptied; ${src.length} → ${out.length} bytes`);
}

// --merge : fold a later rule into an earlier rule with the same selector list and context, when no rule in
// between (any selector, any context) sets any of the same properties. Then the move changes no cascade outcome.
if (process.argv.includes("--merge")) {
  const longsOf = (r) => { const out = []; for (const d of r.decls) { const l = expanded[`${d.prop}:${d.value}`]; if (!l || !l.length) return null; out.push(...l); } return out; };
  const seen = new Map(), edits = [], touched = new Set();
  rules.forEach((r, j) => {
    const k = r.ctx.join("|") + "§" + r.sel.join(",");
    const i = seen.get(k);
    seen.set(k, j);
    if (i === undefined || touched.has(i) || touched.has(j)) return;
    const L = longsOf(r);
    if (!L || !rules[i].decls.length) return;
    for (let m = i + 1; m < j; m++) if (rules[m].decls.some((d) => (expanded[`${d.prop}:${d.value}`] || [d.prop]).some((x) => L.includes(x)))) return;
    const body = r.decls.map((d) => src.slice(d.start, d.end).trim().replace(/;?$/, ";")).join(" ");
    const close = rules[i].end - 1; // position of "}"
    edits.push([close, close, (/;\s*$/.test(src.slice(rules[i].bodyStart, close).trim() + ";") ? " " : "; ") + body + " "]);
    edits.push([r.start, r.end, ""]);
    touched.add(i); touched.add(j);
  });
  edits.sort((a, b) => b[0] - a[0]);
  let out = src;
  for (const [s, e, t] of edits) out = out.slice(0, s) + t + out.slice(e);
  out = out.replace(/;\s*;/g, ";").replace(/[ \t]+\n/g, "\n").replace(/@media[^{]*\{\s*\}/g, "").replace(/\n{3,}/g, "\n\n");
  writeFileSync(file, out);
  console.log(`merged ${edits.length / 2} rules; ${src.length} → ${out.length} bytes`);
  process.exit(0);
}

// --dupes : how many rules repeat a selector list already used earlier in the same context.
if (process.argv.includes("--dupes")) {
  const seen = new Map(); let n = 0;
  for (const r of rules) { const k = r.ctx.join("|") + "§" + r.sel.join(","); if (seen.has(k)) n++; else seen.set(k, r); }
  console.log(`${n} rules repeat an earlier selector (same context), out of ${rules.length}`);
}
