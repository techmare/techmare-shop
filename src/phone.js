// Moroccan phone numbers, one rule for the whole store (checkout, tracking, restock alerts, buy-in form).
// Accepts the ways people actually type them: "06 12 34 56 78", "0612345678", "+212 6 12 34 56 78",
// "212612345678" and "00212 6 12 34 56 78". public/ui.js and public/shop.js mirror isPhone() for live hints.

// The local 10-digit form ("0612345678"), or "" when the number isn't a Moroccan mobile/landline.
export function localPhone(v) {
  let d = String(v || "").replace(/\D/g, "");
  if (d.startsWith("00212")) d = d.slice(2);
  if (/^212[5-7]\d{8}$/.test(d)) d = "0" + d.slice(3);
  return /^0[5-7]\d{8}$/.test(d) ? d : "";
}

export const isPhone = (v) => localPhone(v) !== "";

// Same number, however it was typed.
export const samePhone = (a, b) => {
  const x = localPhone(a);
  return x !== "" && x === localPhone(b);
};
