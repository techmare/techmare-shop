// Small interface touches shared by every storefront page.
(() => {
  // Submit buttons: show a spinner and block double taps (no duplicate orders on slow connections).
  document.addEventListener("submit", (e) => {
    const form = e.target;
    if (form.method !== "post" || form.dataset.noBusy !== undefined) return;
    const btn = e.submitter || form.querySelector("button[type=submit], button:not([type])");
    if (!btn) return;
    // Wait a tick so the button's own name/value is still sent with the form.
    setTimeout(() => btn.classList.add("is-busy"), 0);
    setTimeout(() => btn.classList.remove("is-busy"), 8000); // never stay stuck (e.g. back button)
  });
  window.addEventListener("pageshow", () => document.querySelectorAll(".is-busy").forEach((b) => b.classList.remove("is-busy")));

  // Cart badge pops when something was just added.
  if (/[?&](ajoute|kit)=/.test(location.search)) document.querySelector(".cart-count")?.classList.add("pop");

  // Reveal on scroll: only for items that start below the visible area (never hides what's already on screen).
  if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const items = [...document.querySelectorAll(".grid .card-wrap, .kit li, .compare, .photo-wall, .sold-row, .reviews, .similar, .pw-grid figure, .spec-sheet, .notes")]
      .filter((el) => el.getBoundingClientRect().top > innerHeight);
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
    }, { rootMargin: "0px 0px -8% 0px" });
    items.forEach((el, i) => { el.classList.add("reveal"); el.style.transitionDelay = `${(i % 4) * 50}ms`; io.observe(el); });
  }

  // Favourites: hearts on cards/product pages, saved in a cookie on this phone (max 50, newest last).
  const readFav = () => (document.cookie.match(/(?:^|;\s*)tm_fav=([0-9,]*)/)?.[1] || "").split(",").filter(Boolean);
  const writeFav = (ids) => { document.cookie = `tm_fav=${ids.slice(-50).join(",")}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`; };
  const syncFav = () => {
    const ids = readFav();
    document.querySelectorAll("[data-fav]").forEach((b) => {
      b.hidden = false;
      const on = ids.includes(b.dataset.fav);
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", b.getAttribute("aria-label").replace(/^(Ajouter|Retirer) (.*) (aux|des) favoris$/, on ? "Retirer $2 des favoris" : "Ajouter $2 aux favoris"));
    });
    const link = document.querySelector(".fav-link");
    if (link) { link.hidden = !ids.length; link.querySelector(".fav-count").textContent = ids.length || ""; }
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-fav]");
    if (!b) return;
    e.preventDefault();
    const id = b.dataset.fav, ids = readFav().filter((x) => x !== id);
    if (b.getAttribute("aria-pressed") !== "true") { ids.push(id); b.classList.remove("burst"); void b.offsetWidth; b.classList.add("burst"); }
    writeFav(ids);
    syncFav();
    if (location.pathname === "/favoris" && !ids.includes(id)) b.closest(".card-wrap")?.remove();
  });
  syncFav();

  // Compare: up to 3 cameras or lenses, saved in a cookie (like favourites). A small tray links to /comparer.
  const readCmp = () => (document.cookie.match(/(?:^|;\s*)tm_cmp=([0-9,]*)/)?.[1] || "").split(",").filter(Boolean);
  const writeCmp = (ids) => { document.cookie = `tm_cmp=${ids.slice(-3).join(",")}; Path=/; Max-Age=2592000; SameSite=Lax; Secure`; };
  let tray = null;
  const syncCmp = () => {
    const ids = readCmp();
    document.querySelectorAll("[data-cmp]").forEach((b) => {
      b.hidden = false;
      const on = ids.includes(b.dataset.cmp);
      b.setAttribute("aria-pressed", String(on));
      b.title = on ? "Retirer de la comparaison" : "Comparer";
    });
    if (location.pathname === "/comparer") return;
    if (ids.length && !tray) {
      tray = document.createElement("div");
      tray.className = "cmp-tray"; tray.setAttribute("role", "region"); tray.setAttribute("aria-label", "Comparaison");
      document.body.append(tray);
    }
    if (!tray) return;
    tray.hidden = !ids.length;
    tray.innerHTML = `<span>${ids.length} à comparer</span>${ids.length > 1 ? `<a href="/comparer?ids=${ids.join(",")}">Comparer →</a>` : `<span class="muted">choisissez-en un 2e</span>`}<button type="button" data-cmp-clear>Vider</button>`;
  };
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-cmp-clear]")) { writeCmp([]); syncCmp(); return; }
    const b = e.target.closest("[data-cmp]");
    if (!b) return;
    e.preventDefault();
    const id = b.dataset.cmp, had = readCmp(), ids = had.filter((x) => x !== id);
    if (ids.length === had.length) ids.push(id);
    writeCmp(ids);
    if (location.pathname === "/comparer") {
      // The page shows the ids in its address (shareable): remove this one and reload.
      const shown = (new URLSearchParams(location.search).get("ids") || "").split(",").filter((x) => x && x !== id);
      location.href = `/comparer?ids=${shown.join(",")}`;
      return;
    }
    syncCmp();
  });
  syncCmp();
  document.querySelector("[data-diff-only]")?.addEventListener("change", (e) => document.body.classList.toggle("diff-only", e.target.checked));
  // "Je connais le modèle": straight into the search field.
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href="#q"]');
    const q = document.getElementById("q");
    if (!a || !q) return;
    e.preventDefault();
    q.focus();
    q.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });

  // The header stays on screen on big screens: sticky bars below it (filters, product photo) sit under it.
  const top = document.querySelector("header.top");
  if (top && "ResizeObserver" in window) {
    new ResizeObserver(() => {
      const sticky = getComputedStyle(top).position === "sticky";
      document.documentElement.style.setProperty("--top-h", sticky ? `${top.offsetHeight}px` : "0px");
    }).observe(top);
  }

  // Phone menu: opens with #menu (works without JS); here Esc, the × and the dimmed page close it via Back,
  // so the phone's Back button also closes it.
  const drawer = document.getElementById("menu");
  if (drawer) {
    const isOpen = () => location.hash === "#menu";
    const close = () => { if (isOpen()) history.back(); };
    drawer.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) { e.preventDefault(); close(); } });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && isOpen()) close(); });
    const trigger = document.querySelector(".top-menu");
    let wasOpen = false;
    const sync = () => {
      document.documentElement.classList.toggle("menu-open", isOpen());
      const open = isOpen();
      trigger?.setAttribute("aria-expanded", String(open));
      for (const el of document.querySelectorAll("body > header, body > main, body > footer")) el.inert = open;
      if (open) drawer.querySelector(".drawer-x")?.focus();
      else if (wasOpen) trigger?.focus();
      wasOpen = open;
    };
    addEventListener("hashchange", sync); sync();
    // Swipe left to close.
    let sx = null;
    drawer.addEventListener("touchstart", (e) => (sx = e.touches[0].clientX), { passive: true });
    drawer.addEventListener("touchend", (e) => { if (sx !== null && sx - e.changedTouches[0].clientX > 70) close(); sx = null; });
  }
  // Desktop dropdowns: Esc closes the open panel.
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.activeElement?.closest(".mn-item")) document.activeElement.blur(); });

  // Header search icon: a search sheet over the page (with live suggestions) instead of a new page.
  const sheet = document.getElementById("search-sheet");
  document.querySelector(".search-link")?.addEventListener("click", (e) => {
    if (!sheet) return;
    e.preventDefault();
    sheet.hidden = false;
    sheet.querySelector("input").focus();
  });
  sheet?.querySelector(".sheet-x").addEventListener("click", () => (sheet.hidden = true));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sheet && !sheet.hidden) sheet.hidden = true; });

  // Filters: live result count on the button ("Voir 3 produits"), so nobody applies a filter that gives nothing.
  document.querySelectorAll("form[data-live]").forEach((form) => {
    const rows = JSON.parse(form.dataset.live || "[]"), ranges = JSON.parse(form.dataset.ranges || "{}");
    const btn = form.querySelector("[data-live-btn]");
    // Keep result links short and shareable: leave out the filters left on "all" (?brand=Canon, not ?cond=&grade=…).
    form.addEventListener("submit", () => {
      form.querySelectorAll("select, input[type=hidden]").forEach((el) => { if (!el.value || (el.name === "sort" && el.value === "recent")) el.disabled = true; });
      setTimeout(() => form.querySelectorAll(":disabled").forEach((el) => (el.disabled = false)), 0);
    });
    const val = (n) => form.elements[n]?.value || "";
    const count = () => rows.filter(([brand, cond, grade, price, mount, type, sensor]) => {
      const r = ranges[val("price")];
      return (!val("brand") || brand === val("brand")) && (!val("cond") || cond === val("cond")) && (!val("grade") || (cond === "occasion" && grade === val("grade")))
        && (!val("mount") || mount === val("mount")) && (!val("type") || type === val("type")) && (!val("sensor") || sensor === val("sensor")) && (!r || (price >= r[0] && (r[1] == null || price <= r[1])));
    }).length;
    form.addEventListener("change", () => { const n = count(); btn.textContent = n ? `Voir ${n} produit${n > 1 ? "s" : ""}` : "Aucun produit"; btn.disabled = !n; });
    const panel = form.closest("details");
    form.querySelector(".sheet-close")?.addEventListener("click", () => (panel.open = false));
    document.addEventListener("click", (e) => { if (panel.open && matchMedia("(max-width: 719px)").matches && !form.contains(e.target) && !e.target.closest("summary")) panel.open = false; });
    // Big screens: filters and sort stay visible as one bar above the grid, and apply as soon as one changes
    // (no "open, pick, confirm" round trip). Phones keep the bottom sheet. Without JS the button still works.
    const wide = matchMedia("(min-width: 980px)");
    // Phones: the server opens the panel when a filter is active (for browsers without JS); here the results come first.
    if (panel && !wide.matches && panel.open) panel.open = false;
    if (panel && wide.matches) {
      panel.open = true;
      panel.classList.add("as-bar");
      form.addEventListener("change", () => { if (wide.matches && !btn.disabled) form.requestSubmit(); });
    }
  });

  // Order tracking: check the fields before sending, with a clear message under each one.
  document.querySelectorAll("form[data-track]").forEach((form) => {
    const checks = {
      ref: (v) => /^\s*(TM)?[\s-]*[A-Z0-9]{5}\s*$/i.test(v),
      phone: (v) => { const d = v.replace(/\D/g, "").replace(/^00(?=212)/, ""); return /^0[5-7]\d{8}$/.test(d) || /^212[5-7]\d{8}$/.test(d); }, // same rule as src/phone.js
    };
    const check = (name) => {
      const input = form.elements[name], ok = checks[name](input.value);
      input.setAttribute("aria-invalid", String(!ok));
      document.getElementById(`${name}-err`).hidden = ok;
      return ok;
    };
    form.addEventListener("submit", (e) => {
      const ok = ["ref", "phone"].map(check).every(Boolean);
      if (!ok) { e.preventDefault(); e.stopImmediatePropagation(); form.querySelector("[aria-invalid=true]")?.focus(); return; }
      // While the page loads, show that something is happening (and avoid double sends).
      const btn = form.querySelector("[data-busy]");
      if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); btn.textContent = btn.dataset.busy; }
    }, true);
    ["ref", "phone"].forEach((n) => form.elements[n].addEventListener("blur", () => form.elements[n].value && check(n)));
  });

  // Back from the next page (browser cache): the busy button works again.
  addEventListener("pageshow", () => document.querySelectorAll("[data-busy][aria-busy]").forEach((b) => { b.disabled = false; b.removeAttribute("aria-busy"); b.textContent = b.dataset.label || "Voir ma commande"; }));

  // Bottom bar (phones): mark the tab of the page you're on.
  document.querySelectorAll(".tabbar [data-tab]").forEach((a) => { if (location.pathname === a.dataset.tab) a.setAttribute("aria-current", "page"); });

  // Product rails (homepage): arrows on desktop scroll by one screen of cards and hide at each end.
  document.querySelectorAll("[data-rail]").forEach((rail) => {
    const track = rail.querySelector(".rail-track"), prev = rail.querySelector(".prev"), next = rail.querySelector(".next");
    if (!track || !prev || !next) return;
    const sync = () => {
      prev.hidden = track.scrollLeft < 8;
      next.hidden = track.scrollLeft + track.clientWidth > track.scrollWidth - 8;
    };
    const go = (dir) => track.scrollBy({ left: dir * track.clientWidth * 0.9, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    prev.addEventListener("click", () => go(-1));
    next.addEventListener("click", () => go(1));
    track.addEventListener("scroll", sync, { passive: true });
    addEventListener("resize", sync, { passive: true });
    sync();
  });

  // Copy buttons (order number on the thank-you page).
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-copy]");
    if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = "Copié ✓"; setTimeout(() => (b.textContent = "Copier"), 2000); } catch {}
  });
})();

// A link to one question on /faq (#q-…) opens that answer.
(() => {
  const open = () => {
    const d = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (d && d.tagName === "DETAILS") { d.open = true; d.scrollIntoView({ block: "start" }); }
  };
  open();
  addEventListener("hashchange", open);
})();

// Phone homepage hero carousel (views.js phoneHome). The slides swipe natively (scroll snap); this advances them
// every 4 s, keeps the bars in step, pauses while touched, focused or off screen, and never moves under
// "reduce motion". Without JavaScript it is still a swipeable strip.
(() => {
  const car = document.querySelector("[data-carousel]");
  if (!car) return;
  const slides = [...car.children], bars = car.closest(".pm-hero")?.querySelector(".pm-bars");
  const marks = bars ? [...bars.querySelectorAll(".pm-bar")] : [];
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const DELAY = 4000;
  let i = 0, timer = 0, held = false, visible = true, paused = false;
  // WCAG 2.2.2: anything that moves on its own for more than 5 s needs a way to stop it.
  const toggle = bars?.querySelector("[data-carousel-toggle]");
  const at = () => Math.round(car.scrollLeft / Math.max(1, car.clientWidth));
  const mark = (k) => {
    marks.forEach((m, j) => m.classList.toggle("on", j === k));
    // Restart the fill of the current bar.
    const fill = marks[k]?.firstElementChild;
    if (fill) { fill.style.animation = "none"; void fill.offsetWidth; fill.style.animation = ""; }
  };
  const playing = () => !paused && !held && visible && !still.matches && !document.hidden && car.offsetParent !== null;
  const stop = () => { clearTimeout(timer); timer = 0; bars?.classList.remove("playing"); };
  const plan = () => {
    stop();
    // The bars follow the slide even when nothing plays (paused, reduced motion), e.g. after a swipe.
    if (!playing()) { mark(i); return; }
    bars?.classList.add("playing");
    mark(i);
    timer = setTimeout(() => {
      i = (i + 1) % slides.length;
      car.scrollTo({ left: i * car.clientWidth, behavior: "smooth" });
      plan();
    }, DELAY);
  };
  // Swiping by hand: follow the slide it lands on.
  let settle = 0;
  car.addEventListener("scroll", () => {
    clearTimeout(settle);
    settle = setTimeout(() => { const k = at(); if (k !== i) { i = k; held ? mark(i) : plan(); } }, 120);
  }, { passive: true });
  const hold = () => { held = true; stop(); };
  const free = () => { held = false; plan(); };
  car.addEventListener("pointerdown", hold);
  car.addEventListener("pointerup", () => setTimeout(free, 1500));
  car.addEventListener("pointercancel", () => setTimeout(free, 1500));
  car.addEventListener("focusin", hold);
  car.addEventListener("focusout", free);
  car.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    i = (i + (e.key === "ArrowRight" ? 1 : slides.length - 1)) % slides.length;
    // Focus follows the slide shown, so Enter opens what is on screen (and focus never sits off screen).
    if (e.target.closest(".pm-slide")) slides[i].focus({ preventScroll: true });
    car.scrollTo({ left: i * car.clientWidth, behavior: still.matches ? "auto" : "smooth" });
    mark(i);
  });
  if (toggle && !still.matches) {
    toggle.hidden = false;
    toggle.addEventListener("click", () => { paused = !paused; toggle.textContent = paused ? "Lecture" : "Pause"; plan(); });
  }
  if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => { visible = e.isIntersecting; plan(); }, { threshold: 0.3 }).observe(car);
  document.addEventListener("visibilitychange", plan);
  still.addEventListener?.("change", plan);
  addEventListener("resize", () => { car.scrollLeft = i * car.clientWidth; plan(); });
  plan();
})();
