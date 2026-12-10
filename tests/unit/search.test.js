// Search ranking on a small fixed catalogue (no database, no server): the queries customers actually type.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rank } from "../../src/search.js";
import { localPhone, isPhone, samePhone } from "../../src/phone.js";

const P = (id, brand, name, category, condition, extra = {}) => ({ id, brand, name, category, condition, stock: 1, description: "", ...extra });
const catalogue = () => [
  P(1, "Sony", "A7 IV (boîtier nu)", "boitier", "occasion", { type: "hybride", mount: "sony-e", sensor: "ff" }),
  P(2, "Canon", "EOS R6", "boitier", "occasion", { type: "hybride", mount: "canon-rf", sensor: "ff" }),
  P(3, "Nikon", "Z6 II", "boitier", "occasion", { type: "hybride", mount: "nikon-z", sensor: "ff" }),
  P(4, "Canon", "EOS 2000D + 18-55mm", "boitier", "neuf", { type: "reflex", mount: "canon-ef", sensor: "apsc" }),
  P(5, "Sigma", "16mm f/1.4 DC DN Contemporary", "objectif", "neuf", { type: "fixe", mount: "sony-e", sensor: "apsc" }),
  P(6, "Canon", "RF 24-105mm f/4L IS USM", "objectif", "occasion", { type: "zoom", mount: "canon-rf", sensor: "ff" }),
  P(7, "Sony", "FE 24-70mm f/2.8 GM", "objectif", "neuf", { type: "zoom", mount: "sony-e", sensor: "ff" }),
  P(8, "Rode", "VideoMic GO II", "audio", "neuf", { type: "micro" }),
  P(9, "Sony", "Batterie NP-FZ100", "accessoire", "neuf", { type: "batterie", compat: "A7 IV" }),
];
const names = (q) => rank(catalogue(), q).results.map((p) => p.name);

test("mount-only and brand + mount queries return that mount's bodies and lenses, bodies first", () => {
  for (const q of ["RF", "rf", "monture RF", "Canon RF", "RF mount"]) assert.deepEqual(names(q), ["EOS R6", "RF 24-105mm f/4L IS USM"], q);
  assert.deepEqual(names("sony e"), ["A7 IV (boîtier nu)", "16mm f/1.4 DC DN Contemporary", "FE 24-70mm f/2.8 GM"]);
  assert.deepEqual(names("Z mount"), ["Z6 II"]);
});

test("a lens for a camera named without its range prefix (R6 is the EOS R6) lists only lenses on its mount", () => {
  const r = rank(catalogue(), "objectif pour r6");
  assert.deepEqual(r.results.map((p) => p.name), ["RF 24-105mm f/4L IS USM"]);
  assert.match(r.note, /Canon EOS R6.*monture Canon RF/);
  assert.deepEqual(names("objectif pour a7 iv").sort(), ["16mm f/1.4 DC DN Contemporary", "FE 24-70mm f/2.8 GM"]);
});

test("sensor size keeps its spelling in the note", () => {
  const r = rank(catalogue(), "aps-c");
  assert.match(r.note, /APS-C/);
  assert.deepEqual(r.results.map((p) => p.id).sort(), [4, 5]);
});

test("model numbers, casing, roman numerals and one typo", () => {
  assert.equal(names("a7 iv")[0], "A7 IV (boîtier nu)");
  assert.equal(names("A7IV")[0], "A7 IV (boîtier nu)");
  assert.equal(names("z6 2")[0], "Z6 II");
  assert.ok(names("canonn").every((n) => ["EOS R6", "EOS 2000D + 18-55mm", "RF 24-105mm f/4L IS USM"].includes(n)));
  assert.deepEqual(names("micro"), ["VideoMic GO II"]);
  assert.deepEqual(names("xyzzy"), []);
});

test("phone numbers: every way Moroccans type them is the same number", () => {
  for (const v of ["06 12 34 56 78", "0612345678", "+212 6 12 34 56 78", "212612345678", "00212 6 12 34 56 78", "06.12.34.56.78"]) assert.equal(localPhone(v), "0612345678", v);
  for (const v of ["", "12345", "0812345678", "+33 6 12 34 56 78", "061234567"]) assert.equal(isPhone(v), false, v);
  assert.ok(samePhone("00212612345678", "06 12 34 56 78"));
  assert.ok(!samePhone("0612345678", "0612345679"));
});
