// Cart page: city picked from a list ("Autre ville…" opens a text field); fee and total update right away.
// The chosen city is remembered on this phone, so product pages can show the delivery price.
(() => {
  const form = document.getElementById("commande");
  if (!form) return;
  const r = JSON.parse(form.dataset.rules || "{}");
  const sel = document.getElementById("city-sel"), otherBox = document.getElementById("city-other");
  const other = otherBox.querySelector("input");
  const feeEl = document.getElementById("fee"), grandEl = document.getElementById("grand"), pay = document.getElementById("pay"), note = document.getElementById("fee-note");
  const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  const fmt = (n) => n.toLocaleString("fr-FR").replace(/ | /g, " ");
  const city = () => (sel.value === "__autre" ? other.value : sel.value).trim();
  const update = () => {
    otherBox.hidden = sel.value !== "__autre";
    other.required = sel.value === "__autre";
    const c = city(), key = norm(c);
    // Over the free-delivery amount it's free whatever the city, so say so before a city is chosen.
    // One fee for every city (no city with its own fee): known before a city is chosen.
    const flat = r.d !== null && (r.c || []).every((x) => x[1] === r.d) ? r.d : null;
    let fee = r.f !== null && r.s >= r.f ? 0 : flat;
    if (key) {
      if (fee === 0) {}
      else { const m = (r.c || []).find((x) => x[0] === key); fee = m ? m[1] : r.d; }
      document.cookie = `tm_city=${encodeURIComponent(c)}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
    }
    feeEl.textContent = fee === null ? "Selon la ville" : fee === 0 ? "Gratuite" : `${fmt(fee)} DH`;
    const total = r.s + (fee || 0);
    grandEl.textContent = `${fmt(total)} DH`;
    // The final amount to pay at the door, on the button itself, as soon as it is known.
    pay.textContent = fee === null ? "Confirmer la commande" : `Confirmer la commande · ${fmt(total)} DH`;
    note.hidden = fee !== null;
  };
  // Checks in French, under each field (the same rules as the server), then one send only.
  const checks = {
    name: (v) => v.trim().length > 0,
    phone: (v) => { const d = v.replace(/\D/g, "").replace(/^00(?=212)/, ""); return /^0[5-7]\d{8}$/.test(d) || /^212[5-7]\d{8}$/.test(d); }, // same rule as src/phone.js
    city: (v) => v !== "",
    city_other: (v) => sel.value !== "__autre" || v.trim().length > 0,
    address: (v) => v.trim().length > 0,
  };
  const check = (n) => {
    const el = form.elements[n], ok = checks[n](el.value);
    el.setAttribute("aria-invalid", String(!ok));
    const msg = document.getElementById(`${n}-err`);
    if (msg) msg.hidden = ok;
    return ok;
  };
  form.addEventListener("submit", (e) => {
    const bad = Object.keys(checks).filter((n) => !check(n));
    if (bad.length) { e.preventDefault(); form.elements[bad[0]].focus(); return; }
    if (form.dataset.sent) { e.preventDefault(); return; }
    form.dataset.sent = "1";
    pay.disabled = true; pay.setAttribute("aria-busy", "true"); pay.textContent = "Envoi de la commande…";
  });
  Object.keys(checks).forEach((n) => form.elements[n].addEventListener("blur", () => form.elements[n].value && check(n)));
  // Back from the confirmation page (browser cache): the button works again.
  addEventListener("pageshow", () => { delete form.dataset.sent; pay.disabled = false; pay.removeAttribute("aria-busy"); update(); });
  sel.addEventListener("change", () => { update(); if (sel.value === "__autre") other.focus(); });
  other.addEventListener("input", update);
  update();
})();
