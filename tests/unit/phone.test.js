// Moroccan phone numbers: the server rule (src/phone.js) and every copy of it in the browser and the backoffice
// must agree. The browser copies have no exports, so each is read out of its file and run on the same inputs:
// if anyone edits one copy and not the others, this fails.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isPhone, localPhone, samePhone } from "../../src/phone.js";
import { toIntl } from "../../src/notify.js";

const VALID = {
  "0612345678": "0612345678",
  "06 12 34 56 78": "0612345678",
  "06.12.34.56.78": "0612345678",
  "06-12-34-56-78": "0612345678",
  " 06 12 34 56 78 ": "0612345678",
  "+212612345678": "0612345678",
  "+212 6 12 34 56 78": "0612345678",
  "+212-6-12-34-56-78": "0612345678",
  "212612345678": "0612345678",
  "00212612345678": "0612345678",
  "00212 6 12 34 56 78": "0612345678",
  "0712345678": "0712345678", // mobile 07
  "0522123456": "0522123456", // landline 05
  "+212 5 22 12 34 56": "0522123456",
};
const INVALID = ["", "   ", "abc", "06", "061234567", "06123456789", "0812345678", "0412345678", "1612345678",
  "+33 6 12 34 56 78", "0033612345678", "+212 06 12 34 56 78", "212 0612345678", "002120612345678", "+212 8 12 34 56 78", "06 12 34 56 7a"];

test("server rule: every supported way of typing a number gives the same local form; anything else is refused", () => {
  for (const [v, local] of Object.entries(VALID)) {
    assert.equal(localPhone(v), local, JSON.stringify(v));
    assert.ok(isPhone(v), JSON.stringify(v));
  }
  for (const v of INVALID) assert.equal(isPhone(v), false, JSON.stringify(v));
  assert.ok(samePhone("+212612345678", "06 12 34 56 78")); // orders saved before the change (+212…) still match
  assert.ok(!samePhone("", ""));
  assert.ok(!samePhone("0612345678", "0612345679"));
});

// Pull "phone: (v) => { … }," out of a browser script and make it callable.
const browserCheck = (file) => {
  const src = readFileSync(new URL(`../../public/${file}`, import.meta.url), "utf8");
  const m = src.match(/phone: (\(v\) => \{.*?\}),/);
  assert.ok(m, `${file}: phone check not found`);
  return new Function(`return ${m[1]}`)();
};

for (const file of ["ui.js", "shop.js"]) {
  test(`browser check in ${file} accepts and refuses exactly what the server does`, () => {
    const check = browserCheck(file);
    for (const v of [...Object.keys(VALID), ...INVALID]) assert.equal(check(v), isPhone(v), `${file} ${JSON.stringify(v)}`);
  });
}

test("staff WhatsApp links (server toIntl and backoffice intl) give 212… for every saved form", () => {
  const src = readFileSync(new URL("../../public/admin.js", import.meta.url), "utf8");
  const m = src.match(/const intl = (\(p\) => \{.*?\});/);
  assert.ok(m, "admin.js intl not found");
  const intl = new Function(`return ${m[1]}`)();
  for (const [v, local] of Object.entries(VALID)) {
    const want = "212" + local.slice(1);
    assert.equal(toIntl(v), want, `toIntl ${JSON.stringify(v)}`);
    assert.equal(intl(v), want, `intl ${JSON.stringify(v)}`);
  }
});
