// Schema setup and its version flag, run on a real SQLite database (Node's built-in node:sqlite, no extra package).
// Each test imports db.js afresh, which is what a new Worker instance does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

// The few D1 calls db.js uses (prepare/bind/first/all/run, batch), on top of node:sqlite, counting round trips.
function d1(sqlite) {
  const calls = { n: 0 };
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a),
    first: async () => { calls.n++; return sqlite.prepare(sql).get(...args) ?? null; },
    all: async () => { calls.n++; return { results: sqlite.prepare(sql).all(...args) }; },
    run: async () => { calls.n++; sqlite.prepare(sql).run(...args); return { success: true }; },
    raw: (s) => sqlite.prepare(s.sql).run(...s.args),
  });
  return {
    calls,
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      calls.n++;
      sqlite.exec("BEGIN");
      try { for (const s of list) s.raw(s); sqlite.exec("COMMIT"); } catch (e) { sqlite.exec("ROLLBACK"); throw e; }
      return list.map(() => ({ success: true }));
    },
  };
}
let n = 0;
const freshInstance = () => import(`../../src/db.js?instance=${++n}`);
const columns = (sqlite, table) => sqlite.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().map((r) => r.name);

test("a brand-new database gets every table and column, and the version flag", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const db = await freshInstance();
  await db.ensureSchema(d1(sqlite));
  assert.ok(columns(sqlite, "products").includes("inspection"));
  assert.ok(columns(sqlite, "orders").includes("submit_token"));
  assert.equal(sqlite.prepare(`SELECT value FROM settings WHERE key = 'schema_v'`).get().value, String(db.SCHEMA_VERSION));
});

test("an up-to-date database costs a fresh instance one query", async () => {
  const sqlite = new DatabaseSync(":memory:");
  await (await freshInstance()).ensureSchema(d1(sqlite));
  const conn = d1(sqlite);
  await (await freshInstance()).ensureSchema(conn);
  assert.equal(conn.calls.n, 1);
});

test("requests arriving together on a fresh instance share one setup", async () => {
  const sqlite = new DatabaseSync(":memory:");
  await (await freshInstance()).ensureSchema(d1(sqlite));
  const conn = d1(sqlite);
  const db = await freshInstance();
  await Promise.all([db.ensureSchema(conn), db.ensureSchema(conn), db.ensureSchema(conn)]);
  assert.equal(conn.calls.n, 1);
});

test("an older database (no flag, missing columns) is upgraded, keeping its data", async () => {
  const sqlite = new DatabaseSync(":memory:");
  await (await freshInstance()).ensureSchema(d1(sqlite));
  sqlite.exec(`INSERT INTO products (slug, name, category, condition, price, stock) VALUES ('x', 'Old item', 'boitier', 'occasion', 1000, 1)`);
  // Make it look like the live database before this change: no flag, and the newest columns missing.
  sqlite.exec(`DELETE FROM settings WHERE key = 'schema_v'`);
  sqlite.exec(`ALTER TABLE products DROP COLUMN inspection`);
  sqlite.exec(`DROP INDEX idx_orders_token`);
  sqlite.exec(`ALTER TABLE orders DROP COLUMN submit_token`);
  await (await freshInstance()).ensureSchema(d1(sqlite));
  assert.ok(columns(sqlite, "products").includes("inspection"));
  assert.ok(columns(sqlite, "orders").includes("submit_token"));
  assert.equal(sqlite.prepare(`SELECT name FROM products WHERE slug = 'x'`).get().name, "Old item");
  assert.ok(sqlite.prepare(`SELECT value FROM settings WHERE key = 'schema_v'`).get());
});

test("a flag older than the code runs the setup again", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const db = await freshInstance();
  await db.ensureSchema(d1(sqlite));
  sqlite.exec(`UPDATE settings SET value = '0' WHERE key = 'schema_v'`);
  sqlite.exec(`ALTER TABLE products DROP COLUMN inspection`);
  const conn = d1(sqlite);
  await (await freshInstance()).ensureSchema(conn);
  assert.ok(conn.calls.n > 20);
  assert.ok(columns(sqlite, "products").includes("inspection"));
  assert.equal(sqlite.prepare(`SELECT value FROM settings WHERE key = 'schema_v'`).get().value, String(db.SCHEMA_VERSION));
});

test("two instances upgrading at the same moment don't trip over each other", async () => {
  const sqlite = new DatabaseSync(":memory:");
  await (await freshInstance()).ensureSchema(d1(sqlite));
  sqlite.exec(`DELETE FROM settings WHERE key = 'schema_v'`);
  sqlite.exec(`ALTER TABLE products DROP COLUMN inspection`);
  const [a, b] = [await freshInstance(), await freshInstance()];
  await Promise.all([a.ensureSchema(d1(sqlite)), b.ensureSchema(d1(sqlite))]);
  assert.ok(columns(sqlite, "products").includes("inspection"));
});
