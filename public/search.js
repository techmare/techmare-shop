// Instant search suggestions for any <input data-suggest>. Accessible combobox, keyboard friendly.
(() => {
  const fmt = (n) => n.toLocaleString("fr-FR").replace(/ | /g, " ");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  let n = 0;
  document.querySelectorAll("input[data-suggest]").forEach((input) => {
    const form = input.form;
    const id = `sugg-${++n}`;
    const box = document.createElement("ul");
    box.className = "suggest"; box.id = id; box.setAttribute("role", "listbox"); box.hidden = true;
    form.classList.add("has-suggest");
    form.append(box);
    input.setAttribute("role", "combobox"); input.setAttribute("aria-controls", id);
    input.setAttribute("aria-autocomplete", "list"); input.setAttribute("aria-expanded", "false");
    let timer, active = -1, ctrl;
    const close = () => { box.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
    const items = () => [...box.querySelectorAll("[role=option]")];
    const highlight = (i) => {
      const list = items(); if (!list.length) return;
      active = (i + list.length) % list.length;
      list.forEach((el, k) => el.setAttribute("aria-selected", k === active ? "true" : "false"));
      input.setAttribute("aria-activedescendant", list[active].id);
    };
    const show = (data) => {
      const q = input.value.trim();
      if (!q) return close();
      box.innerHTML =
        data.results.map((r, i) => `<li role="option" id="${id}-${i}"><a href="/p/${esc(r.slug)}">
          <span class="s-img">${r.cover ? `<img src="/img/${r.cover}/t" alt="" width="44" height="44">` : ""}</span>
          <span class="s-txt"><span class="s-name">${esc(r.brand ? r.brand + " " : "")}${esc(r.name)}</span>
          <span class="s-meta">${r.sold ? "Vendu" : `${fmt(r.price)} DH`}${r.used ? " · Occasion" : ""}</span></span></a></li>`).join("") +
        `<li role="option" id="${id}-all" class="s-all"><a href="/?q=${encodeURIComponent(q)}">Voir tous les résultats pour « ${esc(q)} »</a></li>`;
      box.hidden = false; input.setAttribute("aria-expanded", "true"); active = -1;
    };
    input.addEventListener("input", () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 2) return close();
      timer = setTimeout(async () => {
        try {
          ctrl?.abort(); ctrl = new AbortController();
          const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
          if (res.ok && input.value.trim() === q) show(await res.json());
        } catch {}
      }, 160);
    });
    input.addEventListener("keydown", (e) => {
      if (box.hidden) return;
      if (e.key === "ArrowDown") { e.preventDefault(); highlight(active + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); highlight(active - 1); }
      else if (e.key === "Escape") close();
      else if (e.key === "Enter" && active >= 0) { e.preventDefault(); items()[active].querySelector("a").click(); }
    });
    document.addEventListener("click", (e) => { if (!form.contains(e.target)) close(); });
  });
})();
