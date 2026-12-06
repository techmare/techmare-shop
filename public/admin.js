// Backoffice UI. Plain JS, no build step, no inline scripts (strict CSP).
const CFG = JSON.parse(document.getElementById("tm-config").textContent);
const { user, csrf, shop, delay } = CFG;
// Order statuses are stored in French (the store's language); the backoffice shows them in English.
const STATUSES = ["nouvelle", "confirmée", "expédiée", "livrée", "annulée"];
const STATUS_EN = { nouvelle: "New", "confirmée": "Confirmed", "expédiée": "Shipped", "livrée": "Delivered", "annulée": "Cancelled" };
const categories = { boitier: "Cameras (incl. action cams)", objectif: "Lenses", audio: "Audio", eclairage: "Lighting", support: "Tripods & gimbals", accessoire: "Accessories" };
// Subcategories per category (shown in the store menu). Empty = worked out from the name.
const TYPES = {
  boitier: { hybride: "Mirrorless", reflex: "DSLR", action: "Action / vlog camera" },
  objectif: { zoom: "Zoom", fixe: "Prime" },
  audio: { micro: "Microphone" },
  eclairage: { led: "LED light", flash: "Flash" },
  support: { trepied: "Tripod", stabilisateur: "Gimbal / stabiliser" },
  accessoire: { batterie: "Battery", carte: "Memory card", sac: "Bag", filtre: "Filter" },
};
const MOUNTS = { "sony-e": "Sony E", "canon-rf": "Canon RF", "canon-ef": "Canon EF", "nikon-z": "Nikon Z", "nikon-f": "Nikon F", "fujifilm-x": "Fujifilm X" };
const SENSORS = { ff: "Full frame", apsc: "APS-C" };
const grades = { "": "— choose —", "comme-neuf": "Like new", excellent: "Excellent", bon: "Good", use: "Well used" };
const conditions = { neuf: "New", occasion: "Used" };
const app = document.getElementById("app");
// Tab state. Declared before the first tab is drawn: opening the backoffice straight on #orders or #reviews
// used to fail with "Cannot access 'orderFilter' before initialization".
let orderFilter = { status: "", q: "" };
let productFilter = { q: "", view: "all" };
let reviewFilter = "pending";
let buyFilter = "";
let showAllSessions = false;
let auditShown = 40, auditSec = false;
const tabsEl = document.getElementById("tabs");
const isOwner = user.role === "owner";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (n) => (n == null ? "" : Number(n).toLocaleString("en-US"));
const intl = (p) => { const d = String(p).replace(/\D/g, ""); return d.startsWith("0") ? "212" + d.slice(1) : d; };
const title = (s) => String(s ?? "").trim().toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
const when = (s) => (s ? new Date(s.replace(" ", "T") + "Z").toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : "—");

async function api(path, opts = {}) {
  const res = await fetch("/api/admin" + path, {
    method: opts.method || "GET",
    headers: { "content-type": "application/json", "X-CSRF-Token": csrf },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
  });
  if (res.status === 401) { location.reload(); throw new Error("Session expired"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong");
  return data;
}

function toast(msg, bad) {
  const t = document.createElement("div");
  t.className = "toast" + (bad ? " bad" : "");
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 2800);
}

// ---------- Navigation ----------
const TABS = [
  ["dashboard", "Dashboard", showDashboard],
  ["orders", "Orders", showOrders],
  ["products", "Products", showProducts],
  ["reviews", "Reviews", showReviews],
  ["buyins", "Buy-ins", showBuyins],
  ...(isOwner ? [["team", "Team", showTeam]] : []),
  ["security", "Security", showSecurity],
  ...(isOwner ? [["storefront", "Storefront", showStorefront]] : []),
  ...(isOwner ? [["settings", "Settings", showSettings]] : []),
  ...(isOwner ? [["audit", "Activity log", showAudit]] : []),
];

function go(tab) {
  const t = TABS.find((x) => x[0] === tab) || TABS[0];
  tabsEl.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.tab === t[0]));
  tabsEl.querySelector("button.on")?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  window.scrollTo(0, 0);
  history.replaceState(null, "", "#" + t[0]);
  app.innerHTML = `<p class="empty">Loading…</p>`;
  t[2]().catch((e) => (app.innerHTML = `<p class="error">${esc(e.message)}</p>`));
}

if (user.must_change) {
  tabsEl.remove();
  showForcedPassword();
} else {
  tabsEl.innerHTML = TABS.map(([k, label]) => `<button data-tab="${k}">${label}<span class="badge" hidden></span></button>`).join("");
  tabsEl.querySelectorAll("button").forEach((b) => (b.onclick = () => go(b.dataset.tab)));
  go(location.hash.slice(1) || "dashboard");
  // A link to another tab (e.g. /admin#products from a Telegram alert) while the backoffice is already open.
  addEventListener("hashchange", () => { const t = location.hash.slice(1); if (TABS.some((x) => x[0] === t) && !tabsEl.querySelector(`button.on[data-tab="${t}"]`)) go(t); });
  refreshBadges();
}

// Red counters on the tabs for things that need you: new orders, reviews to moderate, buy-in requests, restock alerts.
async function refreshBadges(s) {
  try {
    s = s || (await api("/stats"));
    const set = (tab, n) => { const b = tabsEl?.querySelector(`[data-tab="${tab}"] .badge`); if (b) { b.textContent = n; b.hidden = !n; } };
    set("orders", s.byStatus.nouvelle || 0);
    set("reviews", s.todo.reviews);
    set("buyins", s.todo.buyins);
    set("products", s.todo.alerts_ready);
  } catch {}
}

// ---------- Dashboard ----------
async function showDashboard() {
  const s = await api("/stats");
  const n = (k) => s.byStatus[k] || 0;
  refreshBadges(s);
  const t = s.todo;
  const todo = [
    t.alerts_ready && `<button class="todo" data-tab-go="products">🔔 <b>${t.alerts_ready}</b> customer${t.alerts_ready > 1 ? "s" : ""} waiting for an item that's back in stock</button>`,
    t.reviews && `<button class="todo" data-tab-go="reviews">⭐ <b>${t.reviews}</b> review${t.reviews > 1 ? "s" : ""} to moderate</button>`,
    t.buyins && `<button class="todo" data-tab-go="buyins">💬 <b>${t.buyins}</b> new buy-in request${t.buyins > 1 ? "s" : ""}</button>`,
  ].filter(Boolean);
  app.innerHTML = `
  <div class="bar"><h2>Hi ${esc(user.name)} 👋</h2></div>
  <div class="kpis">
    <button class="kpi${n("nouvelle") ? " alert" : ""}" data-status-go="nouvelle"><span>To confirm</span><b>${n("nouvelle")}</b></button>
    <button class="kpi" data-status-go="confirmée"><span>To ship</span><b>${n("confirmée")}</b></button>
    <button class="kpi" data-status-go="expédiée"><span>Out for delivery</span><b>${n("expédiée")}</b></button>
    <div class="kpi"><span>Collected this month</span><b>${fmt(s.month.revenue)} DH</b><small>${s.month.n} delivered</small></div>
    <button class="kpi" data-tab-go="products"><span>Products in stock</span><b>${s.stock.in_stock}</b><small>of ${s.stock.products} online${t.sold_out ? ` · ${t.sold_out} sold out` : ""}</small></button>
    <div class="kpi"><span>Stock value</span><b>${fmt(s.stock.stock_value)} DH</b></div>
  </div>
  ${todo.length ? `<div class="todos">${todo.join("")}</div>` : ""}
  <div class="bar"><h2>Latest orders</h2><button class="linkbtn" data-tab-go="orders">See all →</button></div>
  ${s.recent.length ? `<div class="list">${s.recent.map(orderCard).join("")}</div>` : `<p class="empty">No orders yet.</p>`}`;
  app.querySelectorAll("[data-status-go]").forEach((b) => (b.onclick = () => { orderFilter = { status: b.dataset.statusGo, q: "" }; go("orders"); }));
  app.querySelectorAll("[data-tab-go]").forEach((b) => (b.onclick = () => { if (b.dataset.tabGo === "products") productFilter.view = t.alerts_ready ? "waiting" : "all"; go(b.dataset.tabGo); }));
  bindOrderSelects();
}

// ---------- Orders ----------
async function showOrders() {
  const params = new URLSearchParams(Object.entries(orderFilter).filter(([, v]) => v));
  const orders = await api("/orders?" + params);
  app.innerHTML = `
  <div class="bar"><h2>Orders</h2></div>
  <div class="filters">
    <input type="search" id="oq" placeholder="Ref, name, phone, city…" value="${esc(orderFilter.q)}">
    <select id="os"><option value="">All statuses</option>${STATUSES.map((s) => `<option value="${s}"${s === orderFilter.status ? " selected" : ""}>${STATUS_EN[s]}</option>`).join("")}</select>
  </div>
  ${orders.length ? `<div class="list">${orders.map(orderCard).join("")}</div>` : `<p class="empty">No orders found.</p>`}`;
  let timer;
  app.querySelector("#oq").oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { orderFilter.q = e.target.value.trim(); showOrders(); }, 400); };
  app.querySelector("#os").onchange = (e) => { orderFilter.status = e.target.value; showOrders(); };
  bindOrderSelects();
}

function orderCard(o) {
  return `<div class="item" data-status="${esc(o.status)}">
    <div class="item-head"><b>${esc(o.ref)}</b><span class="muted">${when(o.created_at)}</span></div>
    <div class="item-title">${(o.items || []).length > 1
      ? `${o.items.length} items · <b>${fmt(o.total ?? o.price)} DH</b>`
      : `${esc(o.product_name)} · <b>${fmt(o.total ?? o.price)} DH</b>`}</div>
    ${o.delivery_fee != null ? `<div class="muted">Delivery: ${o.delivery_fee ? fmt(o.delivery_fee) + " DH" : "free"} (included)</div>` : ""}
    ${(o.items || []).length > 1 ? `<ul class="items">${o.items.map((i) => `<li>${esc(i.name)}${i.qty > 1 ? ` ×${i.qty}` : ""} <span class="muted">${fmt(i.price * i.qty)} DH</span></li>`).join("")}</ul>` : ""}
    <div>${esc(o.customer_name)} — ${esc(title(o.city))}${o.address ? ", " + esc(o.address) : ""}</div>
    ${o.note ? `<div class="muted">📝 ${esc(o.note)}</div>` : ""}
    <div class="item-actions">
      <a class="mini" href="tel:${esc(o.phone.replace(/[^\d+]/g, ""))}">📞 ${esc(o.phone)}</a>
      ${waTemplate(o)}
      ${NEXT[o.status] ? `<button class="mini next" data-next="${o.id}" data-to="${NEXT[o.status][0]}">${NEXT[o.status][1]}</button>` : ""}
      <select data-order="${o.id}" aria-label="Status">${STATUSES.map((s) => `<option value="${s}"${s === o.status ? " selected" : ""}>${STATUS_EN[s]}</option>`).join("")}</select>
    </div>
    ${o.review_token ? reviewAsk(o) : ""}
  </div>`;
}

// The usual next step for each status, as one button.
const NEXT = { nouvelle: ["confirmée", "✓ Mark confirmed"], "confirmée": ["expédiée", "Mark shipped →"], "expédiée": ["livrée", "Mark delivered ✓"] };

// One-tap WhatsApp messages to the customer, in French, adapted to the order status.
function waTemplate(o) {
  const first = o.customer_name.split(" ")[0];
  const items = (o.items || []).map((i) => `${i.name}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", ") || o.product_name;
  const total = fmt(o.total ?? o.price);
  const fee = o.delivery_fee == null ? " (+ frais de livraison selon votre ville)" : o.delivery_fee ? ` (livraison ${fmt(o.delivery_fee)} DH incluse)` : " (livraison offerte)";
  const T = {
    nouvelle: ["WhatsApp: confirm order",
      `Bonjour ${first}, ici ${shop} 👋\nNous avons bien reçu votre commande ${o.ref} : ${items}.\nTotal à payer à la livraison : ${total} DH${fee}.\nLivraison à ${o.city} sous ${delay}.\n\nPouvez-vous confirmer votre commande et votre adresse ? Merci !`],
    "confirmée": ["WhatsApp: confirmed",
      `Bonjour ${first}, votre commande ${o.ref} est confirmée ✅\nElle est en préparation, on vous prévient dès l'envoi. Merci pour votre confiance !`],
    "expédiée": ["WhatsApp: shipped",
      `Bonjour ${first}, votre commande ${o.ref} est en route 🚚\nLe livreur vous appellera avant de passer. Vous pourrez ouvrir le colis et tester le matériel avant de payer ${total} DH.\nSuivi : ${location.origin}/suivi`],
    "annulée": ["WhatsApp",
      `Bonjour ${first}, au sujet de votre commande ${o.ref} :`],
  };
  const [label, text] = T[o.status] || ["WhatsApp", `Bonjour ${first}, `];
  return `<a class="mini wa" href="https://wa.me/${intl(o.phone)}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${label}</a>`;
}

// After delivery: one tap to ask the customer for a review on WhatsApp (message in French for them).
function reviewAsk(o) {
  const link = `${location.origin}/avis/${o.review_token}`;
  const msg = `Bonjour ${o.customer_name.split(" ")[0]}, merci pour votre commande ${o.ref} ! Votre avis nous aide beaucoup : ${link}`;
  return `<div class="review-ask"><span class="muted">Delivered — ask for a review:</span>
    <a class="mini wa" href="https://wa.me/${intl(o.phone)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Send review link</a></div>`;
}

async function setStatus(id, status) {
  if (status === "annulée" && !confirm("Cancel this order? Its items go back in stock.")) return false;
  await api(`/orders/${id}`, { method: "PATCH", body: { status } });
  toast(`Marked ${STATUS_EN[status].toLowerCase()} ✓`);
  go(location.hash.slice(1) || "orders"); // redraw: new WhatsApp message, next button, review link
  refreshBadges();
  return true;
}
function bindOrderSelects() {
  app.querySelectorAll("select[data-order]").forEach((s) => {
    const was = s.value;
    s.addEventListener("change", async () => {
      try { if (!(await setStatus(s.dataset.order, s.value))) s.value = was; } catch (e) { toast(e.message, true); s.value = was; }
    });
  });
  app.querySelectorAll("[data-next]").forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    try { await setStatus(b.dataset.next, b.dataset.to); } catch (e) { toast(e.message, true); b.disabled = false; }
  }));
}

// ---------- Products ----------
const PVIEWS = {
  all: ["All", () => true],
  stock: ["In stock", (p) => p.active && p.stock > 0],
  sold: ["Sold out", (p) => p.active && p.stock <= 0],
  hidden: ["Hidden", (p) => !p.active],
  waiting: ["🔔 Waiting", (p) => p.waiting > 0],
};
const pnorm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
async function showProducts() {
  const all = await api("/products");
  const q = pnorm(productFilter.q);
  const products = all.filter(PVIEWS[productFilter.view][1]).filter((p) => !q || q.split(/\s+/).every((w) => pnorm(`${p.brand} ${p.name} ${categories[p.category]}`).includes(w)));
  app.innerHTML = `
    <div class="bar"><h2>Products</h2><button class="primary" id="add">+ Add</button></div>
    ${isOwner ? `<div class="demo-bar">${products.some((p) => p.demo)
      ? `<span class="muted">Demo products are online (tagged “demo”). Remove them before sharing the store.</span><span class="row-btns"><button class="mini wa" id="photo-finder">Find real photos</button><button class="mini" id="demo-add">Finish loading</button><button class="mini danger" id="demo-rm">Remove demo products</button></span>`
      : `<span class="muted">Want the store to look full while you photograph real stock?</span><button class="mini" id="demo-add">Add demo products</button>`}</div>` : ""}
    <div class="filters one"><input type="search" id="pq" placeholder="Search products…" value="${esc(productFilter.q)}" aria-label="Search products"></div>
    <div class="seg">${Object.entries(PVIEWS).map(([k, [label, f]]) => { const c = all.filter(f).length; return k !== "all" && !c && k !== productFilter.view ? "" : `<button data-view="${k}" class="${k === productFilter.view ? "on" : ""}">${label} <span class="n">${c}</span></button>`; }).join("")}</div>
    ${products.length ? "" : `<p class="empty">${all.length ? "No products match." : "No products yet. Add your first one!"}</p>`}
    <div class="list">${products
      .map(
        (p) => `<button class="item prod" data-id="${p.id}">
        <div class="pthumb">${p.cover ? `<img src="/img/${p.cover}/t" alt="" loading="lazy">` : ""}</div>
        <div>
          <div class="item-title">${esc(p.name)}</div>
          <div class="muted">${fmt(p.price)} DH · ${esc(conditions[p.condition])} · ${p.stock > 0 ? `stock ${p.stock}` : `<span class="tag off">Sold out</span>`}${p.active ? "" : ` <span class="tag">Hidden</span>`}${p.demo ? ` <span class="tag">demo</span>` : ""}${p.condition === "occasion" && !p.own_photos ? ` <span class="tag warn">No own photos</span>` : ""}${p.condition === "occasion" && !p.inspection ? ` <span class="tag">Not inspected</span>` : ""}${p.waiting ? ` <span class="tag warn">🔔 ${p.waiting} waiting</span>` : ""}</div>
        </div>
      </button>`
      )
      .join("")}</div>`;
  app.querySelector("#add").onclick = () => editProduct(null);
  let pt;
  const pq = app.querySelector("#pq");
  pq.oninput = () => { clearTimeout(pt); pt = setTimeout(() => { productFilter.q = pq.value; showProducts().then(() => { const i = app.querySelector("#pq"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 250); };
  app.querySelectorAll("[data-view]").forEach((b) => (b.onclick = () => { productFilter.view = b.dataset.view; showProducts(); }));
  const demoAdd = app.querySelector("#demo-add"), demoRm = app.querySelector("#demo-rm"), finder = app.querySelector("#photo-finder");
  if (finder) finder.onclick = () => showPhotoFinder(products.filter((p) => p.demo));
  if (demoAdd) demoAdd.onclick = async () => {
    demoAdd.disabled = true;
    try {
      // A few products per request (free-plan limits), until all are in.
      for (let i = 0; i < 20; i++) {
        const r = await api("/demo", { method: "POST" });
        demoAdd.textContent = `Adding… ${r.loaded}/${r.total}`;
        if (!r.remaining) { toast(`All ${r.total} demo products are in ✓`); break; }
      }
      go("products");
    } catch (e) { toast(e.message + " — tap again to resume", true); demoAdd.disabled = false; demoAdd.textContent = "Resume loading"; }
  };
  if (demoRm) demoRm.onclick = async () => {
    if (!confirm("Remove all demo products? Real products are not touched.")) return;
    try { const r = await api("/demo", { method: "DELETE" }); toast(`${r.removed} demo products removed`); go("products"); }
    catch (e) { toast(e.message, true); }
  };
  app.querySelectorAll(".prod").forEach((b) => (b.onclick = async () => editProduct(await api(`/products/${b.dataset.id}`))));
}

function editProduct(p) {
  const isNew = !p;
  p = p || { category: "boitier", condition: "occasion", stock: 1, active: 1, images: [] };
  let images = (p.images || []).map((id) => ({ id }));
  const opt = (obj, val) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === val ? " selected" : ""}>${v}</option>`).join("");

  app.innerHTML = `
  <div class="bar"><button class="linkbtn" id="back">← Products</button><h2>${isNew ? "New product" : "Edit product"}</h2></div>
  <form class="order" id="pf">
    <p class="warnbox" id="photo-warn" hidden>No photos of this unit yet: customers see “Photo d'illustration”. Add your own photos of this exact item so buyers can trust it.</p>
    <div class="photos" id="photos"></div>
    <label class="addphoto">+ Add photos<input type="file" accept="image/*" multiple hidden id="files"></label>
    <label>Name<input name="name" required maxlength="120" value="${esc(p.name)}" placeholder="A7 III + 28-70mm"></label>
    <div class="two">
      <label>Brand<input name="brand" maxlength="40" value="${esc(p.brand)}" placeholder="Sony"></label>
      <label>Category<select name="category" id="pcat">${opt(categories, p.category)}</select></label>
    </div>
    <div class="two">
      <label><span>Subcategory <small>(store menu)</small></span><select name="type" id="ptype"></select></label>
      <label class="mount-only"><span>Lens mount</span><select name="mount">${opt({ "": `Auto${p.auto?.mount ? ` (${MOUNTS[p.auto.mount]})` : ""}`, ...MOUNTS }, p.mount || "")}</select></label>
    </div>
    <div class="two mount-only">
      <label><span>Sensor</span><select name="sensor">${opt({ "": `Auto${p.auto?.sensor ? ` (${SENSORS[p.auto.sensor]})` : ""}`, ...SENSORS }, p.sensor || "")}</select></label>
      <span></span>
    </div>
    <label class="compat-only"><span>Fits these cameras <small>(shown as “Compatible avec”)</small></span><input name="compat" maxlength="300" value="${esc(p.compat || "")}" placeholder="A7 III, A7 IV, FX3"></label>
    <div class="two">
      <label>Condition<select name="condition" id="cond">${opt(conditions, p.condition)}</select></label>
      <label>Shutter count<input name="shutter_count" type="number" min="0" inputmode="numeric" value="${p.shutter_count ?? ""}" placeholder="used only"></label>
    </div>
    <fieldset class="used-only" id="used-box">
      <legend>Used item</legend>
      <div class="two">
        <label><span>Cosmetic grade <small>(shown to customers)</small></span><select name="grade">${opt(grades, p.grade || "")}</select></label>
        <label><span>New price <small>(DH, for “you save”)</small></span><input name="new_price" type="number" min="0" inputmode="numeric" value="${p.new_price ?? ""}" placeholder="e.g. 24900"></label>
      </div>
      <label><span>Notes on this unit <small>(in French: small scratch, missing cap…)</small></span><textarea name="notes" rows="2" maxlength="600" placeholder="Petite rayure sur le capot, invisible sur les photos. Bouchon arrière manquant.">${esc(p.notes || "")}</textarea></label>
      <div class="insp" id="insp"></div>
    </fieldset>
    <div class="two">
      <label>Price (DH)<input name="price" type="number" min="0" inputmode="numeric" required value="${p.price ?? ""}"></label>
      <label><span>Old price <small>(struck out)</small></span><input name="old_price" type="number" min="0" inputmode="numeric" value="${p.old_price ?? ""}"></label>
    </div>
    <div class="two">
      <label>Stock<input name="stock" type="number" min="0" inputmode="numeric" value="${p.stock ?? 1}"></label>
      <label>Visibility<select name="active"><option value="1"${p.active ? " selected" : ""}>Online</option><option value="0"${p.active ? "" : " selected"}>Hidden</option></select></label>
    </div>
    <label>Description<textarea name="description" rows="6" maxlength="4000" placeholder="Shown to customers in French: condition, what's included, warranty…">${esc(p.description)}</textarea></label>
    <label><span>Spec sheet <small>(one per line, “Label : value”, in French)</small></span><textarea name="specs" rows="5" maxlength="2000" placeholder="Capteur : plein format 33 Mpx&#10;Vidéo : 4K 60p 10 bits&#10;Monture : Sony E&#10;Poids : 658 g">${esc(p.specs || "")}</textarea></label>
    <div class="savebar"><button type="submit" id="save">${isNew ? "Publish" : "Save"}</button></div>
    ${isNew ? "" : `<div class="row-btns"><button type="button" class="mini wa" id="one-photo">Find free photos</button><a class="mini" href="/p/${esc(p.slug)}" target="_blank">View page</a>${isOwner ? `<button type="button" class="mini danger" id="del">Delete</button>` : ""}</div>`}
  </form>`;

  const photos = app.querySelector("#photos");
  // Used items: warn (never block) while every photo is an imported illustration.
  const credited = new Set((p.credits || []).map((c) => c.id));
  const syncPhotoWarn = () => {
    const own = images.filter((i) => !i.id || !credited.has(i.id)).length;
    app.querySelector("#photo-warn").hidden = !(app.querySelector("#cond")?.value === "occasion" && own === 0);
  };
  const drawPhotos = () => {
    photos.innerHTML = images
      .map(
        (img, i) => `<div class="ph-item">
        <img src="${img.id ? `/img/${img.id}/t` : img.preview}" alt="">
        ${i === 0 ? `<span class="cover">Cover</span>` : `<button type="button" data-first="${i}" title="Make cover photo">★</button>`}
        <button type="button" data-rm="${i}" class="rm" title="Remove">×</button>
      </div>`
      )
      .join("");
    syncPhotoWarn();
    photos.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { images.splice(+b.dataset.rm, 1); drawPhotos(); }));
    photos.querySelectorAll("[data-first]").forEach((b) => (b.onclick = () => { images.unshift(images.splice(+b.dataset.first, 1)[0]); drawPhotos(); }));
  };
  drawPhotos();

  app.querySelector("#files").onchange = async (e) => {
    for (const file of e.target.files) {
      if (images.length >= 8) { toast("8 photos maximum", true); break; }
      try { images.push(await compress(file)); } catch { toast("Couldn't read this photo", true); }
      drawPhotos();
    }
    e.target.value = "";
  };

  const catSel = app.querySelector("#pcat"), typeSel = app.querySelector("#ptype");
  const syncCat = () => {
    const c = catSel.value, auto = p.auto?.type && TYPES[c]?.[p.auto.type] && p.category === c ? ` (${TYPES[c][p.auto.type]})` : "";
    typeSel.innerHTML = opt({ "": `Auto${auto}`, ...(TYPES[c] || {}) }, p.category === c ? p.type || "" : "");
    app.querySelectorAll(".mount-only").forEach((el) => (el.hidden = !["boitier", "objectif"].includes(c)));
    app.querySelector(".compat-only").hidden = c !== "accessoire";
  };
  // Inspection checklist for used items: one line per check of this category (see src/inspection.js).
  let insp = {};
  try { insp = JSON.parse(p.inspection || "null") || {}; } catch {}
  insp.checks = insp.checks || {};
  const inspBox = app.querySelector("#insp");
  const readInsp = () => {
    inspBox.querySelectorAll("[data-ck]").forEach((sel) => {
      const k = sel.dataset.ck, note = inspBox.querySelector(`[data-cn="${k}"]`).value.trim();
      if (sel.value) insp.checks[k] = [sel.value, sel.value === "na" ? "" : note]; else delete insp.checks[k];
    });
    insp.date = inspBox.querySelector("#insp-date")?.value || "";
  };
  const drawInsp = () => {
    const list = CFG.checklists[catSel.value] || [];
    inspBox.innerHTML = `<div class="insp-head"><b>Inspection</b><span class="muted">${isNew ? "Inventory ref given when saved" : `Inventory ref <b>TM-U${String(p.id).padStart(4, "0")}</b>`}</span></div>
      <label><span>Inspected on</span><input type="date" id="insp-date" value="${esc(insp.date || "")}"></label>
      ${list.map(([k, en]) => {
        const [r, note] = insp.checks[k] || ["", ""];
        return `<div class="chk"><label><span>${esc(en)}</span><select data-ck="${k}">${opt({ "": "— not checked —", ...CFG.results }, r)}</select></label>
          <input data-cn="${k}" maxlength="160" value="${esc(note || "")}" placeholder="${r === "defect" ? "Describe the defect, in French (required)" : "Note, in French (optional)"}"${!r || r === "na" ? " hidden" : ""}></div>`;
      }).join("")}
      <p class="fine left">Only what you record here is shown to customers, in French. “Defect” needs a short description.</p>`;
    inspBox.querySelectorAll("[data-ck]").forEach((sel) => sel.addEventListener("change", () => { readInsp(); drawInsp(); }));
  };
  catSel.addEventListener("change", () => { readInsp(); drawInsp(); });
  drawInsp();
  catSel.addEventListener("change", syncCat); syncCat();
  const condSel = app.querySelector("#cond"), usedBox = app.querySelector("#used-box");
  const syncUsed = () => { usedBox.hidden = condSel.value !== "occasion"; syncPhotoWarn(); };
  condSel.addEventListener("change", syncUsed); syncUsed();
  let dirty = false;
  app.querySelector("#pf").addEventListener("input", () => (dirty = true));
  app.querySelector("#files").addEventListener("change", () => (dirty = true));
  photos.addEventListener("click", (e) => { if (e.target.closest("button")) dirty = true; });
  app.querySelector("#back").onclick = () => { if (!dirty || confirm("Leave without saving your changes?")) go("products"); };
  if (!isNew) showWaiting(p);
  const one = app.querySelector("#one-photo");
  if (one) one.onclick = () => showPhotoFinder([p]);
  const del = app.querySelector("#del");
  if (del) del.onclick = async () => {
    if (!confirm("Delete this product?")) return;
    try { await api(`/products/${p.id}`, { method: "DELETE" }); toast("Deleted"); go("products"); } catch (e) { toast(e.message, true); }
  };

  app.querySelector("#pf").onsubmit = async (e) => {
    e.preventDefault();
    const btn = app.querySelector("#save");
    btn.disabled = true; btn.textContent = "Saving…";
    const body = Object.fromEntries(new FormData(e.target));
    body.active = body.active === "1";
    readInsp();
    const missing = Object.entries(insp.checks).find(([, [r, n]]) => r === "defect" && !n);
    if (body.condition === "occasion" && missing) {
      toast("Describe each defect before saving", true);
      inspBox.querySelector(`[data-cn="${missing[0]}"]`)?.focus();
      btn.disabled = false; btn.textContent = isNew ? "Publish" : "Save";
      return;
    }
    body.inspection = body.condition === "occasion" ? JSON.stringify({ date: insp.date, checks: insp.checks }) : "";
    body.images = images.map((i) => (i.id ? { id: i.id } : { data: i.data, thumb: i.thumb, mid: i.mid, mime: i.mime }));
    try {
      await api(isNew ? "/products" : `/products/${p.id}`, { method: isNew ? "POST" : "PUT", body });
      toast(isNew ? "Product published ✓" : "Saved ✓");
      go("products");
    } catch (err) {
      toast(err.message, true);
      btn.disabled = false; btn.textContent = isNew ? "Publish" : "Save";
    }
  };
}

// Shrink photos on the phone before upload: a 1400px WebP for product pages
// and a 480px square thumbnail for the grid. Keeps pages fast and the free database small.
function render(bmp, maxSide, square) {
  const c = document.createElement("canvas");
  let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
  if (square) { const side = Math.min(sw, sh); sx = (sw - side) / 2; sy = (sh - side) / 2; sw = sh = side; }
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  c.width = Math.round(sw * scale);
  c.height = Math.round(sh * scale);
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}
function encode(canvas, q) {
  const url = canvas.toDataURL("image/webp", q);
  return url.startsWith("data:image/webp") ? url : canvas.toDataURL("image/jpeg", q + 0.02);
}
async function compress(file) {
  const bmp = await createImageBitmap(file);
  const full = encode(render(bmp, 1400, false), 0.8);
  const mime = full.slice(5, full.indexOf(";"));
  let thumb = encode(render(bmp, 480, true), 0.72);
  if (!thumb.startsWith("data:" + mime)) thumb = render(bmp, 480, true).toDataURL(mime, 0.74);
  let mid = encode(render(bmp, 800, false), 0.78);
  if (!mid.startsWith("data:" + mime)) mid = render(bmp, 800, false).toDataURL(mime, 0.8);
  return { data: full.split(",")[1], thumb: thumb.split(",")[1], mid: mid.split(",")[1], mime, preview: thumb };
}

// ---------- Reviews ----------
const starStr = (n) => "★".repeat(n) + "☆".repeat(5 - n);
async function showReviews() {
  const list = await api("/reviews?status=" + reviewFilter);
  app.innerHTML = `
  <div class="bar"><h2>Reviews</h2></div>
  <div class="seg">${["pending", "approved", "hidden"].map((k) => `<button data-f="${k}" class="${k === reviewFilter ? "on" : ""}">${{ pending: "To moderate", approved: "Published", hidden: "Hidden" }[k]}</button>`).join("")}</div>
  <p class="fine left">Only customers with a delivered order can leave a review (they get a private link). Publish honest reviews, including negative ones: hide only abuse, spam or personal data.</p>
  ${list.length ? "" : `<p class="empty">Nothing here.</p>`}
  <div class="list">${list
    .map(
      (r) => `<div class="item">
      <div class="item-head"><b class="stars-txt">${starStr(r.rating)}</b><span class="muted">${when(r.created_at)}</span></div>
      ${r.text ? `<div>“${esc(r.text)}”</div>` : `<div class="muted">(no comment)</div>`}
      ${r.has_photo ? `<a href="/api/admin/reviews/${r.id}/photo" target="_blank"><img class="rev-photo" src="/api/admin/reviews/${r.id}/photo" alt="Customer photo" loading="lazy"></a>` : ""}
      <div class="muted">${esc(r.name)} · ${esc(r.city || "")} · ${esc(r.ref)} · ${esc(r.product_name)}</div>
      <div class="item-actions">
        ${r.status !== "approved" ? `<button class="mini wa" data-rv="${r.id}" data-s="approved">Publish</button>` : ""}
        ${r.status !== "hidden" ? `<button class="mini danger" data-rv="${r.id}" data-s="hidden">Hide</button>` : ""}
      </div>
    </div>`
    )
    .join("")}</div>`;
  app.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { reviewFilter = b.dataset.f; showReviews(); }));
  app.querySelectorAll("[data-rv]").forEach((b) => (b.onclick = async () => {
    try { await api(`/reviews/${b.dataset.rv}`, { method: "PATCH", body: { status: b.dataset.s } }); toast(b.dataset.s === "approved" ? "Published ✓" : "Hidden"); showReviews(); }
    catch (e) { toast(e.message, true); }
  }));
}

// ---------- Customers waiting for a sold item ("Prévenez-moi") ----------
async function showWaiting(p) {
  const list = await api(`/alerts?product=${p.id}`);
  if (!list.length) return;
  const open = list.filter((a) => !a.notified_at);
  const box = document.createElement("div");
  box.className = "order waiting";
  const msg = (a) => `Bonjour${a.name ? " " + a.name : ""}, bonne nouvelle ! ${p.brand ? p.brand + " " : ""}${p.name} est disponible chez ${shop} : ${location.origin}/p/${p.slug}\nPaiement à la livraison, vous testez avant de payer.`;
  box.innerHTML = `<h2>Waiting customers <span class="tag warn">${open.length}</span></h2>
    <p class="fine left">They asked to be told when this item (or a similar one) is available. ${p.stock > 0 ? "It's in stock: send them the message." : "Set the stock above 0, then message them."}</p>
    <div class="list">${list.map((a) => `<div class="item"${a.notified_at ? ' data-status="annulée"' : ""}>
      <div class="item-head"><b>${esc(a.name || "—")} · ${esc(a.phone)}</b><span class="muted">${when(a.created_at)}</span></div>
      <div class="item-actions">${a.notified_at ? `<span class="muted">Told ${when(a.notified_at)}</span>` : `
        <a class="mini wa" data-tell="${a.id}" href="https://wa.me/${intl(a.phone)}?text=${encodeURIComponent(msg(a))}" target="_blank" rel="noopener">WhatsApp: it's back</a>
        <button class="mini" data-done="${a.id}">Mark as told</button>`}</div></div>`).join("")}</div>`;
  app.append(box);
  box.querySelectorAll("[data-done], [data-tell]").forEach((b) => b.addEventListener("click", async () => {
    await api(`/alerts/${b.dataset.done || b.dataset.tell}/notified`, { method: "POST" });
    if (b.dataset.done) { toast("Marked as told"); editProduct(await api(`/products/${p.id}`)); }
  }));
}

// ---------- Free photos from Wikimedia Commons ----------
function showPhotoFinder(list) {
  app.innerHTML = `
  <div class="bar"><button class="linkbtn" id="back">← Products</button><h2>Real photos</h2></div>
  <p class="fine left">Free-licensed photos from Wikimedia Commons. The author and licence come straight from Wikimedia, and the credit is shown under the photo on the product page, as the licence requires. Tap a photo to use it; it replaces the drawing.</p>
  <div class="list" id="pf-list">${list.map((p) => `<div class="item" id="pf-${p.id}"><div class="item-head"><b>${esc(p.brand)} ${esc(p.name)}</b><span class="muted">Searching…</span></div><div class="cands"></div></div>`).join("")}</div>`;
  app.querySelector("#back").onclick = () => go("products");
  (async () => {
    for (const p of list) {
      const box = document.getElementById(`pf-${p.id}`);
      if (!box) return; // left the page
      try {
        const r = await api(`/commons/candidates?product=${p.id}`);
        box.querySelector(".muted").textContent = r.candidates.length ? `${r.candidates.length} free photo${r.candidates.length > 1 ? "s" : ""}` : "No free photo found — keeps the drawing";
        box.querySelector(".cands").innerHTML = r.candidates.map((c, i) => `<button class="cand" data-i="${i}" title="${esc(c.title)}">
          <img src="${esc(c.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">
          <span>${esc(c.author)} · ${esc(c.license)}</span></button>`).join("");
        box.querySelectorAll(".cand").forEach((b) => (b.onclick = async () => {
          const c = r.candidates[+b.dataset.i];
          b.disabled = true; b.classList.add("busy");
          try {
            await api("/commons/import", { method: "POST", body: { product_id: p.id, title: c.title } });
            b.classList.remove("busy"); b.classList.add("done");
            toast("Photo added ✓");
          } catch (e) { b.disabled = false; b.classList.remove("busy"); toast(e.message, true); }
        }));
      } catch (e) { box.querySelector(".muted").textContent = e.message; }
    }
  })();
}

// ---------- Buy-in requests ("Vendez votre matériel") ----------
const BUY_EN = { new: "New", contacted: "Contacted", bought: "Bought", declined: "Declined" };
async function showBuyins() {
  const list = await api("/sell?status=" + buyFilter);
  app.innerHTML = `
  <div class="bar"><h2>Buy-in requests</h2></div>
  <p class="fine left">People who want to sell you their gear (from the “Vendez votre matériel” page). Ask them for photos on WhatsApp, then make an offer.</p>
  <div class="seg"><button data-f="" class="${!buyFilter ? "on" : ""}">All</button>${Object.entries(BUY_EN).map(([k, v]) => `<button data-f="${k}" class="${k === buyFilter ? "on" : ""}">${v}</button>`).join("")}</div>
  ${list.length ? "" : `<p class="empty">No requests yet.</p>`}
  <div class="list">${list
    .map((r) => {
      const msg = `Bonjour ${r.name.split(" ")[0]}, merci pour votre demande ${r.ref} (${r.model}). Pouvez-vous nous envoyer quelques photos ?`;
      return `<div class="item">
      <div class="item-head"><b>${esc(r.model)}</b><span class="muted">${when(r.created_at)}</span></div>
      <div class="muted">${esc(categories[r.category] || r.category)} · ${esc(r.condition || "")}${r.shutter_count != null ? ` · ${fmt(r.shutter_count)} shutter` : ""}${r.asking_price ? ` · asks <b>${fmt(r.asking_price)} DH</b>` : ""}</div>
      ${r.accessories ? `<div class="muted">Includes: ${esc(r.accessories)}</div>` : ""}
      ${r.note ? `<div class="muted">📝 ${esc(r.note)}</div>` : ""}
      <div>${esc(r.name)} — ${esc(r.city)} · <span class="muted">${esc(r.ref)}</span></div>
      <div class="item-actions">
        <a class="mini" href="tel:${esc(r.phone.replace(/[^\d+]/g, ""))}">📞 ${esc(r.phone)}</a>
        <a class="mini wa" href="https://wa.me/${intl(r.phone)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">WhatsApp</a>
        <select data-buy="${r.id}">${Object.entries(BUY_EN).map(([k, v]) => `<option value="${k}"${k === r.status ? " selected" : ""}>${v}</option>`).join("")}</select>
      </div>
    </div>`;
    })
    .join("")}</div>`;
  app.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { buyFilter = b.dataset.f; showBuyins(); }));
  app.querySelectorAll("[data-buy]").forEach((sel) => (sel.onchange = async () => {
    try { await api(`/sell/${sel.dataset.buy}`, { method: "PATCH", body: { status: sel.value } }); toast("Updated"); } catch (e) { toast(e.message, true); }
  }));
}

// ---------- Settings (owner): delivery fees ----------
async function showSettings() {
  const st = await api("/settings");
  app.innerHTML = `
  <div class="bar"><h2>Settings</h2></div>
  <div class="order">
    <h2>Show in Google ${st.indexing ? `<span class="tag ok">On</span>` : `<span class="tag off">Hidden</span>`}</h2>
    <p class="fine left">${st.indexing
      ? "Search engines can list your store. Turn this off if you want it hidden again."
      : "Your store is hidden from Google and other search engines (good while it's a concept or has demo products). People with the link can still open it."}</p>
    <button class="${st.indexing ? "mini danger" : "primary"}" id="idx">${st.indexing ? "Hide from Google" : "Show in Google"}</button>
  </div>
  <form class="order" id="sf">
    <h2>Delivery fees</h2>
    <p class="fine left">Shown to customers in the cart as soon as they type their city, and added to the order total. Leave everything empty to keep saying “fees given on the confirmation call”.</p>
    <div class="two">
      <label><span>Default fee <small>(DH, all other cities)</small></span><input name="delivery_default" type="number" min="0" inputmode="numeric" value="${esc(st.delivery_default)}" placeholder="e.g. 40"></label>
      <label><span>Free delivery from <small>(DH, optional)</small></span><input name="delivery_free_over" type="number" min="0" inputmode="numeric" value="${esc(st.delivery_free_over)}" placeholder="e.g. 3000"></label>
    </div>
    <label><span>Price per city <small>(one per line: City = fee)</small></span><textarea name="delivery_cities" rows="8" placeholder="Agadir = 20&#10;Marrakech = 30&#10;Casablanca = 35&#10;Ouarzazate = 40">${esc(st.delivery_cities)}</textarea></label>
    <button type="submit">Save</button>
  </form>
  <div class="order">
    <h2>Telegram alerts</h2>
    <p class="fine left">New orders, reviews and buy-in requests are sent to your Telegram. Send a test to check it's working.</p>
    <button class="primary" id="tg">Send test alert</button>
    <p class="fine left" id="tg-r" role="status"></p>
  </div>`;
  app.querySelector("#tg").onclick = async (e) => {
    const out = app.querySelector("#tg-r");
    e.target.disabled = true; out.textContent = "Sending…";
    try {
      const r = await api("/telegram-test", { method: "POST" });
      const why = (x) => /unauthorized/i.test(x) ? "The bot token is wrong or was revoked. Copy the current token from @BotFather into TELEGRAM_BOT_TOKEN."
        : /chat not found/i.test(x) ? "Chat not found. Check TELEGRAM_CHAT_ID (1255393024 style number) and press Start in your bot."
        : /not found/i.test(x) ? "Telegram doesn't recognise the token's format. In Cloudflare, set TELEGRAM_BOT_TOKEN to the token alone, like 123456789:AAH… (from @BotFather), then Deploy."
        : /blocked/i.test(x) ? "You blocked the bot. Unblock it in Telegram and press Start."
        : x;
      out.textContent = r.ok ? "Sent ✓ Check your Telegram."
        : !r.has_token || !r.has_chat ? `Not set up: missing ${[!r.has_token && "TELEGRAM_BOT_TOKEN", !r.has_chat && "TELEGRAM_CHAT_ID"].filter(Boolean).join(" and ")} in Cloudflare (Settings → Variables and Secrets, then Deploy).`
        : `Telegram refused: ${why(r.error)}`;
    } catch (err) { out.textContent = err.message; }
    e.target.disabled = false;
  };
  app.querySelector("#idx").onclick = async () => {
    if (!st.indexing && !confirm("Let Google list the store? Remove demo products first if it's going live for real.")) return;
    try { await api("/settings", { method: "PUT", body: { indexing: !st.indexing } }); toast(st.indexing ? "Hidden from Google" : "Visible to Google ✓"); showSettings(); }
    catch (e) { toast(e.message, true); }
  };
  app.querySelector("#sf").onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    const bad = body.delivery_cities.split("\n").map((l) => l.trim()).filter((l) => l && !/^[^=:]+[=:]\s*\d+\s*(dh)?$/i.test(l));
    if (bad.length && !confirm(`These lines will be ignored (use "City = fee"):\n\n${bad.join("\n")}\n\nSave anyway?`)) return;
    try { const r = await api("/settings", { method: "PUT", body }); toast(`Saved ✓ (${r.rules.cities.length} cities)`); }
    catch (err) { toast(err.message, true); }
  };
}

// ---------- Storefront (owner): homepage sections, hero, promo banner, featured products, links, business claims ----------
async function showStorefront() {
  const [{ values: v, sections }, products] = await Promise.all([api("/storefront"), api("/products")]);
  const online = products.filter((p) => p.active);
  const withPhoto = online.filter((p) => p.cover);
  const label = (p) => `${p.brand ? p.brand + " " : ""}${p.name} · ${fmt(p.price)} DH${p.stock > 0 ? "" : " (sold out)"}`;
  const photoSelect = (name, cur, none) => `<select name="${name}"><option value="">${none}</option>${withPhoto.map((p) => `<option value="${p.id}"${String(p.id) === String(cur) ? " selected" : ""}>${esc(label(p))}</option>`).join("")}</select>`;
  let order = (v.site_sections || "").split(",").filter((k) => sections[k]);
  const all = Object.keys(sections);
  let sec = order.concat(all.filter((k) => !order.includes(k))).map((k) => ({ k, on: order.includes(k) }));
  let featured = (v.site_featured || "").split(",").filter(Boolean).map(Number).filter((id) => online.some((p) => p.id === id));
  app.innerHTML = `
  <div class="bar"><h2>Storefront</h2><a class="mini" href="/" target="_blank" rel="noopener">View homepage</a></div>
  <form id="sfm">
  <div class="order">
    <h2>Announcement bar</h2>
    <p class="fine left">One short line at the very top of every store page. Only write what you really offer. Empty = no bar.</p>
    <label><span>Text</span><input name="site_announce" maxlength="140" value="${esc(v.site_announce)}"></label>
  </div>
  <div class="order">
    <h2>Hero (top of the homepage)</h2>
    <label><span>Title</span><input name="site_hero_title" maxlength="120" value="${esc(v.site_hero_title)}"></label>
    <label><span>Text</span><textarea name="site_hero_text" rows="2" maxlength="240">${esc(v.site_hero_text)}</textarea></label>
    <label><span>Photo <small>(taken from one of your products)</small></span>${photoSelect("site_hero_product", v.site_hero_product, "Automatic: one of your own products (demo items are skipped)")}</label>
  </div>
  <div class="order">
    <h2>Homepage sections</h2>
    <p class="fine left">Tick what to show and use the arrows to change the order. Sections with nothing to show hide themselves (for example reviews until you have enough).</p>
    <ol class="sec-list" id="secs"></ol>
  </div>
  <div class="order">
    <h2>Featured products</h2>
    <p class="fine left">Shown as “Meilleures ventes” when products have real sales in the last 90 days, otherwise as “Notre sélection” using the products you tick here, in the order you tick them. Nothing ticked and no sales = the section hides.</p>
    <input class="pick-search" type="search" placeholder="Filter products…" aria-label="Filter products">
    <div class="pick-list" id="feat"></div>
  </div>
  <div class="order">
    <h2>Promotional banner</h2>
    <p class="fine left">Only for a real offer. It shows between the dates you set (leave dates empty for no limit).</p>
    <label class="tick"><input type="checkbox" name="site_promo_on"${v.site_promo_on === "1" ? " checked" : ""}> <span>Show the banner</span></label>
    <label><span>Heading</span><input name="site_promo_title" maxlength="120" value="${esc(v.site_promo_title)}"></label>
    <label><span>Text</span><textarea name="site_promo_text" rows="2" maxlength="240">${esc(v.site_promo_text)}</textarea></label>
    <div class="two">
      <label><span>Button text</span><input name="site_promo_cta" maxlength="40" value="${esc(v.site_promo_cta)}" placeholder="e.g. Voir les offres"></label>
      <label><span>Button link <small>(/page or https://…)</small></span><input name="site_promo_url" maxlength="200" value="${esc(v.site_promo_url)}" placeholder="/bonnes-affaires"></label>
    </div>
    <label><span>Photo</span>${photoSelect("site_promo_product", v.site_promo_product, "No photo")}</label>
    <div class="two">
      <label><span>From</span><input type="date" name="site_promo_from" value="${esc(v.site_promo_from)}"></label>
      <label><span>Until</span><input type="date" name="site_promo_to" value="${esc(v.site_promo_to)}"></label>
    </div>
  </div>
  <div class="order">
    <h2>Brand order</h2>
    <p class="fine left">Brands in “Shop by brand” and the menu. Write them in the order you want (one per line); brands you leave out follow, sorted by stock. Only brands with products in stock appear.</p>
    <textarea name="site_brands" rows="4" placeholder="Sony&#10;Canon&#10;Nikon">${esc((v.site_brands || "").split(",").filter(Boolean).join("\n"))}</textarea>
  </div>
  <div class="order">
    <h2>Links and contact</h2>
    <p class="fine left">Leave a link empty and its icon is hidden (no more links to the Instagram homepage).</p>
    <div class="two">
      <label><span>Instagram profile</span><input name="site_instagram" type="url" value="${esc(v.site_instagram)}" placeholder="https://www.instagram.com/…"></label>
      <label><span>TikTok profile</span><input name="site_tiktok" type="url" value="${esc(v.site_tiktok)}" placeholder="https://www.tiktok.com/@…"></label>
    </div>
    <label><span>WhatsApp hours <small>(shown next to the number)</small></span><input name="site_wa_hours" maxlength="60" value="${esc(v.site_wa_hours)}" placeholder="e.g. 7j/7, 9h à 21h"></label>
  </div>
  <div class="order">
    <h2>Warranty</h2>
    <p class="fine left">The one place the warranty is set. Every page, the FAQ, product pages and the homepage use these numbers.</p>
    <div class="two">
      <label><span>New gear (months)</span><input name="site_warranty_new" type="number" min="1" max="60" inputmode="numeric" value="${esc(v.site_warranty_new)}"></label>
      <label><span>Used gear (months)</span><input name="site_warranty_used" type="number" min="1" max="60" inputmode="numeric" value="${esc(v.site_warranty_used)}"></label>
    </div>
  </div>
  <div class="order">
    <h2>New gear claim (French)</h2>
    <p class="fine left">Shown to customers only when filled in. Write only what is true for your business.</p>
    <label><span>New gear note <small>(product pages of new items)</small></span><input name="site_new_note" maxlength="120" value="${esc(v.site_new_note)}" placeholder="e.g. Neuf, original, dans son emballage d'origine."></label>
  </div>
  <div class="savebar"><button type="submit">Save storefront</button></div>
  </form>`;
  const secEl = app.querySelector("#secs");
  const drawSecs = () => {
    secEl.innerHTML = sec.map((s, i) => `<li><label class="tick"><input type="checkbox" data-i="${i}"${s.on ? " checked" : ""}> <span>${esc(sections[s.k])}</span></label>
      <span class="sec-move"><button type="button" class="mini" data-up="${i}" aria-label="Move up"${i ? "" : " disabled"}>↑</button><button type="button" class="mini" data-down="${i}" aria-label="Move down"${i < sec.length - 1 ? "" : " disabled"}>↓</button></span></li>`).join("");
  };
  secEl.onclick = (e) => {
    const up = e.target.closest("[data-up]"), down = e.target.closest("[data-down]");
    const i = up ? +up.dataset.up : down ? +down.dataset.down : -1;
    if (i < 0) return;
    const j = up ? i - 1 : i + 1;
    [sec[i], sec[j]] = [sec[j], sec[i]];
    drawSecs();
    secEl.querySelector(`[data-${up ? "up" : "down"}="${j}"]`)?.focus();
  };
  secEl.onchange = (e) => { const i = e.target.dataset.i; if (i != null) sec[+i].on = e.target.checked; };
  drawSecs();
  const featEl = app.querySelector("#feat");
  let filter = "";
  const drawFeat = () => {
    const list = online.filter((p) => !filter || label(p).toLowerCase().includes(filter));
    featEl.innerHTML = list.length ? list.map((p) => {
      const n = featured.indexOf(p.id);
      return `<label class="tick pick"><input type="checkbox" value="${p.id}"${n >= 0 ? " checked" : ""}> <span>${n >= 0 ? `<b class="pick-n">${n + 1}</b> ` : ""}${esc(label(p))}</span></label>`;
    }).join("") : `<p class="fine left">No product matches.</p>`;
  };
  featEl.onchange = (e) => {
    const id = +e.target.value;
    featured = featured.filter((x) => x !== id);
    if (e.target.checked) featured.push(id);
    drawFeat();
  };
  app.querySelector(".pick-search").oninput = (e) => { filter = e.target.value.trim().toLowerCase(); drawFeat(); };
  drawFeat();
  app.querySelector("#sfm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = Object.fromEntries([...fd.entries()].filter(([k]) => k.startsWith("site_")));
    body.site_promo_on = fd.get("site_promo_on") ? "1" : "";
    body.site_sections = sec.filter((s) => s.on).map((s) => s.k).join(",");
    body.site_featured = featured.join(",");
    body.site_brands = String(body.site_brands || "").split("\n").map((x) => x.trim()).filter(Boolean).join(",");
    if (body.site_promo_on && !body.site_promo_title) { toast("Add a heading to show the banner", true); return; }
    try { await api("/storefront", { method: "PUT", body }); toast("Saved ✓ The store updates within a minute."); }
    catch (err) { toast(err.message, true); }
  };
}

// ---------- Team (owner) ----------
async function showTeam() {
  const users = await api("/users");
  app.innerHTML = `
  <div class="bar"><h2>Team</h2></div>
  <div class="list">${users
    .map(
      (u) => `<div class="item">
      <div class="item-head"><b>${esc(u.name)}</b><span class="tag ${u.role}">${u.role === "owner" ? "Owner" : "Staff"}</span></div>
      <div class="muted">${esc(u.email)}</div>
      <div class="muted">Last sign-in: ${when(u.last_login)} · 2FA ${u.totp_enabled ? "✓" : "✗"}${u.must_change ? " · temporary password" : ""}${u.locked_until && u.locked_until > Date.now() ? " · 🔒 locked" : ""}</div>
      ${u.id === user.id ? "" : `<div class="item-actions"><button class="mini" data-reset="${u.id}">Reset password</button><button class="mini danger" data-del="${u.id}">Remove</button></div>`}
    </div>`
    )
    .join("")}</div>
  <form class="order" id="uf">
    <h2>Add a team member</h2>
    <p class="fine left">They get a temporary password and must choose their own at first sign-in. Staff can only manage orders and products.</p>
    <div class="two">
      <label>Name<input name="name" required maxlength="60"></label>
      <label>Role<select name="role"><option value="staff">Staff</option><option value="owner">Owner</option></select></label>
    </div>
    <label>Email<input name="email" type="email" required></label>
    <label><span>Temporary password <small>(10 characters min.)</small></span><input name="password" required minlength="10" autocomplete="new-password"></label>
    <button type="submit">Create account</button>
  </form>`;
  app.querySelector("#uf").onsubmit = async (e) => {
    e.preventDefault();
    try { await api("/users", { method: "POST", body: Object.fromEntries(new FormData(e.target)) }); toast("Account created ✓"); showTeam(); }
    catch (err) { toast(err.message, true); }
  };
  app.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => {
    if (!confirm("Remove this account? They will be signed out everywhere.")) return;
    try { await api(`/users/${b.dataset.del}`, { method: "DELETE" }); toast("Account removed"); showTeam(); } catch (e) { toast(e.message, true); }
  }));
  app.querySelectorAll("[data-reset]").forEach((b) => (b.onclick = async () => {
    const pw = prompt("New temporary password (10 characters min.):");
    if (!pw) return;
    try { await api(`/users/${b.dataset.reset}/reset`, { method: "POST", body: { password: pw } }); toast("Password reset"); showTeam(); } catch (e) { toast(e.message, true); }
  }));
}

// ---------- Security (my account) ----------
function passwordForm(title, intro = "") {
  return `<form class="order" id="pwf">
    <h2>${title}</h2>${intro}
    <label>Current password<input type="password" name="current" required autocomplete="current-password"></label>
    ${user.totp_enabled ? `<label>2FA code<input name="code" inputmode="numeric" maxlength="7" required autocomplete="one-time-code"></label>` : ""}
    <label><span>New password <small>(10 characters min.)</small></span><input type="password" name="password" required minlength="10" autocomplete="new-password"></label>
    <label>Confirm<input type="password" name="confirm" required minlength="10" autocomplete="new-password"></label>
    <button type="submit">Change password</button>
  </form>`;
}
function bindPasswordForm(after) {
  app.querySelector("#pwf").onsubmit = async (e) => {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(e.target));
    if (b.password !== b.confirm) return toast("Passwords don't match", true);
    try { await api("/me/password", { method: "POST", body: b }); toast("Password changed ✓"); after(); }
    catch (err) { toast(err.message, true); }
  };
}

function showForcedPassword() {
  app.innerHTML = passwordForm("Choose your password", `<p class="fine left">Your account uses a temporary password. Choose your own to continue.</p>`);
  bindPasswordForm(() => location.reload());
}

async function showSecurity() {
  const [sessions, apps] = await Promise.all([api("/me/sessions"), api("/apps")]);
  app.innerHTML = `
  <div class="bar"><h2>Security</h2></div>
  <div class="order">
    <h2>Two-step verification (2FA) ${user.totp_enabled ? `<span class="tag ok">On</span>` : `<span class="tag off">Off</span>`}</h2>
    <p class="fine left">${user.totp_enabled
      ? "A code from your app is required every time you sign in."
      : "Recommended: even if someone steals your password, they can't get in without your phone."}</p>
    <div id="twofa">${user.totp_enabled
      ? `<button class="mini danger" id="tfoff">Turn off 2FA</button>`
      : `<button class="primary" id="tfstart">Turn on 2FA</button>`}</div>
  </div>
  ${passwordForm("Change my password", `<p class="fine left">Your other devices will be signed out.</p>`)}
  <div class="bar"><h2>Signed-in devices <span class="muted">${sessions.length}</span></h2>${sessions.length > 1 ? `<button class="mini danger" id="killall">Sign out all others</button>` : ""}</div>
  <div class="list">${sessions
    .slice(0, showAllSessions ? 999 : 5)
    .map(
      (s) => `<div class="item">
      <div class="item-head"><b>${esc(device(s.user_agent))}</b>${s.current ? `<span class="tag ok">This device</span>` : `<button class="mini danger" data-kill="${s.id}">Sign out</button>`}</div>
      <div class="muted">${esc(s.ip)} · since ${when(s.created_at)}</div>
    </div>`
    )
    .join("")}</div>
  ${sessions.length > 5 && !showAllSessions ? `<button class="linkbtn more" id="moresess">Show ${sessions.length - 5} more</button>` : ""}`;
  app.insertAdjacentHTML("beforeend", `
  <div class="bar"><h2>Connected apps</h2></div>
  <p class="fine left">Apps like Claude that you allowed to manage the store through the MCP server (${esc(location.origin)}/mcp).</p>
  ${apps.length ? `<div class="list">${apps.map((a) => `<div class="item">
      <div class="item-head"><b>${esc(a.name || "App")}</b><button class="mini danger" data-app="${a.id}">Disconnect</button></div>
      <div class="muted">Connected ${when(a.created_at)} · last used ${when(a.last_used)}</div>
    </div>`).join("")}</div>` : `<p class="empty">No connected apps.</p>`}`);
  app.querySelectorAll("[data-app]").forEach((b) => (b.onclick = async () => {
    if (!confirm("Disconnect this app? It will lose access immediately.")) return;
    await api(`/apps/${b.dataset.app}`, { method: "DELETE" }); toast("App disconnected"); showSecurity();
  }));
  bindPasswordForm(showSecurity);
  const more = app.querySelector("#moresess");
  if (more) more.onclick = () => { showAllSessions = true; showSecurity(); };
  const killall = app.querySelector("#killall");
  if (killall) killall.onclick = async () => {
    if (!confirm("Sign out every other device? You stay signed in here.")) return;
    try { const r = await api("/me/sessions", { method: "DELETE" }); toast(`${r.removed} device${r.removed === 1 ? "" : "s"} signed out`); showSecurity(); } catch (e) { toast(e.message, true); }
  };
  app.querySelectorAll("[data-kill]").forEach((b) => (b.onclick = async () => { await api(`/me/sessions/${b.dataset.kill}`, { method: "DELETE" }); toast("Device signed out"); showSecurity(); }));

  const start = app.querySelector("#tfstart");
  if (start) start.onclick = async () => {
    const { secret, uri } = await api("/me/2fa/start", { method: "POST" });
    app.querySelector("#twofa").innerHTML = `
      <ol class="steps">
        <li>Install <b>Google Authenticator</b>, <b>Authy</b> or <b>2FAS</b>.</li>
        <li><a class="mini" href="${esc(uri)}">Open in the app</a> or enter this key:<code class="secret">${esc(secret.match(/.{1,4}/g).join(" "))}</code></li>
        <li>Enter the 6-digit code it shows:</li>
      </ol>
      <div class="two"><input id="tfcode" inputmode="numeric" maxlength="7" placeholder="123456" autocomplete="one-time-code"><button class="primary" id="tfok">Verify</button></div>`;
    app.querySelector("#tfok").onclick = async () => {
      try {
        await api("/me/2fa/enable", { method: "POST", body: { code: app.querySelector("#tfcode").value } });
        user.totp_enabled = 1; toast("2FA turned on ✓"); showSecurity();
      } catch (e) { toast(e.message, true); }
    };
  };
  const off = app.querySelector("#tfoff");
  if (off) off.onclick = async () => {
    const password = prompt("Your password:"); if (!password) return;
    const code = prompt("Current 2FA code:"); if (!code) return;
    try { await api("/me/2fa/disable", { method: "POST", body: { password, code } }); user.totp_enabled = 0; toast("2FA turned off"); showSecurity(); }
    catch (e) { toast(e.message, true); }
  };
}

function device(ua = "") {
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Mac OS/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Device";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return br ? `${br} · ${os}` : os;
}

// ---------- Audit log (owner) ----------
const ACTIONS = {
  "login.ok": "Signed in", "login.failed": "Failed sign-in", "login.locked": "Account locked", "login.bad2fa": "Wrong 2FA code",
  "logout": "Signed out", "setup.owner_created": "Owner account created", "password.changed": "Password changed",
  "2fa.enabled": "2FA turned on", "2fa.disabled": "2FA turned off", "session.revoked": "Device signed out",
  "product.created": "Product added", "product.updated": "Product edited", "product.deleted": "Product deleted",
  "order.status": "Order status changed", "user.created": "Team member added", "user.deleted": "Team member removed", "user.reset": "Password reset",
  "review.status": "Review moderated", "demo.loaded": "Demo products added", "settings.updated": "Settings changed", "photo.imported": "Photo imported", "buyin.status": "Buy-in request updated", "demo.removed": "Demo products removed", "app.connected": "App connected", "app.revoked": "App disconnected",
};
// Older Claude entries were logged as raw JSON: show just the field names (and short values).
const niceDetail = (d) => {
  if (!d.startsWith("{")) return d;
  const parts = [...d.matchAll(/"(\w+)":\s*("((?:[^"\\]|\\.)*)"?|[\d.]+|true|false|null)/g)].map(([, k, raw, str]) => (str !== undefined ? (str.length > 30 ? k : `${k}: ${str}`) : `${k}: ${raw}`));
  return parts.length ? "changed " + parts.join(", ") : d.slice(0, 80);
};
async function showAudit() {
  const all = await api("/audit");
  const isSec = (a) => /^(login|logout|password|2fa|session|setup|user|app)/.test(a);
  const filtered = auditSec ? all.filter((r) => isSec(r.action)) : all;
  const rows = filtered.slice(0, auditShown);
  app.innerHTML = `
  <div class="bar"><h2>Activity log</h2></div>
  <div class="seg"><button data-sec="0" class="${auditSec ? "" : "on"}">Everything</button><button data-sec="1" class="${auditSec ? "on" : ""}">Sign-ins & security</button></div>
  <div class="list">${rows
    .map(
      (r) => `<div class="item log ${r.action.startsWith("login.") && r.action !== "login.ok" ? "warn" : ""}">
      <div class="item-head"><b>${esc(ACTIONS[r.action] || (r.action.startsWith("mcp.") ? "Claude: " + r.action.slice(4).replace(/_/g, " ") : r.action))}</b><span class="muted">${when(r.created_at)}</span></div>
      <div class="muted">${esc(r.user_email)}${r.detail ? " · " + esc(niceDetail(r.detail)) : ""}${r.ip ? " · " + esc(r.ip) : ""}</div>
    </div>`
    )
    .join("")}</div>
  ${filtered.length > auditShown ? `<button class="linkbtn more" id="moreaudit">Show more</button>` : ""}`;
  app.querySelectorAll("[data-sec]").forEach((b) => (b.onclick = () => { auditSec = b.dataset.sec === "1"; auditShown = 40; showAudit(); }));
  const m = app.querySelector("#moreaudit");
  if (m) m.onclick = () => { auditShown += 60; showAudit(); };
}
