// Product photos: tap to open fullscreen, tap again to zoom where you tapped, drag to look around, swipe for next photo.
(() => {
  const imgs = [...document.querySelectorAll(".gallery img")];
  if (!imgs.length) return;
  const lb = document.createElement("div");
  lb.className = "lb"; lb.hidden = true; lb.setAttribute("role", "dialog"); lb.setAttribute("aria-modal", "true"); lb.setAttribute("aria-label", "Photos en grand");
  lb.innerHTML = `<div class="lb-bar"><span class="lb-count"></span><button class="lb-close" aria-label="Fermer">×</button></div>
    <div class="lb-stage"><img alt=""></div>
    <div><div class="lb-nav"><button class="lb-prev" aria-label="Photo précédente">‹</button><button class="lb-next" aria-label="Photo suivante">›</button></div>
    <p class="lb-hint">${matchMedia("(hover: hover)").matches ? "Cliquez" : "Touchez"} la photo pour zoomer</p></div>`;
  document.body.append(lb);
  const stage = lb.querySelector(".lb-stage"), big = stage.querySelector("img"), count = lb.querySelector(".lb-count");
  let i = 0, z = 1, tx = 0, ty = 0, last = null, moved = false, startX = 0, lastFocus = null;
  const apply = () => { big.style.transform = `translate(${tx}px, ${ty}px) scale(${z})`; big.classList.toggle("zoomed", z > 1); };
  const reset = () => { z = 1; tx = 0; ty = 0; apply(); };
  const show = (n) => {
    i = (n + imgs.length) % imgs.length;
    big.src = imgs[i].currentSrc || imgs[i].src;
    big.alt = imgs[i].alt;
    count.textContent = `${i + 1} / ${imgs.length}`;
    lb.querySelector(".lb-nav").style.visibility = imgs.length > 1 ? "visible" : "hidden";
    reset();
  };
  const open = (n) => { lastFocus = document.activeElement; show(n); lb.hidden = false; document.documentElement.style.overflow = "hidden"; lb.querySelector(".lb-close").focus(); };
  const close = () => { lb.hidden = true; document.documentElement.style.overflow = ""; lastFocus?.focus(); };
  imgs.forEach((im, n) => im.addEventListener("click", () => open(n)));
  lb.querySelector(".lb-close").onclick = close;
  lb.querySelector(".lb-prev").onclick = () => show(i - 1);
  lb.querySelector(".lb-next").onclick = () => show(i + 1);
  document.addEventListener("keydown", (e) => {
    if (lb.hidden) return;
    if (e.key === "Escape") close();
    if (e.key === "ArrowLeft") show(i - 1);
    if (e.key === "ArrowRight") show(i + 1);
  });
  // Load the full-size photo (not the thumbnail) when opened.
  big.addEventListener("load", () => {
    const full = imgs[i].src.replace(/\/t$/, "");
    if (big.src !== full && !big.src.endsWith(full)) big.src = full;
  });
  big.addEventListener("pointerdown", (e) => { last = { x: e.clientX, y: e.clientY }; startX = e.clientX; moved = false; big.setPointerCapture(e.pointerId); });
  big.addEventListener("pointermove", (e) => {
    if (!last) return;
    const dx = e.clientX - last.x, dy = e.clientY - last.y;
    if (Math.abs(e.clientX - startX) > 6) moved = true;
    if (z > 1) { tx += dx; ty += dy; apply(); }
    last = { x: e.clientX, y: e.clientY };
  });
  big.addEventListener("pointerup", (e) => {
    const swipe = e.clientX - startX;
    last = null;
    if (z === 1 && Math.abs(swipe) > 50) return show(i + (swipe < 0 ? 1 : -1));
    if (moved) return;
    if (z > 1) return reset();
    // Zoom ×2.5 centred on the tapped point.
    const r = big.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    z = 2.5; tx = -px * (z - 1); ty = -py * (z - 1); apply();
  });
})();

// Quantity stepper: − / + buttons, clamped to stock
document.querySelectorAll("[data-stepper]").forEach((st) => {
  const input = st.querySelector("input");
  const [minus, plus] = st.querySelectorAll("button");
  const min = +input.min || 1, max = +input.max || 10;
  const sync = () => {
    let v = parseInt(input.value, 10);
    if (!Number.isFinite(v)) return;
    v = Math.min(max, Math.max(min, v));
    input.value = v; minus.disabled = v <= min; plus.disabled = v >= max;
  };
  st.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-step]"); if (!b) return;
    input.value = (parseInt(input.value, 10) || min) + +b.dataset.step; sync();
  });
  input.addEventListener("input", sync);
  input.addEventListener("blur", () => { if (!input.value) input.value = min; sync(); });
  sync();
});

// Sticky buy bar: shown while the main buttons are out of view (and never over the last line of the page).
(() => {
  const bar = document.getElementById("buybar"), buy = document.querySelector(".product .buy");
  if (!bar || !buy || !("IntersectionObserver" in window)) return;
  let buyGone = false, footSeen = false;
  const sync = () => { bar.hidden = !(buyGone && !footSeen); document.body.classList.toggle("has-buybar", !bar.hidden); };
  // Shown whenever the main buttons are off screen, above or below (on phones they can start below the first screen).
  new IntersectionObserver(([e]) => { buyGone = !e.isIntersecting; sync(); }).observe(buy);
  // Hide only at the very end of the page (the footer gets extra bottom padding while the bar shows).
  const foot = document.querySelector(".foot .copy") || document.querySelector(".foot");
  if (foot) new IntersectionObserver(([e]) => { footSeen = e.isIntersecting; sync(); }).observe(foot);
  // Hide while typing (phone keyboard open).
  document.addEventListener("focusin", (e) => { if (e.target.matches("input, textarea, select")) bar.classList.add("kb"); });
  document.addEventListener("focusout", () => bar.classList.remove("kb"));
})();

// Photo counter on the swipeable gallery ("1 / 4").
(() => {
  const g = document.querySelector(".gallery"), imgs = g ? g.querySelectorAll("img") : [];
  if (imgs.length < 2) return;
  const c = document.createElement("span");
  c.className = "g-count"; c.setAttribute("aria-hidden", "true");
  g.parentElement.append(c);
  const upd = () => (c.textContent = `${Math.round(g.scrollLeft / g.clientWidth) + 1} / ${imgs.length}`);
  g.addEventListener("scroll", upd, { passive: true }); upd();
})();

// Recently viewed: remembered on this phone (shown on the homepage).
(() => {
  const id = document.getElementById("seen-id")?.textContent.trim();
  if (!/^\d+$/.test(id || "")) return;
  const ids = (document.cookie.match(/(?:^|;\s*)tm_seen=([0-9,]*)/)?.[1] || "").split(",").filter((x) => x && x !== id);
  ids.push(id);
  document.cookie = `tm_seen=${ids.slice(-8).join(",")}; Path=/; Max-Age=2592000; SameSite=Lax; Secure`;
})();
