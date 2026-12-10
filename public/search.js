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
    const close = () => { box.hidden = true; input.removeAttribute("aria-activedescendant"); input.setAttribute("aria-expanded", "false"); active = -1; };
    const items = () => [...box.querySelectorAll("[role=option]")];
    const highlight = (i) => {
      const list = items(); if (!list.length) return;
      active = (i + list.length) % list.length;
      list.forEach((el, k) => el.setAttribute("aria-selected", k === active ? "true" : "false"));
      input.setAttribute("aria-activedescendant", list[active].id);
    };
    const wa = document.querySelector('a[href^="https://wa.me/"]')?.getAttribute("href")?.split("?")[0] || "";
    const state = (html) => { box.setAttribute("role", "presentation"); input.removeAttribute("aria-activedescendant"); box.innerHTML = `<li class="s-state" role="status">${html}</li>`; box.hidden = false; input.setAttribute("aria-expanded", "true"); active = -1; };
    const show = (data) => {
      const q = input.value.trim();
      if (!q) return close();
      if (!data.results.length) return state(`Aucun article ne correspond à « ${esc(q)} ». <button type="button" data-clear-search>Effacer la recherche</button>${wa ? ` <a href="${esc(wa)}?text=${encodeURIComponent(`Bonjour, je cherche : ${q}`)}" target="_blank" rel="noopener">Demandez-nous sur WhatsApp</a>` : ""}`);
      box.setAttribute("role", "listbox");
      input.removeAttribute("aria-activedescendant");
      box.innerHTML =
        data.results.map((r, i) => `<li role="presentation"><a role="option" tabindex="-1" id="${id}-${i}" href="/p/${esc(r.slug)}">
          <span class="s-img">${r.cover ? `<img src="/img/${r.cover}/t" alt="" width="48" height="48">` : ""}</span>
          <span class="s-txt"><span class="s-brand">${esc([r.brand, r.ref || r.cat].filter(Boolean).join(" · "))}</span><span class="s-name">${esc(r.name)}</span>
          <span class="s-meta">${r.sold ? `<span class="avail out">Vendu</span>` : `<span class="s-price">${fmt(r.price)} DH</span><span class="avail">En stock</span>`}${r.used ? `<span>Occasion</span>` : `<span>Neuf</span>`}</span></span></a></li>`).join("") +
        `<li role="presentation" class="s-all"><a role="option" tabindex="-1" id="${id}-all" href="/?q=${encodeURIComponent(q)}">Voir tous les résultats pour « ${esc(q)} »</a></li>`;
      box.hidden = false; input.setAttribute("aria-expanded", "true"); active = -1;
    };
    box.addEventListener("click", (e) => {
      if (!e.target.closest("[data-clear-search]")) return;
      input.value = "";
      close();
      input.focus();
    });
    input.addEventListener("input", () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 2) return close();
      timer = setTimeout(async () => {
        const slow = setTimeout(() => state("Recherche…"), 350);
        try {
          ctrl?.abort(); ctrl = new AbortController();
          const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
          if (res.ok && input.value.trim() === q) show(await res.json());
        } catch {} finally { clearTimeout(slow); }
      }, 160);
    });
    input.addEventListener("keydown", (e) => {
      if (box.hidden) return;
      if (e.key === "ArrowDown") { e.preventDefault(); highlight(active + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); highlight(active - 1); }
      else if (e.key === "Escape") close();
      else if (e.key === "Enter" && active >= 0) { e.preventDefault(); items()[active].click(); }
    });
    document.addEventListener("click", (e) => { if (!form.contains(e.target)) close(); });
  });
})();
