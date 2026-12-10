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
  P(9, "Sony", "Batterie NP-FZ100", "accessoire", "neuf", { type: "batterie", compat: "A7 III, A7 IV, A6700" }),
];
// A wider test catalogue (fixture only, not the store's demo content): several systems, an EF lens, an
// R6-compatible battery listed only by its `compat` field, and two ranges whose bodies sit on different mounts.
const systems = () => [
  ...catalogue(),
  P(10, "Canon", "EF 50mm f/1.8 STM", "objectif", "neuf", { type: "fixe", mount: "canon-ef", sensor: "ff" }),
  P(11, "Canon", "Batterie LP-E6NH", "accessoire", "neuf", { type: "batterie", compat: "EOS R6, EOS R5, EOS 90D" }),
  P(12, "Nikon", "Z 24-70mm f/4 S", "objectif", "occasion", { type: "zoom", mount: "nikon-z", sensor: "ff" }),
  P(13, "Testa", "T10", "boitier", "neuf", { type: "hybride", mount: "sony-e", sensor: "apsc" }),
  P(14, "Testb", "T15", "boitier", "neuf", { type: "hybride", mount: "canon-rf", sensor: "ff" }),
];
const fit = (q, cat = systems()) => { const r = rank(cat, q); return { names: r.results.map((p) => p.name), note: r.note || "" }; };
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

test("compatibility comes from each product's structured mount, never from its name", () => {
  const cases = {
    "objectif pour r6": ["canon-rf", /Canon EOS R6.*Canon RF/],
    "objectif pour eos r6": ["canon-rf", /Canon EOS R6/],
    "objectif pour 2000d": ["canon-ef", /Canon EOS 2000D.*Canon EF/], // code that starts with a digit
    "objectif canon 2000d": ["canon-ef", /EOS 2000D/],
    "objectif pour z6 ii": ["nikon-z", /Nikon Z6 II/],
    "objectif pour z6 2": ["nikon-z", /Nikon Z6 II/],
    "objectif pour a7 iv": ["sony-e", /Sony A7 IV/],
  };
  const byName = Object.fromEntries(systems().map((p) => [p.name, p]));
  for (const [q, [mount, note]] of Object.entries(cases)) {
    const r = fit(q);
    assert.ok(r.names.length > 0, q);
    assert.ok(r.names.every((n) => byName[n].mount === mount && byName[n].category === "objectif"), `${q}: ${r.names}`);
    assert.match(r.note, note, q);
  }
});

test("a camera we know of but have no lens for: an honest empty answer, not other mounts' lenses", () => {
  const cat = systems().filter((p) => p.mount !== "canon-ef" || p.category !== "objectif");
  const r = fit("objectif pour 2000d", cat);
  assert.deepEqual(r.names, []);
  assert.match(r.note, /Canon EF\). Aucun en stock/);
});

test("a range typed without its version: answered only when the whole range shares one mount", () => {
  const sony = fit("objectif pour a7");
  assert.ok(sony.names.length && sony.names.every((n) => /^(FE|16mm)/.test(n)), sony.names.join());
  assert.match(sony.note, /monture Sony E/);
  // "T1…" bodies sit on two mounts: no guess, a warning instead.
  const mixed = fit("objectif pour t1");
  assert.match(mixed.note, /Nous ne trouvons pas ce boîtier/);
  assert.doesNotMatch(mixed.note, /compatibles avec/);
});

test("a mount asked for that doesn't fit the camera: that mount's lenses, with a plain warning (no adapter claim)", () => {
  const ef = fit("objectif ef pour r6");
  assert.deepEqual(ef.names, ["EF 50mm f/1.8 STM"]);
  assert.match(ef.note, /EOS R6 est en monture Canon RF, pas Canon EF : ces objectifs ne s'y montent pas directement/);
  assert.doesNotMatch(ef.note, /bague|adaptateur|adapter/i);
  const sonyE = fit("objectif sony e pour r6");
  assert.ok(sonyE.names.every((n) => /^(FE|16mm)/.test(n)));
  assert.match(sonyE.note, /pas Sony E/);
  assert.match(fit("objectif rf pour r6").note, /compatibles avec le Canon EOS R6/);
});

test("batteries come from the battery's compatibility list, even for cameras we don't sell", () => {
  assert.deepEqual(fit("batterie a7 iv").names, ["Batterie NP-FZ100"]);
  assert.deepEqual(fit("batterie pour a6700").names, ["Batterie NP-FZ100"]); // A6700 isn't in the catalogue
  assert.deepEqual(fit("batterie r6").names, ["Batterie LP-E6NH"]);
  assert.deepEqual(fit("batterie 90d").names, ["Batterie LP-E6NH"]);
  // R6 known, no battery for it: say so instead of offering the Sony one.
  const none = fit("batterie r6", catalogue());
  assert.deepEqual(none.names, []);
  assert.match(none.note, /Aucune batterie compatible avec le Canon EOS R6/);
});

test("an unknown camera: results stay, with a warning; focal lengths are never mistaken for cameras", () => {
  const x = fit("objectif pour x100");
  assert.match(x.note, /Nous ne trouvons pas ce boîtier \(« X100 »\).*monture/);
  assert.match(fit("batterie pour x100").note, /référence de batterie/);
  for (const q of ["objectif 50mm", "objectif 24-70", "objectif pour 50mm", "objectif f1.8", "objectif sony", "batterie"]) assert.equal(fit(q).note, "", q);
  assert.equal(fit("objectif canon x100").note, ""); // no "pour": an ordinary search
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
