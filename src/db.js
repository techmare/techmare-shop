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
];

let ready = false;
export async function ensureSchema(db) {
  if (ready) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  ready = true;
}

export const CATEGORIES = {
  boitier: "Boîtiers",
  objectif: "Objectifs",
  video: "Vidéo",
  accessoire: "Accessoires",
};
export const CONDITIONS = { neuf: "Neuf", occasion: "Occasion" };
export const ORDER_STATUSES = ["nouvelle", "confirmée", "expédiée", "livrée", "annulée"];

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

const PRODUCT_COLS = `p.*, (SELECT id FROM images i WHERE i.product_id = p.id ORDER BY position LIMIT 1) AS cover`;

export async function listProducts(db, { cat, cond, q, all } = {}) {
  const where = [];
  const args = [];
  if (!all) where.push("p.active = 1");
  if (cat && CATEGORIES[cat]) { where.push("p.category = ?"); args.push(cat); }
  if (cond && CONDITIONS[cond]) { where.push("p.condition = ?"); args.push(cond); }
  if (q) { where.push("(p.name LIKE ? OR p.brand LIKE ?)"); args.push(`%${q}%`, `%${q}%`); }
  const sql = `SELECT ${PRODUCT_COLS} FROM products p ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY (p.stock > 0) DESC, p.created_at DESC LIMIT 200`;
  const { results } = await db.prepare(sql).bind(...args).all();
  return results;
}

export async function getProduct(db, { slug, id }) {
  const p = slug
    ? await db.prepare(`SELECT * FROM products WHERE slug = ?`).bind(slug).first()
    : await db.prepare(`SELECT * FROM products WHERE id = ?`).bind(id).first();
  if (!p) return null;
  const { results } = await db
    .prepare(`SELECT id FROM images WHERE product_id = ? ORDER BY position`)
    .bind(p.id)
    .all();
  p.images = results.map((r) => r.id);
  return p;
}

export async function getImage(db, id) {
  return db.prepare(`SELECT mime, data FROM images WHERE id = ?`).bind(id).first();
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
  };
  if (!p.name) throw new Error("Le nom est obligatoire");
  if (!p.price || p.price < 0) throw new Error("Le prix est obligatoire");
  return p;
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
      if (img.data.length > 1_500_000) throw new Error("Photo trop lourde");
      stmts.push(
        db.prepare(`INSERT INTO images (product_id, position, mime, data) VALUES (?, ?, ?, ?)`)
          .bind(productId, pos, img.mime || "image/webp", img.data)
      );
    }
  });
  if (stmts.length) await db.batch(stmts);
}

export async function createProduct(db, input) {
  const p = cleanProduct(input);
  const slug = await uniqueSlug(db, slugify(`${p.brand} ${p.name}`));
  const row = await db
    .prepare(
      `INSERT INTO products (slug, name, brand, category, condition, shutter_count, price, old_price, description, stock, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
    )
    .bind(slug, p.name, p.brand, p.category, p.condition, p.shutter_count, p.price, p.old_price, p.description, p.stock, p.active)
    .first();
  await saveImages(db, row.id, input.images);
  return getProduct(db, { id: row.id });
}

export async function updateProduct(db, id, input) {
  const p = cleanProduct(input);
  await db
    .prepare(
      `UPDATE products SET name=?, brand=?, category=?, condition=?, shutter_count=?, price=?, old_price=?, description=?, stock=?, active=? WHERE id=?`
    )
    .bind(p.name, p.brand, p.category, p.condition, p.shutter_count, p.price, p.old_price, p.description, p.stock, p.active, id)
    .run();
  await saveImages(db, id, input.images);
  return getProduct(db, { id });
}

export async function deleteProduct(db, id) {
  await db.batch([
    db.prepare(`DELETE FROM images WHERE product_id = ?`).bind(id),
    db.prepare(`DELETE FROM products WHERE id = ?`).bind(id),
  ]);
}

function makeRef() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (const b of crypto.getRandomValues(new Uint8Array(5))) s += chars[b % chars.length];
  return `TM-${s}`;
}

export async function createOrder(db, product, form) {
  const ref = makeRef();
  // Reserve the item: stock goes down now, comes back if the order is cancelled.
  const res = await db.batch([
    db.prepare(`UPDATE products SET stock = stock - 1 WHERE id = ? AND stock > 0`).bind(product.id),
    db
      .prepare(
        `INSERT INTO orders (ref, product_id, product_name, price, customer_name, phone, city, address, note)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() > 0`
      )
      .bind(ref, product.id, product.name, product.price, form.name, form.phone, form.city, form.address, form.note),
  ]);
  if (!res[1].meta.changes) return null; // sold out in the meantime
  return ref;
}

export async function getOrder(db, ref) {
  return db.prepare(`SELECT * FROM orders WHERE ref = ?`).bind(ref).first();
}

export async function listOrders(db) {
  const { results } = await db.prepare(`SELECT * FROM orders ORDER BY id DESC LIMIT 300`).all();
  return results;
}

export async function setOrderStatus(db, id, status) {
  if (!ORDER_STATUSES.includes(status)) throw new Error("Statut inconnu");
  const order = await db.prepare(`SELECT * FROM orders WHERE id = ?`).bind(id).first();
  if (!order) throw new Error("Commande introuvable");
  const stmts = [db.prepare(`UPDATE orders SET status = ? WHERE id = ?`).bind(status, id)];
  // Give the item back to stock when cancelling (and take it again if un-cancelled).
  if (status === "annulée" && order.status !== "annulée")
    stmts.push(db.prepare(`UPDATE products SET stock = stock + 1 WHERE id = ?`).bind(order.product_id));
  if (status !== "annulée" && order.status === "annulée")
    stmts.push(db.prepare(`UPDATE products SET stock = MAX(stock - 1, 0) WHERE id = ?`).bind(order.product_id));
  await db.batch(stmts);
}
