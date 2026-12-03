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
    const items = [...document.querySelectorAll(".grid .card-wrap, .kit li, .compare, .photo-wall, .sold-row, .reviews, .similar, .faq details, .pw-grid figure, .spec-sheet, .notes")]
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

  // Underline the current category in the top menu.
  const cat = new URLSearchParams(location.search).get("cat");
  const cond = new URLSearchParams(location.search).get("cond");
  document.querySelectorAll(".main-nav a").forEach((a) => {
    const u = new URL(a.href);
    if ((cat && u.searchParams.get("cat") === cat) || (cond && u.searchParams.get("cond") === cond)) a.setAttribute("aria-current", "page");
  });
})();
