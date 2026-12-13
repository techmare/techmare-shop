// Scripts are loaded as /name.js?v=N, and /admin.js is cached for a year as "immutable".
// If a script changes but its ?v= number doesn't, phones keep running the old copy.
// This test fails until the number is bumped: then update tests/unit/asset-versions.json
// with the new v and sha256 (the failure message prints both).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";

const root = new URL("../../", import.meta.url);
const known = JSON.parse(readFileSync(new URL("tests/unit/asset-versions.json", root), "utf8"));
const src = readdirSync(new URL("src/", root)).filter((f) => f.endsWith(".js")).map((f) => readFileSync(new URL(`src/${f}`, root), "utf8")).join("\n");
const used = new Map([...src.matchAll(/\/([a-z]+\.js)\?v=(\d+)/g)].map((m) => [m[1], +m[2]]));

test("every versioned script is listed", () => {
  assert.deepEqual([...used.keys()].sort(), Object.keys(known).sort());
});

for (const [file, v] of used) {
  test(`${file}: a change comes with a new ?v= number`, () => {
    const sha256 = createHash("sha256").update(readFileSync(new URL(`public/${file}`, root))).digest("hex");
    if (sha256 === known[file].sha256) return assert.equal(v, known[file].v, `${file}: ?v= changed without the file changing; update asset-versions.json`);
    assert.ok(v > known[file].v, `public/${file} changed: bump its ?v= in src to ${known[file].v + 1}, then set {"v": ${known[file].v + 1}, "sha256": "${sha256}"} in tests/unit/asset-versions.json`);
    assert.fail(`public/${file} changed and ?v= is ${v}: set {"v": ${v}, "sha256": "${sha256}"} in tests/unit/asset-versions.json`);
  });
}
