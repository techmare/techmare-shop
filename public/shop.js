// Cart page: shows the delivery fee and total as soon as the customer types their city.
(() => {
  const form = document.getElementById("commande");
  if (!form) return;
  const r = JSON.parse(form.dataset.rules || "{}");
  const city = form.querySelector('[name="city"]');
  const feeEl = document.getElementById("fee"), grandEl = document.getElementById("grand"), pay = document.getElementById("pay"), note = document.getElementById("fee-note");
  const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  const fmt = (n) => n.toLocaleString("fr-FR").replace(/ | /g, " ");
  const update = () => {
    const key = norm(city.value || "");
    let fee = null;
    if (key) {
      if (r.f !== null && r.s >= r.f) fee = 0;
      else { const m = (r.c || []).find((c) => c[0] === key); fee = m ? m[1] : r.d; }
    }
    feeEl.textContent = fee === null ? "Selon la ville" : fee === 0 ? "Gratuite" : `${fmt(fee)} DH`;
    const total = r.s + (fee || 0);
    grandEl.textContent = `${fmt(total)} DH`;
    pay.textContent = `Commander · ${fmt(total)} DH`;
    note.hidden = fee !== null;
  };
  city.addEventListener("input", update);
  city.addEventListener("change", update);
  if (city.value) update();
})();
