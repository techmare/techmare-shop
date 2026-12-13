// Checkout's database step (createOrder) on a real SQLite database: stock is reserved all-or-nothing,
// and a clash on the random order reference is retried instead of failing the order.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { d1 } from "./d1-shim.js";

let n = 0;
async function store() {
  const sqlite = new DatabaseSync(":memory:");
  const db = await import(`../../src/db.js?orders=${++n}`);
  const conn = d1(sqlite);
  await db.ensureSchema(conn);
  sqlite.exec(`INSERT INTO products (id, slug, name, price, stock) VALUES (1, 'a7-iv', 'A7 IV', 18500, 1), (2, 'np-fz100', 'NP-FZ100', 450, 5)`);
  const product = (id) => sqlite.prepare(`SELECT * FROM products WHERE id = ?`).get(id);
  return { sqlite, db, conn, product };
}
const form = { name: "Test", phone: "0612345678", city: "Casablanca", address: "Rue 1", note: "" };

test("an order reserves the stock of every item and records the total with delivery", async () => {
  const { sqlite, db, conn, product } = await store();
  const ref = await db.createOrder(conn, [{ product: product(1), qty: 1 }, { product: product(2), qty: 2 }], form, 40, "tok-aaaaaaaaaaaaaaaa");
  assert.match(ref, /^TM-[A-Z0-9]{5}$/);
  assert.equal(product(1).stock, 0);
  assert.equal(product(2).stock, 3);
  const o = sqlite.prepare(`SELECT * FROM orders WHERE ref = ?`).get(ref);
  assert.equal(o.total, 18500 + 900 + 40);
  assert.equal(sqlite.prepare(`SELECT COUNT(*) AS n FROM order_items WHERE order_id = ?`).get(o.id).n, 2);
});

test("if one item ran out, the whole order is refused and no stock moves", async () => {
  const { sqlite, db, conn, product } = await store();
  const a7 = product(1), bat = product(2);
  assert.ok(await db.createOrder(conn, [{ product: a7, qty: 1 }], form, 40));
  const second = await db.createOrder(conn, [{ product: bat, qty: 1 }, { product: a7, qty: 1 }], form, 40);
  assert.equal(second, null);
  assert.equal(product(2).stock, 5, "the battery was not taken");
  assert.equal(sqlite.prepare(`SELECT COUNT(*) AS n FROM orders`).get().n, 1);
});

test("a reference that is already taken is replaced by a new one, and the order goes through", async () => {
  const { sqlite, db, conn, product } = await store();
  sqlite.exec(`INSERT INTO orders (ref, customer_name) VALUES ('TM-AAAAA', 'Earlier')`);
  // The first reference drawn is TM-AAAAA (taken); later draws are random again.
  const real = crypto.getRandomValues.bind(crypto);
  let calls = 0;
  crypto.getRandomValues = (arr) => (calls++ === 0 && arr.length === 5 ? arr.fill(0) : real(arr));
  try {
    const ref = await db.createOrder(conn, [{ product: product(2), qty: 1 }], form, 40);
    assert.ok(ref && ref !== "TM-AAAAA", `got ${ref}`);
    assert.equal(product(2).stock, 4, "stock taken once, not twice");
    assert.equal(sqlite.prepare(`SELECT COUNT(*) AS n FROM stock_moves WHERE product_id = 2`).get().n, 1);
  } finally {
    crypto.getRandomValues = real;
  }
});

test("the same checkout form sent twice makes one order", async () => {
  const { sqlite, db, conn, product } = await store();
  const token = "same-form-token-123456";
  assert.ok(await db.createOrder(conn, [{ product: product(2), qty: 1 }], form, 40, token));
  assert.equal(await db.createOrder(conn, [{ product: product(2), qty: 1 }], form, 40, token), null);
  assert.equal(product(2).stock, 4);
  assert.equal(sqlite.prepare(`SELECT COUNT(*) AS n FROM orders`).get().n, 1);
});
