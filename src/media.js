// Product photos: Cloudflare R2 when the PHOTOS bucket is connected, the database (D1) otherwise.
//
// Uploads are always written to D1 first (one transaction with the product, as before). When R2 is
// connected, they are then copied to R2 in the background (after each save, and with « Move photos
// to R2 » in Media) and their bytes removed from D1. The row stays in D1 with store = 'r2', so order,
// credits and links don't change, and a photo is served from wherever it is.
//
// R2 keys: img/<id>/full, img/<id>/t (480px square), img/<id>/m (800px).

import { bump, IMAGE_MIMES } from "./db.js";

const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const key = (id, v) => `img/${id}/${v}`;
export const r2On = (env) => !!(env.PHOTOS && typeof env.PHOTOS.put === "function");

// Copies up to `limit` photos from D1 to R2. Returns { moved, left }.
export async function moveToR2(env, limit = 10) {
  if (!r2On(env)) return { moved: 0, left: null, r2: false };
  const db = env.DB;
  const { results } = await db.prepare(`SELECT id, mime, data, thumb, mid FROM images WHERE store IS NULL AND data != '' ORDER BY id LIMIT ?`).bind(limit).all();
  let moved = 0;
  for (const img of results) {
    try {
      const meta = { httpMetadata: { contentType: img.mime, cacheControl: "public, max-age=31536000, immutable" } };
      const full = b64(img.data);
      await env.PHOTOS.put(key(img.id, "full"), full, meta);
      if (img.thumb) await env.PHOTOS.put(key(img.id, "t"), b64(img.thumb), meta);
      if (img.mid) await env.PHOTOS.put(key(img.id, "m"), b64(img.mid), meta);
      // Only now clear D1 (guarded: if the row changed meanwhile, nothing is lost: it stays in D1).
      const r = await db.prepare(
        `UPDATE images SET store = 'r2', bytes = ?, data = '', thumb = CASE WHEN thumb IS NOT NULL THEN 'r2' END, mid = CASE WHEN mid IS NOT NULL THEN 'r2' END
         WHERE id = ? AND store IS NULL`
      ).bind(full.length, img.id).run();
      if (r.meta.changes) moved++;
    } catch (e) {
      console.error("r2 move failed", img.id, e);
      break; // R2 refusing (quota, outage): stop and leave the rest in D1.
    }
  }
  const left = await db.prepare(`SELECT COUNT(*) AS n FROM images WHERE store IS NULL AND data != ''`).first();
  return { moved, left: left.n, r2: true };
}

// Serves /img/<id>[/t|/m]. Returns a Response or null (not found).
export async function serveImage(env, ctx, id, size) {
  const db = env.DB;
  const img = await db.prepare(
    `SELECT mime, store, credit_url, (thumb IS NOT NULL) AS has_t, (mid IS NOT NULL) AS has_m,
       CASE WHEN store = 'r2' THEN NULL WHEN ? = 'thumb' THEN COALESCE(thumb, data) WHEN ? = 'mid' THEN COALESCE(mid, data) ELSE data END AS data
     FROM images WHERE id = ?`
  ).bind(size, size, id).first();
  if (!img || !IMAGE_MIMES.includes(img.mime)) return null; // never serve anything but a picture
  const fallback = size === "mid" && !img.has_m;
  let body;
  if (img.store === "r2") {
    if (!r2On(env)) { console.error("photo in R2 but PHOTOS bucket not connected", id); return new Response("Photo storage unavailable", { status: 503 }); }
    const v = size === "thumb" ? (img.has_t ? "t" : "full") : size === "mid" ? (img.has_m ? "m" : "full") : "full";
    const obj = await env.PHOTOS.get(key(id, v));
    if (!obj) return null;
    body = obj.body;
  } else {
    if (!img.data) return null;
    body = b64(img.data);
  }
  // Medium size missing (older Commons photo): serve the full one briefly cached and make the medium
  // one in the background, so the next visitors get the lighter file.
  if (fallback && img.credit_url && ctx) {
    ctx.waitUntil((async () => {
      try {
        const { fetchMid } = await import("./commons.js");
        const mid = await fetchMid(img.credit_url);
        if (!mid || mid.mime !== img.mime) return;
        if (img.store === "r2") {
          await env.PHOTOS.put(key(id, "m"), b64(mid.data), { httpMetadata: { contentType: img.mime } });
          await db.prepare(`UPDATE images SET mid = 'r2' WHERE id = ? AND mid IS NULL`).bind(id).run();
        } else await db.prepare(`UPDATE images SET mid = ? WHERE id = ? AND mid IS NULL`).bind(mid.data, id).run();
      } catch {}
    })());
  }
  return new Response(body, { headers: { "content-type": img.mime, "cache-control": fallback ? "public, max-age=600" : "public, max-age=31536000, immutable" } });
}

// ---------------- Media library ----------------
// Kind of each photo, from the record (nothing to tag by hand):
//   unit     own photo of a used unit (counts for the publish gate)
//   product  own photo of a new product
//   credited free photo imported from Wikimedia Commons (credited on the store)
//   demo     illustration of a demo product
//   orphan   its product no longer exists (safe to delete)
export const KINDS = { unit: "Unit photo", product: "Product photo", credited: "Credited (Commons)", demo: "Demo illustration", orphan: "Not used" };
const KIND_SQL = `CASE WHEN p.id IS NULL THEN 'orphan' WHEN p.demo = 1 THEN 'demo' WHEN i.credit IS NOT NULL AND i.credit != '' THEN 'credited'
  WHEN p.condition = 'occasion' THEN 'unit' ELSE 'product' END`;
const SIZE_SQL = `CASE WHEN i.store = 'r2' THEN COALESCE(i.bytes, 0) ELSE (length(i.data) * 3 / 4) END`;

export async function library(env, { kind, q, page = 0 }) {
  const db = env.DB;
  const where = [], args = [];
  if (KINDS[kind]) { where.push(`${KIND_SQL} = ?`); args.push(kind); }
  if (q) { where.push(`(p.name LIKE ? OR p.brand LIKE ? OR i.credit LIKE ?)`); args.push(...Array(3).fill(`%${String(q).slice(0, 60)}%`)); }
  const W = where.length ? "WHERE " + where.join(" AND ") : "";
  const per = 60, off = Math.max(0, +page || 0) * per;
  const [rows, totals, count] = await db.batch([
    db.prepare(`SELECT i.id, i.product_id, i.position, i.mime, i.store, i.credit, ${KIND_SQL} AS kind, ${SIZE_SQL} AS bytes,
        p.name, p.brand, p.active, p.condition, p.archived_at FROM images i LEFT JOIN products p ON p.id = i.product_id ${W} ORDER BY i.id DESC LIMIT ? OFFSET ?`).bind(...args, per, off),
    db.prepare(`SELECT ${KIND_SQL} AS kind, COUNT(*) AS n, SUM(CASE WHEN i.store = 'r2' THEN 1 ELSE 0 END) AS in_r2, SUM(${SIZE_SQL}) AS bytes FROM images i LEFT JOIN products p ON p.id = i.product_id GROUP BY kind`),
    db.prepare(`SELECT COUNT(*) AS n FROM images i LEFT JOIN products p ON p.id = i.product_id ${W}`).bind(...args),
  ]);
  return { rows: rows.results, totals: totals.results, count: count.results[0].n, per, page: +page || 0, kinds: KINDS, r2: r2On(env) };
}

// Deletes one photo. Refused when it would take a used unit on the store below its 3 own photos.
export async function deletePhoto(env, id) {
  const db = env.DB;
  const img = await db.prepare(`SELECT i.id, i.store, i.credit, i.product_id, p.condition, p.active, p.demo,
      (SELECT COUNT(*) FROM images j WHERE j.product_id = i.product_id AND (j.credit IS NULL OR j.credit = '')) AS own
    FROM images i LEFT JOIN products p ON p.id = i.product_id WHERE i.id = ?`).bind(id).first();
  if (!img) throw Object.assign(new Error("Photo not found"), { status: 404 });
  if (img.condition === "occasion" && img.active && !img.demo && !img.credit && img.own <= 3)
    throw Object.assign(new Error("This used unit is on the store and needs at least 3 photos of itself. Add another photo first, or take the unit off the store."), { status: 409 });
  await db.prepare(`DELETE FROM images WHERE id = ?`).bind(id).run();
  if (img.store === "r2" && r2On(env)) await env.PHOTOS.delete([key(id, "full"), key(id, "t"), key(id, "m")]);
  await bump(db);
  return { ok: true };
}

// Photos whose product was deleted, plus R2 files with no photo row (e.g. a photo removed in a product form).
export async function cleanup(env) {
  const db = env.DB;
  const { results } = await db.prepare(`SELECT i.id, i.store FROM images i LEFT JOIN products p ON p.id = i.product_id WHERE p.id IS NULL LIMIT 200`).all();
  if (results.length) await db.batch(results.map((r) => db.prepare(`DELETE FROM images WHERE id = ?`).bind(r.id)));
  let files = 0;
  if (r2On(env)) {
    let cursor;
    for (let pages = 0; pages < 10; pages++) {
      const list = await env.PHOTOS.list({ prefix: "img/", cursor, limit: 500 });
      const ids = [...new Set(list.objects.map((o) => +o.key.split("/")[1]))];
      if (ids.length) {
        const { results: known } = await db.prepare(`SELECT id FROM images WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all();
        const keep = new Set(known.map((k) => k.id));
        const gone = list.objects.filter((o) => !keep.has(+o.key.split("/")[1])).map((o) => o.key);
        if (gone.length) { await env.PHOTOS.delete(gone); files += gone.length; }
      }
      if (!list.truncated) break;
      cursor = list.cursor;
    }
  }
  if (results.length) await bump(db);
  return { rows: results.length, files };
}
