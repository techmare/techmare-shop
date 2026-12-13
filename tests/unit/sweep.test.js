// sweepExpired: old sign-in rows go, live ones stay.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { d1 } from "./d1-shim.js";
import { ensureSchema } from "../../src/db.js";
import { sweepExpired } from "../../src/auth.js";

test("expired sessions, codes, challenges and tokens are removed; live ones are kept", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const conn = d1(sqlite);
  await ensureSchema(conn);
  const ms = Date.now(), past = ms - 1000, future = ms + 3600_000, s = Math.floor(ms / 1000);
  sqlite.exec(`INSERT INTO users (id, email, name, role, pass_hash) VALUES (1, 'a@b.c', 'A', 'owner', 'x')`);
  sqlite.prepare(`INSERT INTO sessions (token_hash, user_id, csrf, expires_at) VALUES ('old', 1, 'c', ?), ('live', 1, 'c', ?)`).run(past, future);
  sqlite.prepare(`INSERT INTO login_challenges (token_hash, user_id, expires_at) VALUES ('old', 1, ?), ('live', 1, ?)`).run(past, future);
  sqlite.prepare(`INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, expires_at) VALUES ('old','c',1,'r','x',?), ('live','c',1,'r','x',?)`).run(past, future);
  // access expired but refresh still valid → kept; both expired → removed
  sqlite.prepare(`INSERT INTO oauth_tokens (token_hash, refresh_hash, client_id, user_id, expires_at, refresh_expires_at) VALUES ('t1','r1','c',1,?,?), ('t2','r2','c',1,?,?)`).run(past, future, past, past);
  sqlite.prepare(`INSERT INTO rate_limits (key, ts) VALUES ('k', ?), ('k', ?)`).run(s - 2 * 86400, s);

  await sweepExpired(conn);

  const keys = (sql) => sqlite.prepare(sql).all().map((r) => Object.values(r)[0]);
  assert.deepEqual(keys(`SELECT token_hash FROM sessions`), ["live"]);
  assert.deepEqual(keys(`SELECT token_hash FROM login_challenges`), ["live"]);
  assert.deepEqual(keys(`SELECT code_hash FROM oauth_codes`), ["live"]);
  assert.deepEqual(keys(`SELECT token_hash FROM oauth_tokens`), ["t1"]);
  assert.deepEqual(keys(`SELECT ts FROM rate_limits`), [s]);
});

test("a database error during the sweep is swallowed", async () => {
  const broken = { prepare: () => ({ bind: () => ({}) }), batch: async () => { throw new Error("boom"); } };
  const orig = console.error; console.error = () => {};
  try { await sweepExpired(broken); } finally { console.error = orig; }
});
