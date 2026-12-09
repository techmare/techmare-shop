// TECHMARE Operations, phase 4: bulk product changes (preview, apply, undo), CSV exports,
// reports with definitions, and activity-log search.

import { bump } from "./db.js";
import { publishProblems } from "./inspection.js";

// ---------------- Bulk product changes ----------------
// Every bulk change is previewed first (same code, nothing written), then applied in one batch and
// recorded in bulk_ops with the values before, so it can be undone for 7 days. Undo skips any product
// edited since (its version moved on) and says so, rather than overwriting someone's later change.

export const BULK_ACTIONS = {
  show: "Put on the store",
  hide: "Hide from the store",
  price_pct: "Change price by %",
  price_set: "Set price",
  old_price_clear: "Remove struck-out price",
  category: "Move to category",
  archive: "Archive",
  import: "CSV import",
};
const FIELDS = ["active", "price", "old_price", "category", "archived_at"];
const CATS = ["boitier", "objectif", "audio", "eclairage", "support", "accessoire"];

async function loadProducts(db, ids) {
  ids = [...new Set((ids || []).map(Number).filter((x) => x > 0))].slice(0, 500);
  if (!ids.length) throw Object.assign(new Error("Select at least one product"), { status: 400 });
  const { results } = await db.prepare(
    `SELECT p.id, p.name, p.brand, p.condition, p.active, p.price, p.old_price, p.category, p.archived_at, p.version, p.demo, p.unit_status,
       p.inspection, p.grade, (SELECT COUNT(*) FROM images i WHERE i.product_id = p.id AND (i.credit IS NULL OR i.credit = '')) AS own_photos
     FROM products p WHERE p.id IN (${ids.map(() => "?").join(",")})`
  ).bind(...ids).all();
  return results;
}

// Works out the change for each product: { id, name, before, after, skip } (skip = why it is left alone).
export async function bulkPlan(db, { ids, action, value }) {
  if (!BULK_ACTIONS[action] || action === "import") throw Object.assign(new Error("Unknown action"), { status: 400 });
  const rows = await loadProducts(db, ids);
  const v = String(value ?? "").trim();
  if (action === "price_pct" && !(/^-?\d+(\.\d+)?$/.test(v) && Math.abs(+v) > 0 && Math.abs(+v) <= 90)) throw Object.assign(new Error("Percentage: a number between -90 and 90, not 0"), { status: 400 });
  if (action === "price_set" && !(/^\d+$/.test(v) && +v > 0)) throw Object.assign(new Error("Price: a whole number of DH above 0"), { status: 400 });
  if (action === "category" && !CATS.includes(v)) throw Object.assign(new Error("Choose a category"), { status: 400 });
  return rows.map((p) => {
    const before = Object.fromEntries(FIELDS.map((f) => [f, p[f] ?? null]));
    const after = { ...before };
    let skip = "";
    if (p.archived_at && action !== "archive") skip = "Archived";
    else if (action === "show") {
      if (p.active) skip = "Already on the store";
      else if (p.condition === "occasion") {
        const problems = publishProblems(p, p.own_photos);
        if (problems.length) skip = problems.join(" · ");
      }
      after.active = 1;
    } else if (action === "hide") { if (!p.active) skip = "Already hidden"; after.active = 0; }
    else if (action === "price_pct") {
      // Rounded to the nearest 10 DH, the way prices are written on the store.
      after.price = Math.max(10, Math.round((p.price * (1 + +v / 100)) / 10) * 10);
      if (after.price === p.price) skip = "Same price after rounding";
    } else if (action === "price_set") { after.price = +v; if (+v === p.price) skip = "Already this price"; }
    else if (action === "old_price_clear") { after.old_price = null; if (!p.old_price) skip = "No struck-out price"; }
    else if (action === "category") { after.category = v; if (p.category === v) skip = "Already in this category"; }
    else if (action === "archive") { if (p.archived_at) skip = "Already archived"; after.archived_at = "now"; after.active = 0; }
    // A struck-out price must stay above the price, or the store would show a fake saving.
    if (!skip && after.old_price && after.price >= after.old_price) after.old_price = null;
    return { id: p.id, name: `${p.brand ? p.brand + " " : ""}${p.name}`, version: p.version || 0, before, after, skip };
  });
}

export async function bulkApply(db, input, who) {
  const plan = await bulkPlan(db, input);
  const todo = plan.filter((r) => !r.skip);
  if (!todo.length) throw Object.assign(new Error("Nothing to change"), { status: 400 });
  const stmts = todo.map((r) => db.prepare(
    `UPDATE products SET active = ?, price = ?, old_price = ?, category = ?,
       archived_at = CASE WHEN ? = 'now' THEN datetime('now') ELSE ? END,
       updated_at = datetime('now'), version = COALESCE(version, 0) + 1
     WHERE id = ? AND COALESCE(version, 0) = ?`
  ).bind(r.after.active, r.after.price, r.after.old_price, r.after.category, r.after.archived_at, r.after.archived_at, r.id, r.version));
  const res = await db.batch(stmts);
  const done = todo.filter((r, i) => res[i].meta.changes);
  const op = await db.prepare(`INSERT INTO bulk_ops (action, value, items, user_email) VALUES (?, ?, ?, ?) RETURNING id`)
    .bind(input.action, String(input.value ?? ""), JSON.stringify(done.map((r) => ({ id: r.id, name: r.name, before: r.before, version: r.version + 1 }))), who || null).first();
  await bump(db);
  return { op: op.id, changed: done.length, skipped: plan.length - done.length };
}

export async function bulkUndo(db, opId, who) {
  const op = await db.prepare(`SELECT * FROM bulk_ops WHERE id = ?`).bind(opId).first();
  if (!op) throw Object.assign(new Error("Change not found"), { status: 404 });
  if (op.undone_at) throw Object.assign(new Error("Already undone"), { status: 409 });
  if (Date.now() - new Date(op.created_at.replace(" ", "T") + "Z") > 7 * 864e5) throw Object.assign(new Error("Changes can be undone for 7 days"), { status: 409 });
  const items = JSON.parse(op.items || "[]");
  // Bulk changes and CSV imports: each item has the fields as they were (only these columns can be
  // written back), or created: true for a product the import made (undo archives it).
  const OK = ["active", "price", "old_price", "new_price", "category", "archived_at", "name", "brand", "description"];
  const res = items.length ? await db.batch(items.map((r) => {
    if (r.created) return db.prepare(`UPDATE products SET archived_at = datetime('now'), active = 0, updated_at = datetime('now'), version = COALESCE(version, 0) + 1 WHERE id = ? AND COALESCE(version, 0) = ?`).bind(r.id, r.version);
    const f = Object.keys(r.before).filter((k) => OK.includes(k));
    return db.prepare(`UPDATE products SET ${f.map((k) => `${k} = ?`).join(", ")}${f.length ? ", " : ""}updated_at = datetime('now'), version = COALESCE(version, 0) + 1 WHERE id = ? AND COALESCE(version, 0) = ?`)
      .bind(...f.map((k) => r.before[k]), r.id, r.version);
  })) : [];
  const kept = items.filter((r, i) => !res[i].meta.changes).map((r) => r.name);
  await db.prepare(`UPDATE bulk_ops SET undone_at = datetime('now'), undone_by = ? WHERE id = ?`).bind(who || null, opId).run();
  await bump(db);
  return { restored: items.length - kept.length, kept };
}

export async function bulkHistory(db) {
  const { results } = await db.prepare(`SELECT id, action, value, user_email, created_at, undone_at, undone_by, json_array_length(items) AS n FROM bulk_ops ORDER BY id DESC LIMIT 10`).all();
  return results;
}

// ---------------- CSV ----------------
// UTF-8 with BOM (Excel opens accents correctly), ";" not used: comma + quotes, RFC 4180.
// Cells starting with = + - @ get a leading ' so a spreadsheet never runs them as formulas.
export function toCsv(cols, rows) {
  const cell = (v) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [cols.map(([, h]) => cell(h)).join(","), ...rows.map((r) => cols.map(([k]) => cell(typeof k === "function" ? k(r) : r[k])).join(","))].join("\r\n") + "\r\n";
}

const range = (from, to) => {
  const ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
  const t = ok(to) ? to : new Date().toISOString().slice(0, 10);
  const f = ok(from) ? from : new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10);
  return f <= t ? [f, t] : [t, f];
};

export async function exportCsv(db, kind, { from, to, costs }) {
  if (kind === "orders") {
    const [f, t] = range(from, to);
    const { results } = await db.prepare(
      `SELECT o.*, (SELECT GROUP_CONCAT(name || CASE WHEN qty > 1 THEN ' ×' || qty ELSE '' END, ' + ') FROM order_items i WHERE i.order_id = o.id) AS items
       FROM orders o WHERE date(o.created_at) BETWEEN ? AND ? ORDER BY o.id`
    ).bind(f, t).all();
    return { name: `orders-${f}-to-${t}.csv`, csv: toCsv([["ref", "Order"], ["created_at", "Placed (UTC)"], ["status", "Status"], ["payment_status", "Payment"], ["cash_received_at", "Cash received (UTC)"], ["customer_name", "Customer"], ["phone", "Phone"], ["city", "City"], ["address", "Address"], [(r) => r.items || r.product_name, "Items"], ["delivery_fee", "Delivery fee (DH)"], [(r) => r.total ?? r.price, "Total (DH)"], ["courier", "Courier"], ["tracking", "Tracking"], ["note", "Customer note"]], results) };
  }
  if (kind === "products") {
    const { results } = await db.prepare(`SELECT * FROM products WHERE archived_at IS NULL ORDER BY id`).all();
    const cols = [["id", "ID"], [(r) => (r.condition === "occasion" ? `TM-U${String(r.id).padStart(4, "0")}` : ""), "Unit ref"], ["brand", "Brand"], ["name", "Name"], ["category", "Category"], ["type", "Subcategory"], ["condition", "Condition"], ["grade", "Grade"], ["price", "Price (DH)"], ["old_price", "Struck-out price (DH)"], ["new_price", "New price (DH)"], ["stock", "Stock"], [(r) => (r.active ? "yes" : "no"), "On the store"], [(r) => (r.demo ? "yes" : ""), "Demo"], ["slug", "Page"], ["updated_at", "Last change (UTC)"]];
    if (costs) cols.push(["cost", "Cost (DH)"], ["serial", "Serial"], ["source", "Source"], ["acquired_at", "Received on"]);
    return { name: `products-${new Date().toISOString().slice(0, 10)}.csv`, csv: toCsv(cols, results) };
  }
  if (kind === "stock") {
    const [f, t] = range(from, to);
    const { results } = await db.prepare(
      `SELECT m.*, p.brand, p.name FROM stock_moves m LEFT JOIN products p ON p.id = m.product_id WHERE date(m.created_at) BETWEEN ? AND ? ORDER BY m.id`
    ).bind(f, t).all();
    return { name: `stock-moves-${f}-to-${t}.csv`, csv: toCsv([["created_at", "When (UTC)"], ["product_id", "Product ID"], [(r) => `${r.brand || ""} ${r.name || ""}`.trim(), "Product"], ["change", "Change"], ["reason", "Reason"], ["ref", "Order"], ["note", "Note"], ["user_email", "By"]], results) };
  }
  throw Object.assign(new Error("Unknown export"), { status: 404 });
}

// ---------------- Reports ----------------
// Each number comes with how it is counted, shown under it in the backoffice.
export const DEFINITIONS = {
  placed: "Orders placed on the website in the period (any status today).",
  confirmRate: "Of the orders placed in the period and not cancelled, the share that got past « New » (confirmed by phone, then sent, delivered, failed or returned). Orders still « New » count as not confirmed yet.",
  delivered: "Orders marked « Delivered » during the period and still delivered today.",
  revenue: "Total of the delivered orders above, delivery fees included (cash on delivery: this is money the courier collected).",
  cash: "Orders whose cash was marked « received » during the period.",
  aov: "Delivered revenue ÷ delivered orders.",
  failRate: "Orders marked « Delivery failed » in the period ÷ orders handed to the courier in the period.",
  cancelled: "Orders placed in the period that are cancelled today.",
  margin: "Used units delivered in the period that have a cost recorded: price sold − cost. Units without a cost are left out (and counted).",
};

export async function report(db, { from, to, costs }) {
  const [f, t] = range(from, to);
  const B = (sql) => db.prepare(sql).bind(f, t);
  const DELIVERED = `SELECT o.* FROM orders o WHERE o.status = 'livrée' AND EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id AND e.to_status = 'livrée' AND date(e.created_at) BETWEEN ? AND ?)`;
  const [placed, delivered, cash, shipped, failed, perDay, top, cities, margin] = await db.batch([
    B(`SELECT status, COUNT(*) AS n FROM orders WHERE date(created_at) BETWEEN ? AND ? GROUP BY status`),
    B(`SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE(total, price)), 0) AS revenue FROM (${DELIVERED})`),
    B(`SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE(total, price)), 0) AS amount FROM orders WHERE payment_status = 'reçu' AND date(cash_received_at) BETWEEN ? AND ?`),
    B(`SELECT COUNT(DISTINCT order_id) AS n FROM order_events WHERE to_status = 'expédiée' AND date(created_at) BETWEEN ? AND ?`),
    B(`SELECT COUNT(DISTINCT order_id) AS n FROM order_events WHERE to_status = 'échec' AND date(created_at) BETWEEN ? AND ?`),
    B(`SELECT date(e.created_at) AS d, COUNT(DISTINCT o.id) AS n, SUM(COALESCE(o.total, o.price)) AS revenue FROM orders o JOIN order_events e ON e.order_id = o.id AND e.to_status = 'livrée'
       WHERE o.status = 'livrée' AND date(e.created_at) BETWEEN ? AND ? GROUP BY d ORDER BY d`),
    B(`SELECT i.name, SUM(i.qty) AS qty, SUM(i.price * i.qty) AS revenue FROM order_items i JOIN (${DELIVERED}) o ON o.id = i.order_id GROUP BY i.name ORDER BY revenue DESC LIMIT 10`),
    B(`SELECT city, COUNT(*) AS n, SUM(COALESCE(total, price)) AS revenue FROM (${DELIVERED}) GROUP BY lower(trim(city)) ORDER BY n DESC LIMIT 10`),
    B(`SELECT COUNT(*) AS units, SUM(CASE WHEN p.cost IS NOT NULL AND p.cost > 0 THEN 1 ELSE 0 END) AS with_cost,
         SUM(CASE WHEN p.cost > 0 THEN i.price - p.cost ELSE 0 END) AS margin, SUM(CASE WHEN p.cost > 0 THEN i.price ELSE 0 END) AS sold
       FROM order_items i JOIN (${DELIVERED}) o ON o.id = i.order_id JOIN products p ON p.id = i.product_id WHERE p.condition = 'occasion'`),
  ]);
  const by = Object.fromEntries(placed.results.map((r) => [r.status, r.n]));
  const nPlaced = placed.results.reduce((a, r) => a + r.n, 0);
  const past = nPlaced - (by.nouvelle || 0) - (by["annulée"] || 0);
  const d = delivered.results[0];
  // One row per day of the period, zero when nothing was delivered.
  const days = [];
  for (let x = new Date(f + "T00:00:00Z"); x <= new Date(t + "T00:00:00Z") && days.length < 400; x = new Date(+x + 864e5)) {
    const k = x.toISOString().slice(0, 10), r = perDay.results.find((y) => y.d === k);
    days.push({ d: k, n: r?.n || 0, revenue: r?.revenue || 0 });
  }
  const m = margin.results[0];
  return {
    from: f, to: t, definitions: DEFINITIONS,
    placed: nPlaced, byStatus: by,
    confirmRate: nPlaced - (by["annulée"] || 0) > 0 ? past / (nPlaced - (by["annulée"] || 0)) : null,
    delivered: d.n, revenue: d.revenue, aov: d.n ? Math.round(d.revenue / d.n) : null,
    cash: cash.results[0],
    shipped: shipped.results[0].n, failed: failed.results[0].n, failRate: shipped.results[0].n ? failed.results[0].n / shipped.results[0].n : null,
    cancelled: by["annulée"] || 0,
    days, top: top.results, cities: cities.results,
    margin: costs ? { units: m.units || 0, withCost: m.with_cost || 0, margin: m.margin || 0, sold: m.sold || 0 } : null,
  };
}

// ---------------- Activity log search ----------------
export const LOG_KINDS = {
  security: ["login.%", "logout", "password.%", "2fa.%", "session.%", "setup.%", "app.%"],
  orders: ["order.%"],
  products: ["product.%", "stock.%", "photo.%", "demo.%", "bulk.%", "import.%", "media.%"],
  units: ["unit.%", "buyin.%"],
  storefront: ["storefront.%", "note.%", "review.%"],
  team: ["user.%"],
  settings: ["settings.%", "commerce.%", "alerts.%"],
  claude: ["mcp.%"],
};
export async function auditSearch(db, { q, who, kind, before, limit = 50 }) {
  const where = [], args = [];
  if (before) { where.push("id < ?"); args.push(+before); }
  if (who) { where.push("user_email = ?"); args.push(String(who)); }
  if (LOG_KINDS[kind]) { where.push(`(${LOG_KINDS[kind].map(() => "action LIKE ?").join(" OR ")})`); args.push(...LOG_KINDS[kind]); }
  if (q) { where.push("(action LIKE ? OR detail LIKE ? OR ip LIKE ?)"); args.push(...Array(3).fill(`%${String(q).slice(0, 80)}%`)); }
  const n = Math.max(10, Math.min(200, +limit || 50));
  const { results } = await db.prepare(`SELECT * FROM audit_log ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC LIMIT ?`).bind(...args, n + 1).all();
  const { results: people } = await db.prepare(`SELECT DISTINCT user_email FROM audit_log WHERE user_email IS NOT NULL ORDER BY user_email LIMIT 50`).all();
  return { rows: results.slice(0, n), next: results.length > n ? results[n - 1].id : null, people: people.map((p) => p.user_email) };
}
