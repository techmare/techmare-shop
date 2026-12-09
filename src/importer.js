// Product CSV import with a dry run.
//
// The file uses the same columns as Products → Export (an exported file can be edited and imported
// back). A row with an existing ID updates that product; a row without ID creates a new product.
// The dry run returns every row with what would change and any error; nothing is written until the
// file has no errors and someone presses Import. An import can be undone for 7 days like a bulk change
// (updated products go back, created ones are archived), except stock: stock changes are written to
// the stock ledger as « Correction · CSV import » and stay there.
//
// Used units are not created from a file (they need an intake, a serial and an inspection), and the
// publish gate still applies: a used unit is only put online if it is ready.

import { bump, adjustStock } from "./db.js";
import { publishProblems } from "./inspection.js";

const CATS = { boitier: "Cameras (incl. action cams)", objectif: "Lenses", audio: "Audio", eclairage: "Lighting", support: "Tripods & gimbals", accessoire: "Accessories" };
const COND = { neuf: "neuf", new: "neuf", occasion: "occasion", used: "occasion" };

// Header (export label or plain key) → field.
const HEAD = {
  id: "id", "unit ref": "_ref", brand: "brand", name: "name", category: "category", subcategory: "_skip", condition: "condition", grade: "_skip",
  "price (dh)": "price", price: "price", "struck-out price (dh)": "old_price", old_price: "old_price", "new price (dh)": "new_price", new_price: "new_price",
  stock: "stock", "on the store": "active", active: "active", demo: "_skip", page: "_skip", "last change (utc)": "_skip",
  "cost (dh)": "_skip", serial: "_skip", source: "_skip", "received on": "_skip", description: "description",
};

// RFC 4180 with a BOM, CRLF or LF, and "," or ";" (French Excel saves with ;).
export function parseCsv(text) {
  text = String(text || "").replace(/^﻿/, "");
  const first = text.split(/\r?\n/, 1)[0] || "";
  const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ";" : ",";
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"' && cell === "") q = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

const unq = (s) => String(s ?? "").trim().replace(/^'(?=[=+\-@])/, ""); // the export's formula guard
const num = (s) => { const t = unq(s).replace(/\s|dh/gi, "").replace(",", "."); return t === "" ? null : /^\d+(\.\d+)?$/.test(t) ? Math.round(+t) : NaN; };
const yes = (s) => { const t = unq(s).toLowerCase(); return t === "" ? null : ["yes", "oui", "1", "true", "y"].includes(t) ? 1 : ["no", "non", "0", "false", "n"].includes(t) ? 0 : NaN; };
const catOf = (s) => { const t = unq(s).toLowerCase(); if (!t) return null; if (CATS[t]) return t; const e = Object.entries(CATS).find(([, l]) => l.toLowerCase() === t || l.toLowerCase().startsWith(t)); return e ? e[0] : undefined; };

export async function importPlan(db, csv) {
  if (String(csv || "").length > 1_000_000) throw Object.assign(new Error("File too big (1 MB maximum)"), { status: 400 });
  const rows = parseCsv(csv);
  if (rows.length < 2) throw Object.assign(new Error("The file has no rows under the header"), { status: 400 });
  if (rows.length > 1001) throw Object.assign(new Error("1,000 rows maximum per file"), { status: 400 });
  const head = rows[0].map((h) => HEAD[unq(h).toLowerCase()] ?? null);
  const unknown = rows[0].filter((h, i) => head[i] === null && unq(h)).map(unq);
  if (!head.includes("name") && !head.includes("id")) throw Object.assign(new Error("Columns not recognised. Start from Products → Export: the file needs at least « ID » or « Name »."), { status: 400 });
  const ids = rows.slice(1).map((r) => num(r[head.indexOf("id")])).filter((x) => x > 0);
  const known = new Map();
  if (ids.length) {
    const { results } = await db.prepare(`SELECT p.*, (SELECT COUNT(*) FROM images i WHERE i.product_id = p.id AND (i.credit IS NULL OR i.credit = '')) AS own_photos FROM products p WHERE p.id IN (${[...new Set(ids)].map(() => "?").join(",")})`).bind(...new Set(ids)).all();
    for (const p of results) known.set(p.id, p);
  }
  const seen = new Set();
  const out = rows.slice(1).map((r, n) => {
    const line = n + 2, get = (f) => { const i = head.indexOf(f); return i < 0 ? undefined : r[i]; };
    const errors = [];
    const v = {};
    const id = get("id") === undefined ? null : num(get("id"));
    if (Number.isNaN(id)) errors.push("ID is not a number");
    if (id && seen.has(id)) errors.push(`ID ${id} appears twice in the file`);
    if (id) seen.add(id);
    for (const f of ["price", "old_price", "new_price", "stock"]) {
      const raw = get(f);
      if (raw === undefined) continue;
      const x = num(raw);
      if (Number.isNaN(x)) errors.push(`${f.replace("_", " ")}: « ${unq(raw)} » is not a number`);
      else v[f] = x;
    }
    if (get("active") !== undefined) { const a = yes(get("active")); if (Number.isNaN(a)) errors.push("On the store: use yes or no"); else if (a !== null) v.active = a; }
    if (get("category") !== undefined) { const c = catOf(get("category")); if (c === undefined) errors.push(`Unknown category « ${unq(get("category"))} »`); else if (c) v.category = c; }
    for (const f of ["name", "brand", "description"]) if (get(f) !== undefined && unq(get(f)) !== "") v[f] = unq(get(f)).slice(0, f === "description" ? 4000 : f === "name" ? 120 : 40);
    const condRaw = get("condition") === undefined ? "" : unq(get("condition")).toLowerCase();
    if (condRaw && !COND[condRaw]) errors.push(`Unknown condition « ${condRaw} » (new or used)`);

    const p = id ? known.get(id) : null;
    if (id && !p) errors.push(`No product with ID ${id}`);
    if (p && p.archived_at) errors.push("This product is archived: restore it first");
    if (v.price != null && v.price <= 0) errors.push("Price must be above 0");
    if (v.stock != null && v.stock < 0) errors.push("Stock can't be negative");

    if (!id) {
      // New product.
      if (COND[condRaw] === "occasion") errors.push("Used units are taken in through Used units (serial, inspection), not from a file");
      if (!v.name) errors.push("Name is required for a new product");
      if (!v.price) errors.push("Price is required for a new product");
      const after = { name: v.name, brand: v.brand || "", category: v.category || "accessoire", price: v.price, old_price: v.old_price ?? null, new_price: v.new_price ?? null, stock: v.stock ?? 0, active: v.active ?? 0, description: v.description || "" };
      if (after.old_price && after.price && after.old_price <= after.price) errors.push("The struck-out price must be above the price");
      return { line, action: errors.length ? "error" : "create", name: `${after.brand ? after.brand + " " : ""}${after.name || "?"}`, changes: errors.length ? [] : [["new product", "", `${after.price} DH · stock ${after.stock} · ${after.active ? "on the store" : "hidden"}`]], errors, after };
    }
    if (!p) return { line, action: "error", name: `#${id}`, changes: [], errors };
    if (COND[condRaw] && COND[condRaw] !== p.condition) errors.push("Condition can't be changed from a file");
    const changes = [];
    const after = {};
    for (const f of ["name", "brand", "category", "price", "old_price", "new_price", "active", "description"]) {
      if (!(f in v) || v[f] === undefined) continue;
      const before = p[f] ?? null;
      if (String(before ?? "") !== String(v[f] ?? "")) { after[f] = v[f]; changes.push([f, before, v[f]]); }
    }
    if ("stock" in v && v.stock !== null && v.stock !== p.stock) {
      if (p.condition === "occasion") errors.push("A used unit's stock moves with orders only");
      else { after.stock = v.stock; changes.push(["stock", p.stock, v.stock]); }
    }
    const price = after.price ?? p.price, oldp = "old_price" in after ? after.old_price : p.old_price;
    if (oldp && oldp <= price) errors.push("The struck-out price must be above the price");
    if (after.active === 1 && !p.active && p.condition === "occasion") {
      const problems = publishProblems(p, p.own_photos);
      if (problems.length) errors.push(`Can't put this used unit online: ${problems.join(" · ")}`);
    }
    return { line, id, version: p.version || 0, action: errors.length ? "error" : changes.length ? "update" : "same", name: `${p.brand ? p.brand + " " : ""}${p.name}`, changes, errors, after, before: Object.fromEntries(Object.keys(after).map((f) => [f, p[f] ?? null])) };
  });
  return {
    rows: out, unknown,
    counts: { create: out.filter((r) => r.action === "create").length, update: out.filter((r) => r.action === "update").length, same: out.filter((r) => r.action === "same").length, error: out.filter((r) => r.action === "error").length },
  };
}

export async function importApply(db, csv, who) {
  const plan = await importPlan(db, csv);
  if (plan.counts.error) throw Object.assign(new Error(`Fix the ${plan.counts.error} row${plan.counts.error > 1 ? "s" : ""} with errors first (nothing was imported)`), { status: 400 });
  if (!plan.counts.create && !plan.counts.update) throw Object.assign(new Error("Nothing to import: every row matches the store"), { status: 400 });
  const slugBase = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "produit";
  const items = [], created = [], stockLater = [];
  const updates = plan.rows.filter((r) => r.action === "update");
  // Field updates in one batch, each guarded by the version seen in the dry run.
  const res = updates.length ? await db.batch(updates.map((r) => {
    const f = Object.keys(r.after).filter((k) => k !== "stock");
    return db.prepare(`UPDATE products SET ${f.map((k) => `${k} = ?`).join(", ")}${f.length ? ", " : ""}updated_at = datetime('now'), version = COALESCE(version, 0) + 1 WHERE id = ? AND COALESCE(version, 0) = ?`)
      .bind(...f.map((k) => r.after[k]), r.id, r.version);
  })) : [];
  const conflicts = [];
  updates.forEach((r, i) => {
    if (!res[i].meta.changes) { conflicts.push(r.name); return; }
    const fields = Object.fromEntries(Object.entries(r.before).filter(([k]) => k !== "stock"));
    // The stock correction below bumps the version once more.
    items.push({ id: r.id, name: r.name, before: fields, version: r.version + 1 + ("stock" in r.after ? 1 : 0) });
    if ("stock" in r.after) stockLater.push(r);
  });
  for (const r of stockLater) await adjustStock(db, r.id, r.after.stock - r.before.stock, "correction", "CSV import", who);
  for (const r of plan.rows.filter((x) => x.action === "create")) {
    let slug = slugBase(`${r.after.brand} ${r.after.name}`);
    for (let n = 2; await db.prepare(`SELECT 1 FROM products WHERE slug = ?`).bind(slug).first(); n++) slug = `${slugBase(`${r.after.brand} ${r.after.name}`)}-${n}`;
    const row = await db.prepare(`INSERT INTO products (slug, name, brand, category, condition, price, old_price, new_price, stock, active, description, updated_at, version)
      VALUES (?, ?, ?, ?, 'neuf', ?, ?, ?, ?, ?, ?, datetime('now'), 1) RETURNING id`)
      .bind(slug, r.after.name, r.after.brand, r.after.category, r.after.price, r.after.old_price, r.after.new_price, r.after.stock, r.after.active, r.after.description).first();
    if (r.after.stock) await db.prepare(`INSERT INTO stock_moves (product_id, change, reason, note, user_email) VALUES (?, ?, 'received', 'CSV import (new product)', ?)`).bind(row.id, r.after.stock, who || null).run();
    created.push({ id: row.id, name: r.name });
  }
  const op = await db.prepare(`INSERT INTO bulk_ops (action, value, items, user_email) VALUES ('import', ?, ?, ?) RETURNING id`)
    .bind(`${created.length} new, ${items.length} updated`, JSON.stringify([...items, ...created.map((c) => ({ id: c.id, name: c.name, created: true, version: 1 }))]), who || null).first();
  await bump(db);
  return { op: op.id, created: created.length, updated: items.length, conflicts };
}
