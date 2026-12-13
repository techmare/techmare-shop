// Database schema + queries. The schema creates itself on first use,
// so there is no migration step to run after deploying.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    brand TEXT DEFAULT '',
    category TEXT DEFAULT 'boitier',
    condition TEXT DEFAULT 'neuf',
    shutter_count INTEGER,
    price INTEGER NOT NULL,
    old_price INTEGER,
    description TEXT DEFAULT '',
    stock INTEGER DEFAULT 1,
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    position INTEGER DEFAULT 0,
    mime TEXT DEFAULT 'image/webp',
    data TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_images_product ON images(product_id, position)`,
  `CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ref TEXT UNIQUE NOT NULL,
    product_id INTEGER,
    product_name TEXT,
    price INTEGER,
    customer_name TEXT,
    phone TEXT,
    city TEXT,
    address TEXT,
    note TEXT,
    status TEXT DEFAULT 'nouvelle',
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)`,
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    name TEXT,
    role TEXT DEFAULT 'staff',
    pass_hash TEXT NOT NULL,
    must_change INTEGER DEFAULT 0,
    totp_secret TEXT,
    totp_pending TEXT,
    totp_enabled INTEGER DEFAULT 0,
    totp_last_step INTEGER DEFAULT 0,
    failed_count INTEGER DEFAULT 0,
    locked_until INTEGER,
    last_login TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT UNIQUE NOT NULL,
    user_id INTEGER NOT NULL,
    csrf TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    ip TEXT,
    user_agent TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS login_challenges (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts INTEGER DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id INTEGER,
    name TEXT,
    price INTEGER,
    qty INTEGER DEFAULT 1
  )`,
  `CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id)`,
  `CREATE INDEX IF NOT EXISTS idx_items_product ON order_items(product_id)`,
  // Inserting NULL here makes a batch fail on purpose (used to roll back an order when stock runs out).
  `CREATE TABLE IF NOT EXISTS guard (x INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER UNIQUE NOT NULL,
    rating INTEGER NOT NULL,
    text TEXT,
    name TEXT,
    city TEXT,
    status TEXT DEFAULT 'pending',
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS oauth_clients (
    client_id TEXT PRIMARY KEY,
    name TEXT,
    redirect_uris TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS oauth_codes (
    code_hash TEXT PRIMARY KEY,
    client_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    redirect_uri TEXT NOT NULL,
    code_challenge TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS oauth_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT UNIQUE NOT NULL,
    refresh_hash TEXT UNIQUE,
    client_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    refresh_expires_at INTEGER,
    last_used TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS stock_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    name TEXT,
    phone TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    notified_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_alerts_product ON stock_alerts(product_id)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS sell_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ref TEXT UNIQUE NOT NULL,
    name TEXT, phone TEXT, city TEXT,
    category TEXT, model TEXT, shutter_count INTEGER, condition TEXT, accessories TEXT,
    asking_price INTEGER, note TEXT,
    status TEXT DEFAULT 'new',
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (key TEXT NOT NULL, ts INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_rl ON rate_limits(key, ts)`,
  // Operations (Dec 2026): what happened to an order (status moves, calls, notes, payment) and every stock change.
  `CREATE TABLE IF NOT EXISTS order_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    from_status TEXT,
    to_status TEXT,
    note TEXT,
    user_email TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_order_events ON order_events(order_id, id)`,
  `CREATE TABLE IF NOT EXISTS stock_moves (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    change INTEGER NOT NULL,
    reason TEXT NOT NULL,
    ref TEXT,
    note TEXT,
    user_email TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_stock_moves ON stock_moves(product_id, id)`,
  // Bulk product changes, with the values before, so they can be undone (src/ops4.js).
  `CREATE TABLE IF NOT EXISTS bulk_ops (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    value TEXT,
    items TEXT NOT NULL,
    user_email TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    undone_at TEXT,
    undone_by TEXT
  )`,
  // Published versions of the homepage, notes and pages, to see who published what and restore an older one.
  `CREATE TABLE IF NOT EXISTS revisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    data TEXT NOT NULL,
    user_email TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_revisions ON revisions(kind, id)`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    user_email TEXT,
    action TEXT NOT NULL,
    detail TEXT,
    ip TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
];

// Only real image types are accepted and served (blocks uploading HTML/SVG disguised as a photo).
import { samePhone } from "./phone.js";
import { FAMILIES, TYPES, MOUNTS as SYSTEMS, SENSORS } from "./catalog.js";
import { cleanInspection, publishProblems, unitStage, inspectionStatus, invRef } from "./inspection.js";

export const IMAGE_MIMES = ["image/webp", "image/jpeg", "image/png"];

let ready = false;
// Bump SCHEMA_VERSION whenever the setup below changes (new table, column, index or one-time migration).
// A database already at this version skips the whole setup: one query on a fresh instance instead of ~25.
export const SCHEMA_VERSION = 6;
let setup = null;
// The settings were read anyway (src/index.js, syncCaches): if they show the schema is current, skip the setup read.
export function schemaReadyFrom(st) {
  if (ready) return true;
  if (st && +st.schema_v >= SCHEMA_VERSION) ready = true;
  return ready;
}
export function ensureSchema(db) {
  if (ready) return Promise.resolve();
  // Requests arriving together on a fresh instance share one setup run.
  setup ||= runSetup(db).catch((e) => { setup = null; throw e; });
  return setup;
}
async function runSetup(db) {
  try {
    const v = await db.prepare(`SELECT value FROM settings WHERE key = 'schema_v'`).first();
    if (+v?.value >= SCHEMA_VERSION) { ready = true; return; }
  } catch {} // no settings table yet: brand-new database
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  // Upgrade older databases: small thumbnail per photo for fast product grids.
  await addColumn(db, "images", "thumb", "TEXT");
  await addColumn(db, "orders", "review_token", "TEXT");
  await addColumn(db, "orders", "total", "INTEGER");
  await addColumn(db, "products", "demo", "INTEGER DEFAULT 0");
  await addColumn(db, "orders", "delivery_fee", "INTEGER");
  await addColumn(db, "images", "credit", "TEXT");
  await addColumn(db, "images", "credit_url", "TEXT");
  // Used-gear grading, defects, reference new price, spec sheet, restock date (for the "Retour en stock" tag).
  await addColumn(db, "products", "grade", "TEXT");
  await addColumn(db, "products", "notes", "TEXT");
  await addColumn(db, "products", "new_price", "INTEGER");
  await addColumn(db, "products", "specs", "TEXT");
  await addColumn(db, "products", "restocked_at", "TEXT");
  // Optional customer photo on a review (shown once the review is approved).
  await addColumn(db, "images", "mid", "TEXT"); // 800px version for phones
  await addColumn(db, "reviews", "photo", "TEXT");
  await addColumn(db, "reviews", "photo_mime", "TEXT");
  // Subcategory, lens mount, sensor size, "compatible with" list (empty = worked out automatically).
  await addColumn(db, "products", "type", "TEXT");
  await addColumn(db, "products", "mount", "TEXT");
  await addColumn(db, "products", "sensor", "TEXT");
  await addColumn(db, "products", "compat", "TEXT");
  // One-time checkout token: a second post of the same form finds the first order instead of making another.
  await addColumn(db, "orders", "submit_token", "TEXT");
  // Used items: what was checked on this unit (see inspection.js).
  await addColumn(db, "products", "inspection", "TEXT");
  await db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_token ON orders(submit_token)`).run();
  // Operations, phase 1: save-conflict check and archive on products; cash-on-delivery payment and delivery on orders.
  await addColumn(db, "products", "updated_at", "TEXT");
  await addColumn(db, "products", "version", "INTEGER DEFAULT 0");
  await addColumn(db, "products", "archived_at", "TEXT");
  await addColumn(db, "orders", "payment_status", "TEXT DEFAULT 'attente'");
  await addColumn(db, "orders", "cash_received_at", "TEXT");
  await addColumn(db, "orders", "courier", "TEXT");
  await addColumn(db, "orders", "tracking", "TEXT");
  // Operations, phase 2: a used unit's intake record (private fields never reach the store).
  await addColumn(db, "products", "serial", "TEXT");
  await addColumn(db, "products", "source", "TEXT");
  await addColumn(db, "products", "buyin_id", "INTEGER");
  await addColumn(db, "products", "acquired_at", "TEXT");
  await addColumn(db, "products", "cost", "INTEGER");
  await addColumn(db, "products", "accessories", "TEXT");
  await addColumn(db, "products", "grade_reason", "TEXT");
  await addColumn(db, "products", "unit_status", "TEXT");
  await addColumn(db, "users", "recovery", "TEXT");
  await addColumn(db, "images", "store", "TEXT"); // NULL = bytes in D1, 'r2' = in the PHOTOS bucket (src/media.js)
  await addColumn(db, "images", "bytes", "INTEGER");
  // Once: orders delivered before payment was tracked are counted as paid (that is how the dashboard counted them).
  const migPay = await db.prepare(`SELECT value FROM settings WHERE key = 'mig_payment'`).first();
  if (!migPay) {
    await db.batch([
      db.prepare(`UPDATE orders SET payment_status = 'reçu', cash_received_at = created_at WHERE status = 'livrée'`),
      db.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES ('mig_payment', '1')`),
    ]);
  }
  // New menu (once): "Vidéo" is split between action cameras and stabilisers, tripods move to Supports.
  const mig = await db.prepare(`SELECT value FROM settings WHERE key = 'mig_families'`).first();
  if (!mig) {
    await db.batch([
      db.prepare(`UPDATE products SET category = 'support' WHERE category = 'video' AND (lower(name) LIKE '%stabilis%' OR lower(name) LIKE '%gimbal%' OR lower(name) LIKE '%ronin%')`),
      db.prepare(`UPDATE products SET category = 'boitier' WHERE category = 'video'`),
      db.prepare(`UPDATE products SET category = 'support' WHERE category = 'accessoire' AND (lower(name) LIKE '%trépied%' OR lower(name) LIKE '%trepied%' OR lower(name) LIKE '%tripod%' OR lower(name) LIKE '%monopode%')`),
      db.prepare(`UPDATE sell_requests SET category = 'boitier' WHERE category = 'video'`),
      db.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES ('mig_families', '1')`),
    ]);
  }
  await db.prepare(`INSERT INTO settings (key, value) VALUES ('schema_v', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(String(SCHEMA_VERSION)).run();
  ready = true;
}

async function addColumn(db, table, col, type) {
  const r = await db.prepare(`SELECT COUNT(*) AS n FROM pragma_table_info('${table}') WHERE name = ?`).bind(col).first();
  if (r.n) return;
  // Two fresh instances can upgrade at the same moment: the second one finds the column already added.
  try { await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`).run(); }
  catch (e) { if (!/duplicate column/i.test(String(e.message || e))) throw e; }
}

// Product families (menu). Labels and URLs live in catalog.js.
export const CATEGORIES = Object.fromEntries(Object.entries(FAMILIES).map(([k, f]) => [k, f.label]));
// Cosmetic grades for used gear (inspired by MPB/KEH), shown on cards, product pages and explained on /garantie#etats.
export const GRADES = {
  "comme-neuf": { label: "Comme neuf", desc: "Aucune trace visible. Fonctionne parfaitement, souvent avec sa boîte." },
  excellent: { label: "Excellent état", desc: "Très légères traces d'utilisation, visibles seulement de près. Aucun défaut sur le capteur, les lentilles ou l'écran." },
  bon: { label: "Bon état", desc: "Traces d'usure normales (petites rayures, caoutchoucs patinés). Tout fonctionne parfaitement." },
  use: { label: "Traces d'usure", desc: "Usure bien visible (marques, peinture usée), mais entièrement fonctionnel et testé. Le meilleur prix." },
};
export const CONDITIONS = { neuf: "Neuf", occasion: "Occasion" };
export const ORDER_STATUSES = ["nouvelle", "confirmée", "expédiée", "livrée", "annulée", "échec", "retournée"];
// Allowed moves. No packing step: a confirmed order goes to the courier. « échec » = delivery failed (no answer,
// refused at the door, wrong address): retry, or the parcel comes back (« retournée », stock back).
// The backward moves correct a click made by mistake.
export const ORDER_MOVES = {
  nouvelle: ["confirmée", "annulée"],
  "confirmée": ["expédiée", "annulée", "nouvelle"],
  "expédiée": ["livrée", "échec", "confirmée"],
  "échec": ["expédiée", "retournée"],
  "livrée": ["expédiée"],
  "annulée": ["nouvelle"],
  "retournée": [],
};
// Orders still holding stock (items not yet delivered, cancelled or back on the shelf).
export const OPEN_STATUSES = ["nouvelle", "confirmée", "expédiée", "échec"];
// Cash on delivery: not paid until the courier's cash reaches the shop.
export const PAYMENT_STATUSES = ["attente", "coursier", "reçu"];

export function slugify(s) {
  return (
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "produit"
  );
}

const PRODUCT_COLS = `p.*, (SELECT id FROM images i WHERE i.product_id = p.id ORDER BY position LIMIT 1) AS cover,
  (SELECT COUNT(*) FROM stock_alerts a WHERE a.product_id = p.id AND a.notified_at IS NULL) AS waiting,
  (SELECT COUNT(*) FROM images i WHERE i.product_id = p.id AND (i.credit IS NULL OR i.credit = '')) AS own_photos,
  (SELECT COALESCE(SUM(oi.qty), 0) FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE oi.product_id = p.id AND o.status != 'annulée' AND o.created_at > datetime('now', '-90 days')) AS sold90`;

export const SORTS = { recent: "Nouveautés", "prix-asc": "Prix croissant", "prix-desc": "Prix décroissant", affaires: "Meilleures affaires", occasion: "Occasion d'abord" };
export const PRICE_RANGES = {
  "0-1000": ["Moins de 1 000 DH", 0, 999],
  "1000-3000": ["1 000 – 3 000 DH", 1000, 3000],
  "3000-7000": ["3 000 – 7 000 DH", 3000, 7000],
  "7000-": ["Plus de 7 000 DH", 7000, null],
};

export async function listBrands(db) {
  const { results } = await db.prepare(`SELECT brand, COUNT(*) AS n FROM products WHERE active = 1 AND brand != '' GROUP BY brand ORDER BY n DESC, brand`).all();
  return results.map((r) => r.brand);
}

export async function listProducts(db, { cat, cond, q, all, brand, price, sort, inStock, grade, archived = false } = {}) {
  const where = [];
  const args = [];
  if (!all) where.push("p.active = 1");
  where.push(archived ? "p.archived_at IS NOT NULL" : "p.archived_at IS NULL");
  if (inStock) where.push("p.stock > 0");
  if (brand) { where.push("p.brand = ?"); args.push(brand); }
  const range = PRICE_RANGES[price];
  if (range) {
    where.push("p.price >= ?"); args.push(range[1]);
    if (range[2] != null) { where.push("p.price <= ?"); args.push(range[2]); }
  }
  if (cat && CATEGORIES[cat]) { where.push("p.category = ?"); args.push(cat); }
  if (cond && CONDITIONS[cond]) { where.push("p.condition = ?"); args.push(cond); }
  if (grade && GRADES[grade]) { where.push("p.condition = 'occasion' AND p.grade = ?"); args.push(grade); }
  if (q) { where.push("(p.name LIKE ? OR p.brand LIKE ?)"); args.push(`%${q}%`, `%${q}%`); }
  const sql = `SELECT ${PRODUCT_COLS} FROM products p ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY (p.stock > 0) DESC, ${sort === "prix-asc" ? "p.price ASC," : sort === "prix-desc" ? "p.price DESC," : ""} p.created_at DESC, p.id DESC LIMIT 200`;
  const { results } = await db.prepare(sql).bind(...args).all();
  return results;
}

export async function productsByIds(db, ids) {
  ids = ids.filter((n) => Number.isInteger(n) && n > 0).slice(0, 50);
  if (!ids.length) return [];
  const { results } = await db.prepare(`SELECT ${PRODUCT_COLS} FROM products p WHERE p.active = 1 AND p.id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all();
  return ids.map((id) => results.find((r) => r.id === id)).filter(Boolean);
}

export async function getProduct(db, { slug, id }) {
  // The product and its photos in one trip to the database (a batch), not two in a row.
  const [pr, ir] = slug
    ? await db.batch([
        db.prepare(`SELECT ${PRODUCT_COLS} FROM products p WHERE p.slug = ?`).bind(slug),
        db.prepare(`SELECT id, credit, credit_url FROM images WHERE product_id = (SELECT id FROM products WHERE slug = ?) ORDER BY position`).bind(slug),
      ])
    : await db.batch([
        db.prepare(`SELECT ${PRODUCT_COLS} FROM products p WHERE p.id = ?`).bind(id),
        db.prepare(`SELECT id, credit, credit_url FROM images WHERE product_id = ? ORDER BY position`).bind(id),
      ]);
  const p = pr.results[0];
  if (!p) return null;
  const results = ir.results;
  p.images = results.map((r) => r.id);
  p.credits = results.filter((r) => r.credit).map((r) => ({ id: r.id, credit: r.credit, url: r.credit_url }));
  return p;
}

export async function soldProducts(db, limit = 4) {
  const { results } = await db.prepare(`SELECT ${PRODUCT_COLS} FROM products p WHERE p.active = 1 AND p.stock <= 0 ORDER BY p.id DESC LIMIT ?`).bind(limit).all();
  return results;
}

// "Coup de cœur" for the hero: biggest discount in stock, else the newest in-stock camera body, else the newest product.
export async function featuredProduct(db) {
  return db
    .prepare(
      `SELECT ${PRODUCT_COLS} FROM products p WHERE p.active = 1 AND p.stock > 0
       AND EXISTS (SELECT 1 FROM images i WHERE i.product_id = p.id)
       ORDER BY COALESCE(p.old_price - p.price, 0) DESC, (p.category = 'boitier') DESC, p.id DESC LIMIT 1`
    )
    .first();
}

export async function categoryCovers(db) {
  const { results } = await db
    .prepare(
      `SELECT p.category, COUNT(*) AS n,
        (SELECT i.id FROM images i JOIN products q ON q.id = i.product_id
          WHERE q.category = p.category AND q.active = 1 AND q.stock > 0 ORDER BY q.price DESC, i.position LIMIT 1) AS cover
       FROM products p WHERE p.active = 1 AND p.stock > 0 GROUP BY p.category`
    )
    .all();
  return Object.fromEntries(results.map((r) => [r.category, r]));
}

export async function similarProducts(db, p, limit = 4) {
  const { results } = await db
    .prepare(
      `SELECT ${PRODUCT_COLS} FROM products p WHERE p.active = 1 AND p.id != ? AND (p.category = ? OR p.brand = ?)
       ORDER BY (p.stock > 0) DESC, (p.category = ?) + (p.brand = ?) DESC, ABS(p.price - ?) ASC LIMIT ?`
    )
    .bind(p.id, p.category, p.brand || "~", p.category, p.brand || "~", p.price, limit)
    .all();
  return results;
}

export async function sitemapRows(db) {
  const { results } = await db.prepare(`SELECT slug, created_at FROM products WHERE active = 1 ORDER BY id DESC LIMIT 5000`).all();
  return results;
}

async function uniqueSlug(db, base, exceptId) {
  let slug = base;
  for (let n = 2; ; n++) {
    const row = await db.prepare(`SELECT id FROM products WHERE slug = ?`).bind(slug).first();
    if (!row || row.id === exceptId) return slug;
    slug = `${base}-${n}`;
  }
}

function cleanProduct(input) {
  const int = (v) => (v === "" || v == null || isNaN(+v) ? null : Math.round(+v));
  const p = {
    name: String(input.name || "").trim().slice(0, 120),
    brand: String(input.brand || "").trim().slice(0, 40),
    category: CATEGORIES[input.category] ? input.category : "accessoire",
    condition: CONDITIONS[input.condition] ? input.condition : "neuf",
    shutter_count: int(input.shutter_count),
    price: int(input.price),
    old_price: int(input.old_price),
    description: String(input.description || "").slice(0, 4000),
    stock: int(input.stock) ?? 1,
    active: input.active === false || input.active === 0 ? 0 : 1,
    new_price: int(input.new_price),
    notes: String(input.notes || "").trim().slice(0, 600),
    specs: String(input.specs || "").trim().slice(0, 2000),
    mount: SYSTEMS[input.mount] ? input.mount : null,
    sensor: SENSORS[input.sensor] ? input.sensor : null,
    compat: String(input.compat || "").trim().slice(0, 300),
  };
  p.type = TYPES[input.type] && TYPES[input.type].cat === p.category ? input.type : null;
  p.grade = p.condition === "occasion" && GRADES[input.grade] ? input.grade : null;
  p.inspection = cleanInspection(input.inspection, p.category, p.condition);
  if (!p.name) throw new Error("Name is required");
  if (!p.price || p.price < 0) throw new Error("Price is required");
  return p;
}

function validateImages(images) {
  if (images == null) return;
  if (!Array.isArray(images) || images.length > 8) throw new Error("8 photos maximum");
  for (const img of images) {
    if (img.id) continue;
    if (typeof img.data !== "string" || img.data.length > 1_500_000 || !/^[A-Za-z0-9+/=]+$/.test(img.data))
      throw new Error("Photo too large or invalid");
    if (img.thumb != null && (typeof img.thumb !== "string" || img.thumb.length > 300_000 || !/^[A-Za-z0-9+/=]+$/.test(img.thumb)))
      throw new Error("Invalid thumbnail");
    if (!IMAGE_MIMES.includes(img.mime)) throw new Error("Photo format not accepted");
  }
}

async function saveImages(db, productId, images) {
  // images: array of either {id} (keep existing) or {data, mime} (new upload)
  if (!Array.isArray(images)) return;
  const keep = images.filter((i) => i.id).map((i) => +i.id);
  const stmts = [];
  const existing = await db.prepare(`SELECT id FROM images WHERE product_id = ?`).bind(productId).all();
  for (const r of existing.results) {
    if (!keep.includes(r.id)) stmts.push(db.prepare(`DELETE FROM images WHERE id = ?`).bind(r.id));
  }
  images.slice(0, 8).forEach((img, pos) => {
    if (img.id) {
      stmts.push(db.prepare(`UPDATE images SET position = ? WHERE id = ? AND product_id = ?`).bind(pos, +img.id, productId));
    } else if (img.data) {
      stmts.push(
        db.prepare(`INSERT INTO images (product_id, position, mime, data, thumb, mid) VALUES (?, ?, ?, ?, ?, ?)`)
          .bind(productId, pos, img.mime, img.data, img.thumb || null, img.mid || null)
      );
    }
  });
  if (stmts.length) await db.batch(stmts);
}

// ---------- Cache version ----------
// The Worker keeps short-lived copies in memory (menu counts, storefront settings). Every write that changes what
// shoppers see bumps one shared stamp in D1, and every instance drops its copies when it sees a new stamp
// (index.js checks at most every few seconds). This covers the backoffice, checkout, Claude (MCP) and demo data.
export const stamp = { v: null, checked: 0 };
export async function bump(db) {
  stamp.checked = 0; // this instance: re-read on the next request
  try {
    await db.prepare(`INSERT INTO settings (key, value) VALUES ('cache_v', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
      .bind(`${Date.now()}-${Math.random().toString(36).slice(2, 8)}`).run();
  } catch {}
}
export async function cacheVersion(db) {
  const r = await db.prepare(`SELECT value FROM settings WHERE key = 'cache_v'`).first();
  return r?.value || "0";
}

// Photos the shop uploaded for a product (credited Wikimedia photos and demo drawings don't count).
const ownCount = (images) => (images || []).filter((i) => i && i.data).length;

// gate: a used unit goes on the store only once inspected, graded and photographed; otherwise it is saved hidden.
// The demo catalogue skips it (its used items are flagged demo and can't be ordered anyway).
export async function createProduct(db, input, { gate = true } = {}) {
  const p = cleanProduct(input);
  validateImages(input.images);
  if (gate && p.condition === "occasion" && p.active && publishProblems({ ...p, demo: 0 }, ownCount(input.images)).length) p.active = 0;
  const slug = await uniqueSlug(db, slugify(`${p.brand} ${p.name}`));
  const row = await db
    .prepare(
      `INSERT INTO products (slug, name, brand, category, condition, shutter_count, price, old_price, description, stock, active, grade, notes, new_price, specs, type, mount, sensor, compat, inspection)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
    )
    .bind(slug, p.name, p.brand, p.category, p.condition, p.shutter_count, p.price, p.old_price, p.description, p.stock, p.active, p.grade, p.notes, p.new_price, p.specs, p.type, p.mount, p.sensor, p.compat, p.inspection)
    .first();
  await saveImages(db, row.id, input.images);
  await db.prepare(`UPDATE products SET updated_at = datetime('now'), version = 0 WHERE id = ?`).bind(row.id).run();
  if (p.stock > 0) await db.prepare(`INSERT INTO stock_moves (product_id, change, reason, note) VALUES (?, ?, 'received', 'Product created')`).bind(row.id, p.stock).run();
  await bump(db);
  return getProduct(db, { id: row.id });
}

export async function updateProduct(db, id, input, who = "") {
  const p = cleanProduct(input);
  validateImages(input.images);
  const before = await db.prepare(`SELECT stock, version, active, demo, unit_status FROM products WHERE id = ?`).bind(id).first();
  if (!before) throw Object.assign(new Error("Product not found"), { status: 404 });
  // Save-conflict check: the screen sends the version it opened. Someone saved since → refuse, show theirs.
  if (input.version != null && input.version !== "" && +input.version !== (before.version || 0))
    throw Object.assign(new Error("Someone else saved this product while you were editing it. Reload to see their change; your edits are still on screen."), { status: 409, code: "conflict" });
  // The backoffice no longer sends stock with a product save (it changes through Adjust); Claude and older screens may.
  if (input.stock === undefined || input.stock === null || input.stock === "") p.stock = before.stock;
  // Putting a used unit on the store: the same gate as Publish in Used units.
  if (p.condition === "occasion" && p.active && !before.active) {
    const { results: imgs } = await db.prepare(`SELECT id, credit FROM images WHERE product_id = ?`).bind(id).all();
    const credited = new Set(imgs.filter((i) => i.credit).map((i) => i.id));
    const own = Array.isArray(input.images) ? input.images.filter((i) => i && (i.data || (i.id && !credited.has(+i.id)))).length : imgs.length - credited.size;
    const problems = publishProblems({ ...p, demo: before.demo, unit_status: before.unit_status }, own);
    if (problems.length) throw Object.assign(new Error(`This used unit can't go on the store yet: ${problems.join(" · ")}.`), { status: 409 });
  }
  // Back in stock (was sold out): remember when, for the "Retour en stock" tag.
  await db
    .prepare(
      `UPDATE products SET name=?, brand=?, category=?, condition=?, shutter_count=?, price=?, old_price=?, description=?, active=?, grade=?, notes=?, new_price=?, specs=?,
       type=?, mount=?, sensor=?, compat=?, inspection=?,
       restocked_at = CASE WHEN stock <= 0 AND ? > 0 THEN datetime('now') ELSE restocked_at END, stock=?,
       updated_at = datetime('now'), version = COALESCE(version, 0) + 1 WHERE id=?`
    )
    .bind(p.name, p.brand, p.category, p.condition, p.shutter_count, p.price, p.old_price, p.description, p.active, p.grade, p.notes, p.new_price, p.specs, p.type, p.mount, p.sensor, p.compat, p.inspection, p.stock, p.stock, id)
    .run();
  if (p.stock !== before.stock)
    await db.prepare(`INSERT INTO stock_moves (product_id, change, reason, note, user_email) VALUES (?, ?, 'edit', 'Changed in the product form', ?)`).bind(id, p.stock - before.stock, who || null).run();
  await saveImages(db, id, input.images);
  await bump(db);
  return getProduct(db, { id });
}

// Archive: off the store and out of the product list, restorable. Nothing is lost.
export async function archiveProduct(db, id, archived = true) {
  await db.prepare(archived ? `UPDATE products SET archived_at = datetime('now'), active = 0, updated_at = datetime('now'), version = COALESCE(version, 0) + 1 WHERE id = ?`
    : `UPDATE products SET archived_at = NULL, updated_at = datetime('now'), version = COALESCE(version, 0) + 1 WHERE id = ?`).bind(id).run();
  await bump(db);
}
// Permanent delete, only for a product that was never ordered (orders keep their own copy of names and prices,
// but its stock history and photos would be lost).
export async function deleteProduct(db, id) {
  const used = await db.prepare(`SELECT COUNT(*) AS n FROM order_items WHERE product_id = ?`).bind(id).first();
  if (used.n) throw Object.assign(new Error("This product is in orders: archive it instead."), { status: 409 });
  await db.batch([
    db.prepare(`DELETE FROM stock_moves WHERE product_id = ?`).bind(id),
    db.prepare(`DELETE FROM images WHERE product_id = ?`).bind(id),
    db.prepare(`DELETE FROM products WHERE id = ?`).bind(id),
  ]);
  await bump(db);
}

function makeRef() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (const b of crypto.getRandomValues(new Uint8Array(5))) s += chars[b % chars.length];
  return `TM-${s}`;
}

// Cart order: items = [{ product, qty }]. Stock for every item is reserved in one transaction;
// if any item ran out meanwhile, the whole order is rolled back and null is returned.
export async function orderByToken(db, token) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(String(token || ""))) return null;
  return db.prepare(`SELECT * FROM orders WHERE submit_token = ?`).bind(token).first();
}

export async function createOrder(db, items, form, deliveryFee = null, token = null, _try = 0) {
  const ref = makeRef();
  const total = items.reduce((sum, i) => sum + i.product.price * i.qty, 0) + (deliveryFee || 0);
  const summary = items.length === 1
    ? `${items[0].product.name}${items[0].qty > 1 ? ` ×${items[0].qty}` : ""}`
    : `${items[0].product.name} + ${items.length - 1} autre${items.length > 2 ? "s" : ""}`;
  const stmts = [];
  for (const { product, qty } of items) {
    stmts.push(db.prepare(`UPDATE products SET stock = stock - ? WHERE id = ? AND active = 1 AND stock >= ?`).bind(qty, product.id, qty));
    stmts.push(db.prepare(`INSERT INTO guard (x) SELECT NULL WHERE changes() = 0`)); // aborts the batch if that item is short
  }
  stmts.push(
    db.prepare(
      `INSERT INTO orders (ref, product_id, product_name, price, total, delivery_fee, customer_name, phone, city, address, note, submit_token)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(ref, items[0].product.id, summary, total, total, deliveryFee, form.name, form.phone, form.city, form.address, form.note, token)
  );
  for (const { product, qty } of items) {
    stmts.push(
      db.prepare(`INSERT INTO order_items (order_id, product_id, name, price, qty) SELECT id, ?, ?, ?, ? FROM orders WHERE ref = ?`)
        .bind(product.id, product.name, product.price, qty, ref)
    );
    stmts.push(db.prepare(`INSERT INTO stock_moves (product_id, change, reason, ref, user_email) VALUES (?, ?, 'order', ?, 'store')`).bind(product.id, -qty, ref));
  }
  stmts.push(db.prepare(`INSERT INTO order_events (order_id, kind, to_status, note, user_email) SELECT id, 'created', 'nouvelle', 'Placed on the website', 'store' FROM orders WHERE ref = ?`).bind(ref));
  try {
    await db.batch(stmts);
  } catch (e) {
    // The random reference was already taken (1 in millions): nothing was saved, so try again with a new one,
    // instead of telling the customer that an item just sold.
    if (/UNIQUE[^]*orders\.ref\b/i.test(String(e.message || e)) && _try < 3) return createOrder(db, items, form, deliveryFee, token, _try + 1);
    if (/NOT NULL|constraint/i.test(String(e.message || e))) return null;
    throw e;
  }
  await bump(db);
  return ref;
}

export async function orderItems(db, order) {
  const { results } = await db.prepare(`SELECT * FROM order_items WHERE order_id = ? ORDER BY id`).bind(order.id).all();
  // Orders placed before the cart existed have no rows here: rebuild one from the order itself.
  return results.length ? results : [{ product_id: order.product_id, name: order.product_name, price: order.price, qty: 1 }];
}

export async function getOrder(db, ref) {
  return db.prepare(`SELECT * FROM orders WHERE ref = ?`).bind(ref).first();
}

export async function listOrders(db, { status, q } = {}) {
  const where = [], args = [];
  const list = String(status || "") === "open" ? OPEN_STATUSES : String(status || "").split(",").filter((x) => ORDER_STATUSES.includes(x));
  if (list.length) { where.push(`status IN (${list.map(() => "?").join(",")})`); args.push(...list); }
  if (q) { where.push("(ref LIKE ? OR customer_name LIKE ? OR phone LIKE ? OR city LIKE ?)"); args.push(...Array(4).fill(`%${q}%`)); }
  const { results } = await db
    .prepare(`SELECT * FROM orders ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC LIMIT 300`)
    .bind(...args)
    .all();
  return attachItems(db, results);
}

async function attachItems(db, orders) {
  if (!orders.length) return orders;
  const ids = orders.map((o) => o.id);
  const { results } = await db.prepare(`SELECT * FROM order_items WHERE order_id IN (${ids.map(() => "?").join(",")}) ORDER BY id`).bind(...ids).all();
  for (const o of orders) {
    const mine = results.filter((r) => r.order_id === o.id);
    o.items = mine.length ? mine : [{ product_id: o.product_id, name: o.product_name, price: o.price, qty: 1 }];
  }
  return orders;
}

export async function stats(db) {
  const [counts, month, stock, recent, todo] = await db.batch([
    db.prepare(`SELECT status, COUNT(*) AS n FROM orders GROUP BY status`),
    db.prepare(`SELECT COALESCE(SUM(price),0) AS revenue, COUNT(*) AS n FROM orders
                WHERE status = 'livrée' AND created_at >= date('now','start of month')`),
    db.prepare(`SELECT COUNT(*) AS products, COALESCE(SUM(CASE WHEN stock > 0 THEN 1 ELSE 0 END),0) AS in_stock,
                COALESCE(SUM(CASE WHEN stock > 0 THEN price * stock ELSE 0 END),0) AS stock_value FROM products WHERE active = 1`),
    db.prepare(`SELECT * FROM orders ORDER BY id DESC LIMIT 5`),
    db.prepare(`SELECT
      (SELECT COUNT(*) FROM reviews WHERE status = 'pending') AS reviews,
      (SELECT COUNT(*) FROM sell_requests WHERE status = 'new') AS buyins,
      (SELECT COUNT(*) FROM stock_alerts a JOIN products p ON p.id = a.product_id WHERE a.notified_at IS NULL) AS alerts,
      (SELECT COUNT(*) FROM stock_alerts a JOIN products p ON p.id = a.product_id WHERE a.notified_at IS NULL AND p.stock > 0) AS alerts_ready,
      (SELECT COUNT(*) FROM products WHERE active = 1 AND stock = 0) AS sold_out`),
  ]);
  recent.results = await attachItems(db, recent.results);
  return {
    byStatus: Object.fromEntries(counts.results.map((r) => [r.status, r.n])),
    month: month.results[0],
    stock: stock.results[0],
    recent: recent.results,
    todo: todo.results[0],
  };
}

// Moves an order. `expect` (the status the screen showed) stops a double click or a second person from applying
// a move twice; `who` and `reason` go to the order's timeline. Stock follows: cancelling or a parcel coming back
// puts the items back; re-opening a cancelled order takes them again, refused if a unit was sold in between.
// Today page: what needs someone now, the order pipeline, and sales with stated definitions.
// days = sales window. Cash collected counts only orders whose cash reached the shop (payment « reçu »).
export async function today(db, days = 30) {
  const d = Math.max(1, Math.min(366, +days || 30));
  const [byStatus, waiting, sales, perDay, placed, cancelled, lowStock, usedNoPhotos, notInspected, alerts, buyins, reviews, recent, delivered7] = await db.batch([
    db.prepare(`SELECT status, COUNT(*) AS n FROM orders GROUP BY status`),
    db.prepare(`SELECT ref, created_at FROM orders WHERE status = 'nouvelle' ORDER BY id LIMIT 5`),
    db.prepare(`SELECT COALESCE(SUM(COALESCE(total, price)),0) AS cash, COUNT(*) AS n FROM orders WHERE payment_status = 'reçu' AND cash_received_at >= datetime('now', ?)`).bind(`-${d} days`),
    db.prepare(`SELECT date(cash_received_at) AS day, COALESCE(SUM(COALESCE(total, price)),0) AS cash FROM orders WHERE payment_status = 'reçu' AND cash_received_at >= datetime('now', '-30 days') GROUP BY day ORDER BY day`),
    db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE created_at >= datetime('now', ?)`).bind(`-${d} days`),
    db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE status = 'annulée' AND created_at >= datetime('now', ?)`).bind(`-${d} days`),
    db.prepare(`SELECT id, brand, name, stock FROM products WHERE active = 1 AND archived_at IS NULL AND condition != 'occasion' AND stock <= 2 ORDER BY stock, name LIMIT 8`),
    db.prepare(`SELECT COUNT(*) AS n FROM products p WHERE p.archived_at IS NULL AND p.condition = 'occasion' AND p.stock > 0 AND (p.demo = 1 OR (SELECT COUNT(*) FROM images i WHERE i.product_id = p.id AND (i.credit IS NULL OR i.credit = '')) = 0)`),
    db.prepare(`SELECT COUNT(*) AS n FROM products WHERE archived_at IS NULL AND condition = 'occasion' AND stock > 0 AND (inspection IS NULL OR inspection = '')`),
    db.prepare(`SELECT COUNT(*) AS n FROM stock_alerts a JOIN products p ON p.id = a.product_id WHERE a.notified_at IS NULL AND p.stock > 0`),
    db.prepare(`SELECT COUNT(*) AS n FROM sell_requests WHERE status = 'new'`),
    db.prepare(`SELECT COUNT(*) AS n FROM reviews WHERE status = 'pending'`),
    db.prepare(`SELECT created_at, user_email, action, detail FROM audit_log ORDER BY id DESC LIMIT 8`),
    db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE status = 'livrée' AND id IN (SELECT order_id FROM order_events WHERE to_status = 'livrée' AND created_at >= datetime('now','-7 days'))`),
  ]);
  const first = (r) => r.results[0] || {};
  return {
    byStatus: Object.fromEntries(byStatus.results.map((r) => [r.status, r.n])),
    waiting: waiting.results,
    days: d,
    sales: { cash: first(sales).cash, delivered: first(sales).n, placed: first(placed).n, cancelled: first(cancelled).n },
    perDay: perDay.results,
    lowStock: lowStock.results,
    usedNoPhotos: first(usedNoPhotos).n,
    notInspected: first(notInspected).n,
    alerts: first(alerts).n,
    buyins: first(buyins).n,
    reviews: first(reviews).n,
    recent: recent.results,
    delivered7: first(delivered7).n,
  };
}

export async function setOrderStatus(db, id, status, { expect = null, reason = "", who = "" } = {}) {
  if (!ORDER_STATUSES.includes(status)) throw new Error("Unknown status");
  const order = await db.prepare(`SELECT * FROM orders WHERE id = ?`).bind(id).first();
  if (!order) throw new Error("Order not found");
  if (expect && expect !== order.status)
    throw Object.assign(new Error(`This order is already « ${order.status} » (someone changed it). Reload to see it.`), { status: 409 });
  if (status === order.status) return;
  if (!(ORDER_MOVES[order.status] || []).includes(status))
    throw Object.assign(new Error(`An order can't go from « ${order.status} » to « ${status} ».`), { status: 409 });
  const items = await orderItems(db, order);
  const reopening = order.status === "annulée";
  const giveBack = status === "annulée" || status === "retournée";
  if (reopening) {
    for (const it of items) {
      if (!it.product_id) continue;
      const p = await db.prepare(`SELECT stock FROM products WHERE id = ?`).bind(it.product_id).first();
      if (!p || p.stock < it.qty)
        throw Object.assign(new Error(`Can't reopen this order: "${it.name}" is no longer in stock (it was sold again after the cancellation).`), { status: 409 });
    }
  }
  // The status only changes if it is still what we read (two people moving the same order at once).
  const stmts = [db.prepare(`UPDATE orders SET status = ? WHERE id = ? AND status = ?`).bind(status, id, order.status), db.prepare(`INSERT INTO guard (x) SELECT NULL WHERE changes() = 0`)];
  for (const it of items) {
    if (!it.product_id) continue;
    if (giveBack) {
      stmts.push(db.prepare(`UPDATE products SET stock = stock + ? WHERE id = ?`).bind(it.qty, it.product_id));
      stmts.push(db.prepare(`INSERT INTO stock_moves (product_id, change, reason, ref, user_email) VALUES (?, ?, ?, ?, ?)`).bind(it.product_id, it.qty, status === "annulée" ? "cancelled" : "returned", order.ref, who || null));
    }
    if (reopening) {
      // Same guard as checkout: if the stock ran out in between, the whole batch fails and nothing changes.
      stmts.push(db.prepare(`UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?`).bind(it.qty, it.product_id, it.qty));
      stmts.push(db.prepare(`INSERT INTO guard (x) SELECT NULL WHERE changes() = 0`));
      stmts.push(db.prepare(`INSERT INTO stock_moves (product_id, change, reason, ref, user_email) VALUES (?, ?, 'reopened', ?, ?)`).bind(it.product_id, -it.qty, order.ref, who || null));
    }
  }
  stmts.push(db.prepare(`INSERT INTO order_events (order_id, kind, from_status, to_status, note, user_email) VALUES (?, 'status', ?, ?, ?, ?)`).bind(id, order.status, status, String(reason || "").slice(0, 300) || null, who || null));
  // A delivered order gets a private link the customer can use to leave a review.
  if (status === "livrée" && !order.review_token)
    stmts.push(db.prepare(`UPDATE orders SET review_token = ? WHERE id = ?`).bind(reviewToken(), id));
  try {
    await db.batch(stmts);
  } catch (e) {
    if (/NOT NULL|constraint/i.test(String(e.message || e)))
      throw Object.assign(new Error(reopening ? "Can't reopen this order: an item went out of stock while saving. Nothing was changed." : "This order changed while saving. Reload to see it; nothing was changed."), { status: 409 });
    throw e;
  }
  await bump(db);
}

// Cash on delivery: pending → collected by the courier → received by the shop. Only for a delivered order.
export async function setPayment(db, id, payment, who = "") {
  if (!PAYMENT_STATUSES.includes(payment)) throw new Error("Unknown payment status");
  const order = await db.prepare(`SELECT * FROM orders WHERE id = ?`).bind(id).first();
  if (!order) throw new Error("Order not found");
  if (payment !== "attente" && order.status !== "livrée") throw Object.assign(new Error("Record the cash once the order is delivered."), { status: 409 });
  if ((order.payment_status || "attente") === payment) return;
  await db.batch([
    db.prepare(`UPDATE orders SET payment_status = ?, cash_received_at = CASE WHEN ? = 'reçu' THEN datetime('now') ELSE NULL END WHERE id = ?`).bind(payment, payment, id),
    db.prepare(`INSERT INTO order_events (order_id, kind, from_status, to_status, user_email) VALUES (?, 'payment', ?, ?, ?)`).bind(id, order.payment_status || "attente", payment, who || null),
  ]);
}

// A call, an internal note, or the courier and tracking number.
export async function addOrderEvent(db, id, kind, note, who = "") {
  if (!["note", "call"].includes(kind)) throw new Error("Unknown event");
  const text = String(note || "").trim().slice(0, 500);
  if (!text) throw new Error("Write something first");
  await db.prepare(`INSERT INTO order_events (order_id, kind, note, user_email) VALUES (?, ?, ?, ?)`).bind(id, kind, text, who || null).run();
}
export async function setDelivery(db, id, { courier = "", tracking = "" }, who = "") {
  const c = String(courier || "").trim().slice(0, 60), t = String(tracking || "").trim().slice(0, 80);
  await db.batch([
    db.prepare(`UPDATE orders SET courier = ?, tracking = ? WHERE id = ?`).bind(c || null, t || null, id),
    db.prepare(`INSERT INTO order_events (order_id, kind, note, user_email) VALUES (?, 'delivery', ?, ?)`).bind(id, [c && `Courier: ${c}`, t && `Tracking: ${t}`].filter(Boolean).join(" · ") || "Courier cleared", who || null),
  ]);
}
export async function orderDetail(db, id) {
  const o = await db.prepare(`SELECT * FROM orders WHERE id = ?`).bind(id).first();
  if (!o) return null;
  const [items, events] = await Promise.all([
    orderItems(db, o),
    db.prepare(`SELECT * FROM order_events WHERE order_id = ? ORDER BY id`).bind(id).all(),
  ]);
  o.items = items;
  o.events = events.results;
  // Same phone, other orders: a double order, or a customer with history.
  const digits = String(o.phone || "").replace(/\D/g, "").replace(/^212/, "0");
  const { results } = await db.prepare(`SELECT id, ref, status, total, price, created_at FROM orders WHERE id != ? AND replace(replace(replace(replace(phone,' ',''),'.',''),'-',''),'+212','0') IN (?, ?) ORDER BY id DESC LIMIT 10`).bind(id, digits, "212" + digits.slice(1)).all();
  o.others = results;
  return o;
}

// ---------- Used units (Operations, phase 2) ----------
// One product row per physical unit (condition « occasion », stock 1, TM-U reference) plus its intake record.
const UNIT_COLS = `p.*, (SELECT COUNT(*) FROM images i WHERE i.product_id = p.id AND (i.credit IS NULL OR i.credit = '')) AS own_photos,
  (SELECT id FROM images i WHERE i.product_id = p.id ORDER BY position LIMIT 1) AS cover,
  (SELECT COUNT(*) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND o.status IN ('nouvelle','confirmée','expédiée','échec')) AS open_orders,
  (SELECT o.ref FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND o.status = 'livrée' ORDER BY o.id DESC LIMIT 1) AS sold_ref,
  (SELECT COALESCE((SELECT MAX(e.created_at) FROM order_events e WHERE e.order_id = o.id AND e.to_status = 'livrée'), o.created_at) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND o.status = 'livrée' ORDER BY o.id DESC LIMIT 1) AS delivered_at`;
function unitOut(p, warrantyMonths = 12) {
  p.ref = invRef(p);
  p.stage = unitStage(p, p.own_photos);
  p.problems = publishProblems(p, p.own_photos);
  p.insp = inspectionStatus(p);
  if (p.delivered_at) {
    const d = new Date(p.delivered_at.replace(" ", "T") + "Z");
    d.setUTCMonth(d.getUTCMonth() + warrantyMonths);
    p.warranty_until = d.toISOString().slice(0, 10);
  }
  return p;
}
export async function listUnits(db, warrantyMonths) {
  const { results } = await db.prepare(`SELECT ${UNIT_COLS} FROM products p WHERE p.condition = 'occasion' AND p.archived_at IS NULL ORDER BY p.id DESC LIMIT 500`).all();
  return results.map((p) => unitOut(p, warrantyMonths));
}
export async function getUnit(db, id, warrantyMonths) {
  const p = await db.prepare(`SELECT ${UNIT_COLS} FROM products p WHERE p.id = ? AND p.condition = 'occasion'`).bind(id).first();
  if (!p) return null;
  const [imgs, orders, buyin] = await Promise.all([
    db.prepare(`SELECT id, credit FROM images WHERE product_id = ? ORDER BY position`).bind(id).all(),
    db.prepare(`SELECT o.id, o.ref, o.status, o.customer_name, o.city, o.created_at FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.product_id = ? ORDER BY o.id DESC`).bind(id).all(),
    p.buyin_id ? db.prepare(`SELECT * FROM sell_requests WHERE id = ?`).bind(p.buyin_id).first() : null,
  ]);
  p.images = imgs.results;
  p.orders = orders.results;
  p.buyin = buyin;
  return unitOut(p, warrantyMonths);
}
// Intake: the unit gets its record and TM-U reference now; it stays off the store until published.
export async function intakeUnit(db, input) {
  const name = String(input.name || "").trim().slice(0, 120);
  if (!name) throw new Error("Say what the unit is (model)");
  if (!FAMILIES[input.category]) throw new Error("Choose a category");
  const price = Math.round(+input.price || 0);
  if (!(price > 0)) throw new Error("Give an asking price (you can change it later)");
  const brand = String(input.brand || "").trim().slice(0, 40);
  const slug = await uniqueSlug(db, slugify(`${brand} ${name} occasion`));
  const int = (v) => (v === "" || v == null || isNaN(+v) ? null : Math.max(0, Math.round(+v)));
  const date = /^\d{4}-\d{2}-\d{2}$/.test(input.acquired_at || "") ? input.acquired_at : new Date().toISOString().slice(0, 10);
  const row = await db.prepare(`INSERT INTO products (slug, name, brand, category, condition, price, description, stock, active, serial, source, buyin_id, acquired_at, cost, accessories, notes, shutter_count, updated_at, version)
      VALUES (?, ?, ?, ?, 'occasion', ?, '', 1, 0, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), 0) RETURNING id`)
    .bind(slug, name, brand, input.category, price, String(input.serial || "").trim().slice(0, 80) || null, String(input.source || "").trim().slice(0, 40) || null,
      int(input.buyin_id), date, int(input.cost), String(input.accessories || "").trim().slice(0, 300) || null, String(input.note || "").trim().slice(0, 600) || null, int(input.shutter_count)).first();
  await db.prepare(`INSERT INTO stock_moves (product_id, change, reason, note) VALUES (?, 1, 'received', 'Used unit taken in')`).bind(row.id).run();
  if (input.buyin_id) await db.prepare(`UPDATE sell_requests SET status = 'bought' WHERE id = ?`).bind(+input.buyin_id).run();
  await bump(db);
  return row.id;
}
// Partial update from the unit page: only the fields sent change. The inspection is validated as in the editor.
export async function updateUnit(db, id, input) {
  const cur = await db.prepare(`SELECT * FROM products WHERE id = ? AND condition = 'occasion'`).bind(id).first();
  if (!cur) throw Object.assign(new Error("Unit not found"), { status: 404 });
  if (input.version != null && +input.version !== (cur.version || 0))
    throw Object.assign(new Error("Someone else saved this unit while you were editing it. Reload to see their change."), { status: 409 });
  const int = (v) => (v === "" || v == null || isNaN(+v) ? null : Math.max(0, Math.round(+v)));
  const txt = (v, n) => String(v ?? "").trim().slice(0, n) || null;
  const set = {};
  if ("serial" in input) set.serial = txt(input.serial, 80);
  if ("source" in input) set.source = txt(input.source, 40);
  if ("acquired_at" in input) set.acquired_at = /^\d{4}-\d{2}-\d{2}$/.test(input.acquired_at || "") ? input.acquired_at : null;
  if ("cost" in input) set.cost = int(input.cost);
  if ("accessories" in input) set.accessories = txt(input.accessories, 300);
  if ("grade" in input) { if (input.grade && !GRADES[input.grade]) throw new Error("Unknown grade"); set.grade = input.grade || null; }
  if ("grade_reason" in input) set.grade_reason = txt(input.grade_reason, 300);
  if ("price" in input) { const v = int(input.price); if (!(v > 0)) throw new Error("Price is required"); set.price = v; }
  if ("new_price" in input) set.new_price = int(input.new_price);
  if ("shutter_count" in input) set.shutter_count = int(input.shutter_count);
  if ("notes" in input) set.notes = txt(input.notes, 600);
  if ("repair" in input) set.unit_status = input.repair ? "repair" : null;
  if ("inspection" in input) set.inspection = cleanInspection(input.inspection, cur.category, "occasion");
  const keys = Object.keys(set);
  if (!keys.length) return;
  await db.prepare(`UPDATE products SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = datetime('now'), version = COALESCE(version, 0) + 1 WHERE id = ?`).bind(...keys.map((k) => set[k]), id).run();
  // A unit marked « needs repair » leaves the store.
  if (set.unit_status === "repair") await db.prepare(`UPDATE products SET active = 0 WHERE id = ?`).bind(id).run();
  await bump(db);
}
// Publish (or take off the store). Publishing is refused while anything in publishProblems is open.
export async function publishUnit(db, id, on) {
  const p = await db.prepare(`SELECT ${UNIT_COLS} FROM products p WHERE p.id = ? AND p.condition = 'occasion'`).bind(id).first();
  if (!p) throw Object.assign(new Error("Unit not found"), { status: 404 });
  if (on) {
    if (p.stock <= 0) throw Object.assign(new Error("This unit is sold."), { status: 409 });
    const problems = publishProblems(p, p.own_photos);
    if (problems.length) throw Object.assign(new Error(`Not yet: ${problems.join(" · ")}.`), { status: 409 });
  }
  await db.prepare(`UPDATE products SET active = ?, updated_at = datetime('now'), version = COALESCE(version, 0) + 1 WHERE id = ?`).bind(on ? 1 : 0, id).run();
  await bump(db);
}

// ---------- Stock ----------
// Every stock change has a reason and a row in stock_moves. Stock can't go below zero.
export const STOCK_REASONS = { received: "Received", correction: "Count correction", damaged: "Damaged or lost", return: "Back to stock" };
export async function adjustStock(db, id, change, reason, note = "", who = "") {
  change = Math.trunc(+change);
  if (!change) throw new Error("Enter a change, e.g. +5 or -1");
  if (!STOCK_REASONS[reason]) throw new Error("Choose a reason");
  const p = await db.prepare(`SELECT stock FROM products WHERE id = ?`).bind(id).first();
  if (!p) throw new Error("Product not found");
  try {
    await db.batch([
      db.prepare(`UPDATE products SET stock = stock + ?, updated_at = datetime('now'), version = COALESCE(version, 0) + 1,
        restocked_at = CASE WHEN stock <= 0 AND stock + ? > 0 THEN datetime('now') ELSE restocked_at END WHERE id = ? AND stock + ? >= 0`).bind(change, change, id, change),
      db.prepare(`INSERT INTO guard (x) SELECT NULL WHERE changes() = 0`),
      db.prepare(`INSERT INTO stock_moves (product_id, change, reason, note, user_email) VALUES (?, ?, ?, ?, ?)`).bind(id, change, reason, String(note || "").slice(0, 200) || null, who || null),
    ]);
  } catch (e) {
    if (/NOT NULL|constraint/i.test(String(e.message || e))) throw Object.assign(new Error(`Stock can't go below zero (${p.stock} available).`), { status: 409 });
    throw e;
  }
  await bump(db);
  return db.prepare(`SELECT stock FROM products WHERE id = ?`).bind(id).first();
}
export async function stockView(db) {
  const { results } = await db.prepare(`SELECT p.id, p.name, p.brand, p.condition, p.category, p.stock, p.active, p.price, p.archived_at,
      (SELECT COALESCE(SUM(oi.qty), 0) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND o.status IN ('nouvelle','confirmée','expédiée','échec')) AS in_orders,
      (SELECT COUNT(*) FROM stock_alerts a WHERE a.product_id = p.id AND a.notified_at IS NULL) AS waiting
    FROM products p WHERE p.archived_at IS NULL ORDER BY p.active DESC, p.stock ASC, p.name`).all();
  return results;
}
export async function stockMoves(db, productId = 0, limit = 100) {
  const { results } = await db.prepare(`SELECT m.*, p.name, p.brand FROM stock_moves m LEFT JOIN products p ON p.id = m.product_id ${productId ? "WHERE m.product_id = ?" : ""} ORDER BY m.id DESC LIMIT ?`)
    .bind(...(productId ? [productId, limit] : [limit])).all();
  return results;
}

function reviewToken() {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// ---------- Reviews ----------
export async function orderByReviewToken(db, token) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  return db.prepare(`SELECT * FROM orders WHERE review_token = ? AND status = 'livrée'`).bind(token).first();
}

export async function reviewForOrder(db, orderId) {
  return db.prepare(`SELECT * FROM reviews WHERE order_id = ?`).bind(orderId).first();
}

export async function createReview(db, order, { rating, text, name, photo = null, photoMime = null }) {
  rating = Math.round(+rating);
  if (!(rating >= 1 && rating <= 5)) throw new Error("Choisissez une note de 1 à 5 étoiles.");
  text = String(text || "").trim().slice(0, 1000);
  name = String(name || "").trim().slice(0, 40) || order.customer_name.split(" ")[0];
  await db
    .prepare(`INSERT INTO reviews (order_id, rating, text, name, city, photo, photo_mime) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(order.id, rating, text, name, order.city, photo, photoMime)
    .run();
}

const REVIEW_COLS = `r.id, r.rating, r.text, r.name, r.city, r.status, r.created_at, o.ref, o.product_name, (r.photo IS NOT NULL) AS has_photo`;

// Approved reviews that come with a customer photo, for the homepage "Clients satisfaits" wall.
export async function photoReviews(db, limit = 8) {
  return (await db.prepare(`SELECT ${REVIEW_COLS} FROM reviews r JOIN orders o ON o.id = r.order_id WHERE r.status = 'approved' AND r.photo IS NOT NULL ORDER BY r.id DESC LIMIT ?`).bind(limit).all()).results;
}
// Photo of a review: public only once approved (admins can see pending ones).
export async function reviewPhoto(db, id, { any = false } = {}) {
  return db.prepare(`SELECT photo, photo_mime FROM reviews WHERE id = ? AND photo IS NOT NULL ${any ? "" : "AND status = 'approved'"}`).bind(id).first();
}

export async function approvedReviews(db, { productId, limit = 20 } = {}) {
  const sql = productId
    ? `SELECT ${REVIEW_COLS} FROM reviews r JOIN orders o ON o.id = r.order_id WHERE r.status = 'approved'
       AND (EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = r.order_id AND oi.product_id = ?) OR o.product_id = ?)
       ORDER BY r.id DESC LIMIT ?`
    : `SELECT ${REVIEW_COLS} FROM reviews r JOIN orders o ON o.id = r.order_id WHERE r.status = 'approved' ORDER BY r.id DESC LIMIT ?`;
  const stmt = productId ? db.prepare(sql).bind(productId, productId, limit) : db.prepare(sql).bind(limit);
  return (await stmt.all()).results;
}

export async function reviewSummary(db, productId) {
  const sql = productId
    ? `SELECT COUNT(*) AS n, AVG(r.rating) AS avg FROM reviews r JOIN orders o ON o.id = r.order_id WHERE r.status = 'approved'
       AND (EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = r.order_id AND oi.product_id = ?) OR o.product_id = ?)`
    : `SELECT COUNT(*) AS n, AVG(rating) AS avg FROM reviews WHERE status = 'approved'`;
  const row = await (productId ? db.prepare(sql).bind(productId, productId) : db.prepare(sql)).first();
  return { count: row.n, avg: row.avg ? Math.round(row.avg * 10) / 10 : null };
}

export async function listReviews(db, status) {
  const { results } = await db
    .prepare(`SELECT ${REVIEW_COLS} FROM reviews r JOIN orders o ON o.id = r.order_id ${status ? "WHERE r.status = ?" : ""} ORDER BY r.id DESC LIMIT 200`)
    .bind(...(status ? [status] : []))
    .all();
  return results;
}

export async function setReviewStatus(db, id, status) {
  if (!["pending", "approved", "hidden"].includes(status)) throw new Error("Unknown review status");
  const r = await db.prepare(`UPDATE reviews SET status = ? WHERE id = ?`).bind(status, id).run();
  if (!r.meta.changes) throw new Error("Review not found");
}

// ---------- Settings (delivery fees etc.) ----------
export async function getSettings(db) {
  const { results } = await db.prepare(`SELECT key, value FROM settings`).all();
  return Object.fromEntries(results.map((r) => [r.key, r.value]));
}

export async function saveSettings(db, values) {
  const stmts = Object.entries(values).map(([k, v]) =>
    v === null || v === "" ? db.prepare(`DELETE FROM settings WHERE key = ?`).bind(k) : db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(k, String(v))
  );
  if (stmts.length) await db.batch(stmts);
  await bump(db);
}

const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");

// Delivery rules from settings: { default: 35|null, freeOver: 3000|null, cities: [{ city, fee }] }
export function deliveryRules(settings) {
  const int = (v) => (v === undefined || v === null || v === "" || isNaN(+v) ? null : Math.max(0, Math.round(+v)));
  const cities = String(settings.delivery_cities || "")
    .split("\n")
    .map((l) => l.split(/[=:]/))
    .filter((p) => p.length === 2 && p[0].trim() && int(p[1]) !== null)
    .map(([c, f]) => ({ city: c.trim(), key: norm(c), fee: int(f) }));
  return { default: int(settings.delivery_default), freeOver: int(settings.delivery_free_over), cities };
}

// Returns the fee in DH, 0 if free, or null if unknown (fee then given on the confirmation call).
export function deliveryFee(rules, city, subtotal) {
  if (rules.freeOver !== null && subtotal >= rules.freeOver) return 0;
  const match = rules.cities.find((c) => c.key === norm(city));
  if (match) return match.fee;
  return rules.default;
}

// ---------- Order tracking ----------
export async function trackOrder(db, ref, phone) {
  const o = await getOrder(db, String(ref || "").trim().toUpperCase());
  if (!o) return null;
  // Same number however it was typed (06…, +212…, 00212…); orders entered by staff in another format still match on digits.
  const digits = (p) => String(p).replace(/\D/g, "").replace(/^(00)?212/, "0");
  if (!samePhone(o.phone, phone) && !(digits(phone).length >= 9 && digits(o.phone) === digits(phone))) return null;
  o.items = await orderItems(db, o);
  // Only the status changes and their dates (never staff notes or who did it).
  o.events = (await db.prepare(`SELECT to_status, MAX(created_at) AS created_at FROM order_events WHERE order_id = ? AND to_status IS NOT NULL GROUP BY to_status`).bind(o.id).all()).results;
  return o;
}

// ---------- Sell requests ("Vendez votre matériel") ----------
export const SELL_STATUSES = ["new", "contacted", "bought", "declined"];

export async function createSellRequest(db, f) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let ref = "VR-";
  for (const b of crypto.getRandomValues(new Uint8Array(5))) ref += chars[b % chars.length];
  const int = (v) => (v === "" || v == null || isNaN(+v) ? null : Math.max(0, Math.round(+v)));
  await db
    .prepare(
      `INSERT INTO sell_requests (ref, name, phone, city, category, model, shutter_count, condition, accessories, asking_price, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(ref, f.name, f.phone, f.city, CATEGORIES[f.category] ? f.category : "boitier", f.model, int(f.shutter_count), f.condition, f.accessories, int(f.asking_price), f.note)
    .run();
  return ref;
}

export async function listSellRequests(db, status) {
  const { results } = await db
    .prepare(`SELECT * FROM sell_requests ${status ? "WHERE status = ?" : ""} ORDER BY id DESC LIMIT 200`)
    .bind(...(status ? [status] : []))
    .all();
  return results;
}

export async function setSellStatus(db, id, status) {
  if (!SELL_STATUSES.includes(status)) throw new Error("Unknown status");
  const r = await db.prepare(`UPDATE sell_requests SET status = ? WHERE id = ?`).bind(status, id).run();
  if (!r.meta.changes) throw new Error("Request not found");
}

// Import a credited photo: replaces uncredited (illustration) images, keeps other credited photos.
export async function addCreditedImage(db, productId, img) {
  const { results } = await db.prepare(`SELECT id, credit FROM images WHERE product_id = ? ORDER BY position`).bind(productId).all();
  const keep = results.filter((r) => r.credit);
  const stmts = results.filter((r) => !r.credit).map((r) => db.prepare(`DELETE FROM images WHERE id = ?`).bind(r.id));
  stmts.push(
    db.prepare(`INSERT INTO images (product_id, position, mime, data, thumb, mid, credit, credit_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(productId, keep.length, img.mime, img.data, img.thumb, img.mid || null, img.credit, img.credit_url)
  );
  await db.batch(stmts);
  await bump(db);
}

// ---------- "Prévenez-moi" back-in-stock alerts ----------
export async function addStockAlert(db, productId, name, phone) {
  const dup = await db.prepare(`SELECT id, phone FROM stock_alerts WHERE product_id = ? AND notified_at IS NULL`).bind(productId).all();
  if (dup.results.some((r) => samePhone(r.phone, phone))) return false;
  await db.prepare(`INSERT INTO stock_alerts (product_id, name, phone) VALUES (?, ?, ?)`).bind(productId, name, phone).run();
  return true;
}

export async function listStockAlerts(db, productId) {
  const { results } = await db
    .prepare(`SELECT a.*, p.name AS product_name, p.slug FROM stock_alerts a JOIN products p ON p.id = a.product_id
              ${productId ? "WHERE a.product_id = ?" : "WHERE a.notified_at IS NULL"} ORDER BY a.notified_at IS NOT NULL, a.id DESC LIMIT 200`)
    .bind(...(productId ? [productId] : []))
    .all();
  return results;
}

export async function markAlertNotified(db, id) {
  await db.prepare(`UPDATE stock_alerts SET notified_at = datetime('now') WHERE id = ?`).bind(id).run();
}

// ---------- "Complétez votre kit": add-ons that fit this product ----------
const MOUNTS = { sony: ["sony e", "sony fe", "monture e"], canon: ["canon rf", "canon ef", "monture rf", "monture ef"], nikon: ["nikon z", "monture z"], fujifilm: ["fujifilm x", "fuji x", "monture x"] };
const ADDON = /batterie|chargeur|carte|sd\b|sac|trepied|tr\u00e9pied|micro|stabilisateur|gimbal|led|lumi|filtre|flash|grip|courroie|sangle/i;
const low = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const code = (x) => low(x).replace(/\b(i{1,3}|iv|vi?)\b/g, (r) => ({ i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6" })[r]).replace(/[^a-z0-9]/g, "");

function textCodes(t) {
  // single words and pairs of words, squashed: "A7 IV" -> "a74", "Z6 II" -> "z62"
  const w = low(t).split(/[^a-z0-9]+/).filter(Boolean);
  const out = new Set();
  w.forEach((x, i) => { out.add(code(x)); if (w[i + 1]) out.add(code(x + " " + w[i + 1])); });
  return out;
}

// Lens mount of a camera body or lens: "rf", "ef", "z", "f", "e", "x" (null if unknown / not applicable).
export function mountOf(x) {
  const b = low(x.brand), n = low(x.name), d = low(x.description);
  if (x.category === "boitier") {
    if (b === "canon") return /\beos r\d|\beos r\b|\br\d{1,2}\b|\br10\b|\brp\b/.test(n) ? "rf" : "ef";
    if (b === "nikon") return /\bz ?\d|\bzf|\bzfc|\bz30/.test(n) ? "z" : "f";
    if (b === "sony") return "e";
    if (b === "fujifilm") return "x";
    return null;
  }
  if (x.category === "objectif") {
    if (/\brf\b/.test(n)) return "rf";
    if (/\bef(-s|-m)?\b/.test(n)) return "ef";
    if (b === "sony" || /\bfe\b/.test(n)) return "e";
    if (b === "nikon") return /\bz\b|nikkor z/.test(n) ? "z" : "f";
    if (b === "fujifilm" || /\bxf\b/.test(n)) return "x";
    if (/monture (sony )?e\b|sony e\b/.test(d)) return "e";
    if (/monture (canon )?rf|canon rf/.test(d)) return "rf";
    if (/monture (canon )?ef|canon ef/.test(d)) return "ef";
    if (/monture (nikon )?z|nikon z/.test(d)) return "z";
    if (/monture (fujifilm |fuji )?x\b|fujifilm x|fuji x/.test(d)) return "x";
  }
  return null;
}

export async function kitSuggestions(db, p, limit = 4) {
  if (!["boitier", "objectif"].includes(p.category)) return [];
  const { results } = await db.prepare(`SELECT ${PRODUCT_COLS} FROM products p WHERE p.active = 1 AND p.stock > 0 AND p.id != ?`).bind(p.id).all();
  const brand = low(p.brand);
  const cameraBrands = new Set(Object.keys(MOUNTS));
  const model = code(p.name.replace(/\(.*?\)|\+.*$/g, "")); // "A7 IV (boîtier nu)" -> "a74", "EOS 2000D + 18-55mm" -> "eos2000d"
  const modelShort = code(p.name.replace(/\(.*?\)|\+.*$/g, "").replace(/^eos\s+/i, ""));
  const scored = [];
  for (const c of results) {
    const cb = low(c.brand);
    const text = `${c.name} ${c.description || ""}`;
    const t = low(text);
    const mountsHere = Object.entries(MOUNTS).filter(([, m]) => m.some((k) => t.includes(k))).map(([b]) => b);
    // Lenses and bodies must share the same mount (an RF lens does not fit an EF DSLR like the 2000D).
    const pm = mountOf(p), cm = mountOf(c);
    const lensBody = (p.category === "boitier" && c.category === "objectif") || (p.category === "objectif" && c.category === "boitier");
    if (lensBody && (!pm || !cm || pm !== cm)) continue;
    // Otherwise never suggest accessories made for another camera system.
    if (!lensBody && cameraBrands.has(cb) && cb !== brand && !["audio", "eclairage", "support"].includes(c.category)) continue;
    if (!lensBody && mountsHere.length && !mountsHere.includes(brand)) continue;
    let score = 0;
    const codes = textCodes(text);
    if (model.length >= 2 && (codes.has(model) || codes.has(modelShort))) score += 12; // battery "compatible A7 IV"
    if (lensBody && p.category === "boitier") score += 8; // compatible lens
    if (lensBody && p.category === "objectif") score += 7; // body this lens fits
    if (ADDON.test(c.name) && !cameraBrands.has(cb)) score += 5; // universal: card, bag, tripod, mic, light, gimbal
    if (ADDON.test(c.name) && cb === brand) score += 3;
    if (c.category === "boitier" && p.category === "boitier") score = 0;
    if (score > 0) scored.push({ c, score });
  }
  scored.sort((a, b) => b.score - a.score || a.c.price - b.c.price);
  return scored.slice(0, limit).map((s) => s.c);
}
