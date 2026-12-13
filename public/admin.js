// TECHMARE Operations (backoffice UI). Plain JS, no build step, no inline scripts (strict CSP).
const CFG = JSON.parse(document.getElementById("tm-config").textContent);
const { user, csrf, shop, delay } = CFG;
// Order statuses are stored in French (the store's language); the backoffice shows them in English.
// No packing step: a confirmed order goes to the courier. « échec » = delivery failed, « retournée » = parcel back.
const STATUSES = ["nouvelle", "confirmée", "expédiée", "livrée", "échec", "retournée", "annulée"];
const STATUS_EN = { nouvelle: "New", "confirmée": "Confirmed", "expédiée": "Out for delivery", "livrée": "Delivered", "annulée": "Cancelled", "échec": "Delivery failed", "retournée": "Returned" };
const STATUS_CLS = { nouvelle: "ac", "confirmée": "ink", "expédiée": "ink", "livrée": "ok", "annulée": "ne", "échec": "ba", "retournée": "ne" };
// Same moves as the server (src/db.js ORDER_MOVES). The server refuses anything else.
const MOVES = {
  nouvelle: [["confirmée", "Mark confirmed"], ["annulée", "Cancel…"]],
  "confirmée": [["expédiée", "Hand to courier"], ["annulée", "Cancel…"], ["nouvelle", "Back to new"]],
  "expédiée": [["livrée", "Mark delivered"], ["échec", "Delivery failed…"], ["confirmée", "Back to confirmed"]],
  "échec": [["expédiée", "Retry delivery"], ["retournée", "Parcel came back…"]],
  "livrée": [["expédiée", "Not delivered after all"]],
  "annulée": [["nouvelle", "Re-open"]],
  "retournée": [],
};
const PAY_EN = { attente: "Cash pending", coursier: "With the courier", "reçu": "Cash received" };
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
// Page state. Declared before the first page is drawn (opening straight on #orders used to fail).
let orderFilter = { status: "open", q: "" };
let productFilter = { q: "", view: "all" };
let reviewFilter = "pending";
let buyFilter = "";
let showAllSessions = false;
let todayDays = 30;
let stockPick = 0;
let productPage = 0, picked = new Set();
let reportRange = { days: 30 };
let auditQ = { q: "", who: "", kind: "" };
let mediaQ = { kind: "", q: "", page: 0 };
const tabsEl = document.getElementById("tabs");
// What this role may do (src/roles.js). The server checks every call; this only hides what can't be used.
const PERM = new Set(user.perms || []);
const may = (p) => PERM.has(p);

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (n) => (n == null ? "" : Number(n).toLocaleString("en-US"));
const intl = (p) => { const d = String(p).replace(/\D/g, "").replace(/^00(?=212)/, ""); return d.startsWith("0") ? "212" + d.slice(1) : d; };
const title = (s) => String(s ?? "").trim().toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
const when = (s) => (s ? new Date(s.replace(" ", "T") + "Z").toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : "—");
const ago = (s) => { if (!s) return ""; const m = Math.round((Date.now() - new Date(s.replace(" ", "T") + "Z")) / 60000); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${Math.floor(m / 1440)} d`; };
const ageMin = (s) => (s ? (Date.now() - new Date(s.replace(" ", "T") + "Z")) / 60000 : 0);
const chip = (text, cls = "ne") => `<span class="c ${cls}">${{ ok: "✓", wa: "!", ba: "×", ne: "○", ac: "●", ink: "■" }[cls] || ""} ${esc(text)}</span>`;
const head = (crumb, h, sub = "", actions = "") => `<div class="ph"><div><p class="m">${crumb}</p><h1>${h}</h1>${sub ? `<p class="ph-sub">${sub}</p>` : ""}</div>${actions ? `<div class="ph-act">${actions}</div>` : ""}</div>`;
const tbl = (cols, rows, right = []) => `<div class="tw"><table class="t"><thead><tr>${cols.map((c, i) => `<th${right.includes(i) ? ' class="r"' : ""}>${c}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
const tr = (cells, right = [], attrs = "") => `<tr${attrs}>${cells.map((c, i) => `<td${right.includes(i) ? ' class="r n"' : ""}>${c}</td>`).join("")}</tr>`;
const ref = (p) => (p.condition === "occasion" ? `TM-U${String(p.id).padStart(4, "0")}` : "");
const needsPhotos = (p) => p.condition === "occasion" && (p.demo || !(p.own_photos > 0));

async function api(path, opts = {}) {
  const res = await fetch("/api/admin" + path, {
    method: opts.method || "GET",
    headers: { "content-type": "application/json", "X-CSRF-Token": csrf },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
  });
  if (res.status === 401) { location.reload(); throw new Error("Session expired"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong"), { status: res.status });
  return data;
}

function toast(msg, bad) {
  const t = document.createElement("div");
  t.className = "toast" + (bad ? " bad" : "");
  t.setAttribute("role", bad ? "alert" : "status");
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 3200);
}

// CSV download (the session cookie and token stay in the request; nothing goes through a third party).
async function download(path) {
  const res = await fetch("/api/admin" + path, { headers: { "X-CSRF-Token": csrf }, credentials: "same-origin" });
  if (!res.ok) { const d = await res.json().catch(() => ({})); return toast(d.error || "Export failed", true); }
  const name = (res.headers.get("content-disposition") || "").match(/filename="([^"]+)"/)?.[1] || "export.csv";
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(await res.blob()), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(`${name} downloaded`);
}
const isoDay = (d) => d.toISOString().slice(0, 10);
// A small panel under the page title: dates (for orders and stock moves) and a Download button.
function exportPanel(kind, label, dated) {
  const old = app.querySelector("#xpanel");
  if (old) return old.remove();
  app.querySelector(".ph").insertAdjacentHTML("afterend", `<form class="k" id="xpanel"><div class="kb"><div class="xrow">
    ${dated ? `<label class="f">From<input type="date" name="from" value="${daysAgo(29)}" required></label><label class="f">To<input type="date" name="to" value="${daysAgo(0)}" required></label>` : ""}
    <button class="b p" type="submit">Download ${esc(label)} (CSV)</button></div>
    <p class="m">${kind === "orders" ? "Includes customer names, phones and addresses: keep the file private and delete it when you're done." : kind === "products" && !may("costs") ? "Costs and serials are not included for your role." : "Opens in Excel, Numbers or Google Sheets."}</p></div></form>`);
  app.querySelector("#xpanel").onsubmit = (e) => {
    e.preventDefault();
    const q = dated ? "?" + new URLSearchParams(Object.fromEntries(new FormData(e.target))) : "";
    download(`/export/${kind}.csv${q}`);
  };
}
const daysAgo = (n) => isoDay(new Date(Date.now() - n * 864e5));

// Phone layout: tables become stacked cards; each cell gets its column name (CSS shows it on small screens).
new MutationObserver(() => {
  app.querySelectorAll("table.t:not([data-l])").forEach((t) => {
    t.dataset.l = "1";
    const heads = [...t.querySelectorAll("thead th")].map((th) => th.textContent.trim());
    t.querySelectorAll("tbody tr").forEach((row) => [...row.children].forEach((td, i) => {
      if (!heads[i]) return;
      td.dataset.label = heads[i];
      if (!row.querySelector(".tdfirst")) td.classList.add("tdfirst"); // the row's title on phones
      // One box for the value, so a name and its sub-line stay together next to the label.
      const v = document.createElement("div");
      v.className = "tdv";
      v.append(...td.childNodes);
      td.append(v);
      if (!v.textContent.trim() && !v.querySelector("img,input,select,button")) td.classList.add("tdempty");
    }));
  });
}).observe(app, { childList: true, subtree: true });

// ---------- Navigation: sidebar groups; #page or #page/id in the address ----------
const NAV = [
  ["", [["today", "Today", showToday, may("orders") || may("products") || may("units")]]],
  ["Sell", [["orders", "Orders", showOrders, may("orders")], ["reviews", "Reviews", showReviews, may("reviews")]]],
  ["Stock", [["products", "Products", showProducts, may("products")], ["units", "Used units", showUnits, may("units")], ["inventory", "Inventory", showInventory, may("products")], ["buyins", "Buy-ins", showBuyins, may("buyins")], ["media", "Media", showMedia, may("products")]]],
  ["Storefront", [["storefront", "Homepage", showStorefront, may("content")], ["notes", "Notes", showNotes, may("content")], ["pages", "Pages", showPages, may("content")]]],
  ["Insight", [["reports", "Reports", showReports, may("orders")], ["audit", "Activity log", showAudit, may("audit")]]],
  ["Settings", [["settings", "Commerce", showSettings, may("commerce")], ["team", "Team & roles", showTeam, may("team")], ["security", "My security", showSecurity, true]]],
].map(([g, items]) => [g, items.filter((x) => x[3])]).filter(([, items]) => items.length);
const TABS = NAV.flatMap(([, items]) => items);
// Pages reached from another page (not in the sidebar): they light up their parent.
const SUB = { order: ["orders", (id) => showOrderDetail(+id)], unit: ["units", (id) => showUnit(+id)], intake: ["units", () => showIntake()], search: ["today", (q) => showSearch(decodeURIComponent(q || ""))], dashboard: ["today", () => showToday()], note: ["notes", (slug) => showNote(slug)] };

function go(target) {
  const [page, arg] = String(target || TABS[0][0]).split("/");
  const sub = SUB[page];
  const t = TABS.find((x) => x[0] === page) || (sub ? TABS.find((x) => x[0] === sub[0]) : null) || TABS[0];
  tabsEl.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.tab === t[0]));
  setMenu(false, t[1]);
  window.scrollTo(0, 0);
  history.replaceState(null, "", "#" + (sub || page === t[0] ? target : t[0]));
  app.innerHTML = `<p class="empty">Loading…</p>`;
  (sub && page !== t[0] ? sub[1](arg) : t[2]()).catch((e) => (app.innerHTML = `<p class="error">${esc(e.message)}</p>`));
}

// Phones: the menu is one button showing the current page; it opens the full grouped list.
const side = tabsEl.closest(".ops-side"), menuBtn = document.getElementById("menubtn");
function setMenu(open, label) {
  side.classList.toggle("open", open);
  menuBtn.setAttribute("aria-expanded", String(open));
  if (label) document.getElementById("menucur").textContent = label;
  document.body.classList.toggle("menu-open", open);
}
menuBtn.onclick = () => setMenu(!side.classList.contains("open"));
addEventListener("keydown", (e) => { if (e.key === "Escape" && side.classList.contains("open")) { setMenu(false); menuBtn.focus(); } });

if (user.must_change) {
  tabsEl.closest(".ops-side").hidden = true;
  showForcedPassword();
} else if (user.need_2fa) {
  // Owner and admin accounts can't do anything until two-step sign-in is on (the server refuses it too).
  tabsEl.closest(".ops-side").hidden = true;
  showSecurity();
} else {
  tabsEl.innerHTML = NAV.map(([g, items]) => `${g ? `<p class="ng">${g}</p>` : ""}${items.map(([k, label]) => `<button data-tab="${k}"><span>${label}</span><span class="badge" hidden></span></button>`).join("")}`).join("");
  tabsEl.querySelectorAll("button").forEach((b) => (b.onclick = () => go(b.dataset.tab)));
  go(location.hash.slice(1) || TABS[0][0]);
  // A link to another page (e.g. /admin#orders from a Telegram alert) while the backoffice is already open.
  addEventListener("hashchange", () => { const t = location.hash.slice(1); if (t && t !== (history.state || "")) go(t); });
  if (TABS.some((t) => t[0] === "today")) refreshBadges();
  const gs = document.getElementById("gsearch"), gq = document.getElementById("gq");
  gs.onsubmit = (e) => { e.preventDefault(); const q = gq.value.trim(); if (q) go("search/" + encodeURIComponent(q)); };
  // "/" focuses search from anywhere (not while typing in a field).
  addEventListener("keydown", (e) => { if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) { e.preventDefault(); gq.focus(); } });
}

// Counters on the sidebar for things that need someone: new orders, failed deliveries, reviews, buy-ins, restocks.
async function refreshBadges(t) {
  try {
    t = t || (await api("/today"));
    const set = (tab, n) => { const b = tabsEl?.querySelector(`[data-tab="${tab}"] .badge`); if (b) { b.textContent = n; b.hidden = !n; } };
    set("orders", (t.byStatus.nouvelle || 0) + (t.byStatus["échec"] || 0));
    set("reviews", t.reviews);
    set("buyins", t.buyins);
    set("inventory", t.alerts);
    set("units", t.usedNoPhotos + t.notInspected);
    // The phone menu button shows the total of what needs someone.
    const total = [...tabsEl.querySelectorAll(".badge")].reduce((a, b) => a + (b.hidden ? 0 : +b.textContent || 0), 0);
    const mb = document.getElementById("menubadge");
    if (mb) { mb.textContent = total; mb.hidden = !total; }
  } catch {}
}

// ---------- Today ----------
async function showToday() {
  const t = await api("/today?days=" + todayDays);
  refreshBadges(t);
  const n = (k) => t.byStatus[k] || 0;
  const oldest = t.waiting[0];
  const needs = [
    n("nouvelle") && ["ac", "Now", `${n("nouvelle")} order${n("nouvelle") > 1 ? "s" : ""} to confirm by phone`, oldest ? `Oldest waiting ${ago(oldest.created_at)} · ${t.waiting.map((w) => w.ref).join(", ")}` : "", "Open", () => { orderFilter = { status: "nouvelle", q: "" }; go("orders"); }],
    n("échec") && ["ba", "Issue", `${n("échec")} failed deliver${n("échec") > 1 ? "ies" : "y"}`, "Retry the delivery or record the parcel coming back", "Decide", () => { orderFilter = { status: "échec", q: "" }; go("orders"); }],
    n("confirmée") && ["ac", "Now", `${n("confirmée")} confirmed order${n("confirmée") > 1 ? "s" : ""} to hand to the courier`, "", "Open", () => { orderFilter = { status: "confirmée", q: "" }; go("orders"); }],
    t.usedNoPhotos && ["wa", "Blocked", `${t.usedNoPhotos} used unit${t.usedNoPhotos > 1 ? "s" : ""} can't be sold`, "No photos of the unit itself yet: hidden from the homepage, ordering blocked", "Open", () => { unitFilter = "photos"; go("units"); }],
    t.notInspected && ["wa", "Blocked", `${t.notInspected} used unit${t.notInspected > 1 ? "s" : ""} without an inspection`, "", "Inspect", () => { unitFilter = "awaiting"; go("units"); }],
    t.alerts && ["ne", "Later", `${t.alerts} customer${t.alerts > 1 ? "s" : ""} waiting for a restock`, "The item is back in stock: send the WhatsApp message", "Open", () => go("inventory")],
    t.buyins && ["ne", "Later", `${t.buyins} buy-in request${t.buyins > 1 ? "s" : ""}`, "Customers offering gear: reply with an offer or decline", "Review", () => go("buyins")],
    t.reviews && ["ne", "Later", `${t.reviews} review${t.reviews > 1 ? "s" : ""} to moderate`, "", "Moderate", () => go("reviews")],
  ].filter(Boolean);
  const pipe = [["New", n("nouvelle"), "ac", "nouvelle"], ["Confirmed", n("confirmée"), "ink", "confirmée"], ["Out for delivery", n("expédiée"), "ink", "expédiée"], ["Delivered · 7 days", t.delivered7, "ok", "livrée"], ["Failed", n("échec"), "ba", "échec"]];
  const s = t.sales;
  const avg = s.delivered ? Math.round(s.cash / s.delivered) : 0;
  const days = [...Array(30)].map((_, i) => { const d = new Date(Date.now() - (29 - i) * 86400000).toISOString().slice(0, 10); return { d, v: (t.perDay.find((x) => x.day === d) || {}).cash || 0 }; });
  const max = Math.max(1, ...days.map((x) => x.v));
  app.innerHTML = `
  ${head("Overview", "Today", new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }) + " · what needs you first, then how the shop is doing.")}
  <div class="g2">
    <section class="k"><div class="kh"><h2>Needs you</h2><span class="m">${needs.length} item${needs.length === 1 ? "" : "s"}</span></div>
      ${needs.length ? `<ul class="needs">${needs.map(([c, lab, tt, d, act], i) => `<li>${chip(lab, c)}<span><b>${esc(tt)}</b>${d ? `<br><span class="muted">${esc(d)}</span>` : ""}</span><button class="b q" data-need="${i}">${act} →</button></li>`).join("")}</ul>` : `<p class="empty">Nothing waiting. New orders appear here and on Telegram.</p>`}
    </section>
    <div class="stack">
      <section><div class="kh0"><h2>Order pipeline</h2><span class="m">live</span></div><div class="pipe">${pipe.map(([l, v, c, st]) => `<button data-pipe="${st}"><span class="m">${l}</span><b class="n ${v ? c : ""}">${v}</b></button>`).join("")}</div></section>
      <section class="k"><div class="kh"><h2>Sales</h2><div class="seg0">${[7, 30, 90].map((d) => `<button class="b ${d === todayDays ? "k" : "q"} sm" data-days="${d}">${d} days</button>`).join("")}</div></div>
        <div class="kpis4">
          <div><span class="m">Cash collected</span><b class="n">${fmt(s.cash)} DH</b><small>Delivered orders whose cash reached the shop, items + delivery, by date received</small></div>
          <div><span class="m">Orders placed</span><b class="n">${s.placed}</b><small>Orders created in the period, any status</small></div>
          <div><span class="m">Average order</span><b class="n">${avg ? fmt(avg) + " DH" : "—"}</b><small>Cash collected ÷ orders paid</small></div>
          <div><span class="m">Cancelled</span><b class="n">${s.cancelled}${s.placed ? ` · ${Math.round((s.cancelled / s.placed) * 100)} %` : ""}</b><small>Cancelled ÷ placed, by date placed</small></div>
        </div>
        <div class="kb"><p class="m">Cash received per day · last 30 days</p><div class="bars" role="img" aria-label="Cash received per day over the last 30 days">${days.map((x, i) => `<span title="${x.d}: ${fmt(x.v)} DH" data-h="${Math.max(2, Math.round((x.v / max) * 76))}"${i === 29 ? ' class="now"' : ""}></span>`).join("")}</div>
        <p class="fine">Cash on delivery counts only when the shop has the cash (order delivered + « cash received »). Placed or delivered-but-unpaid orders are not counted.</p></div>
      </section>
    </div>
  </div>
  <div class="g3">
    <section class="k"><div class="kh"><h2>Stock to watch</h2><span class="m">New items, 2 or fewer</span></div>${t.lowStock.length ? tbl(["Product", "Left"], t.lowStock.map((p) => tr([`<a href="#" data-prod="${p.id}">${esc(p.brand ? p.brand + " " : "")}${esc(p.name)}</a>`, `<b class="${p.stock ? "wa" : "ba"}">${p.stock}</b>`], [1]))) : `<p class="empty">Nothing low.</p>`}</section>
    ${t.recent.length ? `<section class="k"><div class="kh"><h2>Recent activity</h2>${may("audit") ? `<button class="linkbtn m" data-go="audit">Full log →</button>` : ""}</div><ul class="feed">${t.recent.map((r) => `<li><span class="m n">${when(r.created_at).split(", ")[1] || ""}</span><b>${esc((r.user_email || "store").split("@")[0])}</b><span>${esc(ACTIONS[r.action] || r.action)}${r.detail ? ` · ${esc(niceDetail(r.detail)).slice(0, 90)}` : ""}</span></li>`).join("")}</ul></section>` : ""}
  </div>`;
  // Bar heights through the DOM (inline style attributes are blocked by the CSP).
  app.querySelectorAll(".bars [data-h]").forEach((el) => (el.style.height = el.dataset.h + "px"));
  app.querySelectorAll("[data-need]").forEach((b) => (b.onclick = needs[+b.dataset.need][5]));
  app.querySelectorAll("[data-pipe]").forEach((b) => (b.onclick = () => { orderFilter = { status: b.dataset.pipe, q: "" }; go("orders"); }));
  app.querySelectorAll("[data-days]").forEach((b) => (b.onclick = () => { todayDays = +b.dataset.days; showToday(); }));
  app.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => go(b.dataset.go)));
  app.querySelectorAll("[data-prod]").forEach((a) => (a.onclick = async (e) => { e.preventDefault(); editProduct(await api(`/products/${a.dataset.prod}`)); }));
}

// ---------- Orders ----------
const ORDER_TABS = [["open", "Active"], ["nouvelle", "To confirm"], ["confirmée", "To send"], ["expédiée", "Out for delivery"], ["échec", "Issues"], ["livrée", "Delivered"], ["annulée,retournée", "Cancelled & returned"], ["", "All"]];
const NEXT = { nouvelle: ["confirmée", "Confirm"], "confirmée": ["expédiée", "Hand to courier"], "expédiée": ["livrée", "Delivered"], "échec": ["expédiée", "Retry"] };
async function showOrders() {
  const params = new URLSearchParams(Object.entries(orderFilter).filter(([, v]) => v));
  const [orders, t] = await Promise.all([api("/orders?" + params), api("/today")]);
  refreshBadges(t);
  const cnt = (k) => (k === "open" ? ["nouvelle", "confirmée", "expédiée", "échec"] : k ? k.split(",") : []).reduce((a, s) => a + (t.byStatus[s] || 0), 0);
  const items = (o) => (o.items || []).length > 1 ? `${esc(o.items[0].name)} + ${o.items.length - 1}` : esc(o.product_name);
  app.innerHTML = `
  ${head("Sell / Orders", "Orders", "Confirm, hand to the courier, deliver. Each row shows its next step.", `<button class="b q" id="oexp">Export CSV…</button>`)}
  <div class="tabsb" role="tablist">${ORDER_TABS.map(([k, l]) => `<button role="tab" aria-selected="${k === orderFilter.status}" data-st="${k}">${l}${k && !/livrée|annulée/.test(k) ? ` <span class="n">${cnt(k)}</span>` : ""}</button>`).join("")}</div>
  <div class="filters one"><input type="search" id="oq" placeholder="TM-… ref, name, phone or city" value="${esc(orderFilter.q)}" aria-label="Search orders"></div>
  ${orders.length ? `<section class="k">${tbl(["Order", "Placed", "Customer", "City", "Items", "Total", "Payment", "Status", "Waiting", "Next step"],
    orders.map((o) => tr([`<a href="#order/${o.id}" class="m strong">${esc(o.ref)}</a>`, when(o.created_at), esc(o.customer_name), esc(title(o.city)), items(o), `${fmt(o.total ?? o.price)} DH`,
      chip(PAY_EN[o.payment_status || "attente"], o.payment_status === "reçu" ? "ok" : "ne"), chip(STATUS_EN[o.status] || o.status, STATUS_CLS[o.status]),
      o.status === "nouvelle" ? `<span class="${ageMin(o.created_at) > 180 ? "wa strong" : ""}">${ago(o.created_at)}</span>` : "",
      NEXT[o.status] ? `<button class="b ${o.status === "nouvelle" ? "p" : "q"} sm" data-next="${o.id}" data-from="${o.status}" data-to="${NEXT[o.status][0]}">${NEXT[o.status][1]}</button>` : ""], [5], ` data-row="${o.id}"`)), [5])}</section>`
    : `<p class="empty">No orders here.</p>`}
  <p class="fine">Waiting turns amber after 3 h without confirmation. Cash on delivery stays « pending » until the shop has the courier's cash.</p>`;
  let timer;
  app.querySelector("#oexp").onclick = () => exportPanel("orders", "orders", true);
  app.querySelector("#oq").oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { orderFilter.q = e.target.value.trim(); showOrders().then(() => { const i = app.querySelector("#oq"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 400); };
  app.querySelectorAll("[data-st]").forEach((b) => (b.onclick = () => { orderFilter.status = b.dataset.st; showOrders(); }));
  app.querySelectorAll("[data-row]").forEach((r) => (r.onclick = (e) => { if (!e.target.closest("button,a")) go("order/" + r.dataset.row); }));
  app.querySelectorAll("[data-next]").forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    try { await move(+b.dataset.next, b.dataset.from, b.dataset.to); showOrders(); } catch (e) { toast(e.message, true); b.disabled = false; }
  }));
}

// One status move, with the status the screen showed (the server refuses if it changed meanwhile).
// Cancelling, a failed delivery and a returned parcel ask why; cancelling asks to type the order ref.
async function move(id, from, to, refTxt = "") {
  let reason = "";
  if (to === "annulée") {
    reason = prompt("Why is this order cancelled? (required — e.g. customer cancelled by phone)") || "";
    if (!reason.trim()) return false;
    if (refTxt && (prompt(`Type ${refTxt} to cancel it. Its items go back in stock.`) || "").trim().toUpperCase() !== refTxt) { toast("Not cancelled: the reference didn't match", true); return false; }
  }
  if (to === "échec") { reason = prompt("What happened? (no answer, refused at the door, wrong address…)") || ""; if (!reason.trim()) return false; }
  if (to === "retournée" && !confirm("The parcel is back at the shop? Its items go back in stock.")) return false;
  await api(`/orders/${id}`, { method: "PATCH", body: { status: to, expect: from, reason } });
  toast(`Marked ${STATUS_EN[to].toLowerCase()} ✓`);
  refreshBadges();
  return true;
}

async function showOrderDetail(id) {
  const o = await api(`/orders/${id}`);
  const steps = ["nouvelle", "confirmée", "expédiée", "livrée"];
  const at = steps.indexOf(o.status);
  const moves = MOVES[o.status] || [];
  const ev = o.events.length ? o.events : [{ kind: "created", created_at: o.created_at, note: "Placed on the website", user_email: "store" }];
  const evLine = (e) => e.kind === "status" ? `${STATUS_EN[e.from_status] || e.from_status} → <b>${STATUS_EN[e.to_status] || e.to_status}</b>${e.note ? ` · ${esc(e.note)}` : ""}`
    : e.kind === "payment" ? `Payment: <b>${PAY_EN[e.to_status] || e.to_status}</b>` : e.kind === "call" ? `📞 Call · ${esc(e.note)}` : e.kind === "note" ? `Note · ${esc(e.note)}` : esc(e.note || e.kind);
  const pay = o.payment_status || "attente";
  app.innerHTML = `
  ${head(`Sell / Orders / ${esc(o.ref)}`, `Order ${esc(o.ref)}`, `Placed ${when(o.created_at)} · ${esc(title(o.city))}`,
    `<button class="b q" id="back">← Orders</button>${moves.map(([to, l]) => `<button class="b ${NEXT[o.status]?.[0] === to ? "p" : to === "annulée" ? "d" : "q"}" data-move="${to}">${l}</button>`).join("")}`)}
  ${at >= 0 ? `<ol class="steps-bar">${steps.map((s, i) => `<li class="${i < at ? "done" : i === at ? "now" : ""}">${i < at ? "✓ " : ""}${STATUS_EN[s]}</li>`).join("")}</ol>` : `<p class="banner ${o.status === "échec" ? "ba" : "ne"}">${chip(STATUS_EN[o.status], STATUS_CLS[o.status])} ${o.status === "échec" ? "Retry the delivery, or record the parcel coming back (its items return to stock)." : o.status === "annulée" ? "Items went back to stock. Re-opening takes them again, if still available." : "The parcel came back; its items are in stock again."}</p>`}
  ${o.others.filter((x) => ["nouvelle", "confirmée", "expédiée", "échec"].includes(x.status)).length ? `<p class="banner wa">! The same phone has another open order: ${o.others.filter((x) => ["nouvelle", "confirmée", "expédiée", "échec"].includes(x.status)).map((x) => `<a href="#order/${x.id}">${esc(x.ref)}</a> (${STATUS_EN[x.status]})`).join(", ")}. Check it isn't a double order before confirming.</p>` : ""}
  ${["nouvelle", "confirmée"].includes(o.status) && o.others.some((x) => ["retournée", "échec"].includes(x.status)) ? (() => { const bad = o.others.filter((x) => ["retournée", "échec"].includes(x.status)); return `<p class="banner ba">! This phone has ${bad.length} earlier parcel${bad.length > 1 ? "s" : ""} that came back or failed: ${bad.map((x) => `<a href="#order/${x.id}">${esc(x.ref)}</a> (${STATUS_EN[x.status]})`).join(", ")}. Worth confirming on WhatsApp before shipping.</p>`; })() : ""}
  <div class="split">
    <div class="stack">
      <section class="k"><div class="kh"><h2>Items</h2></div>${tbl(["Item", "Qty", "Price at order", "Line"], [
        ...o.items.map((i) => tr([`${i.product_id ? `<a href="#" data-prod="${i.product_id}">${esc(i.name)}</a>` : esc(i.name)}`, i.qty, `${fmt(i.price)} DH`, `${fmt(i.price * i.qty)} DH`], [1, 2, 3])),
        o.delivery_fee != null ? tr([`Delivery · ${esc(title(o.city))}`, "", "", o.delivery_fee ? `${fmt(o.delivery_fee)} DH` : "Free"], [1, 2, 3]) : "",
        tr(["<b>Total to collect</b>", "", "", `<b>${fmt(o.total ?? o.price)} DH</b>`], [1, 2, 3])], [1, 2, 3])}
        <p class="fine">Prices are the ones the customer confirmed; a later price change does not touch this order.</p></section>
      <section class="k"><div class="kh"><h2>Timeline</h2></div><ul class="feed tl">${ev.map((e) => `<li><span class="m n">${when(e.created_at)}</span><b>${esc((e.user_email || "store").split("@")[0])}</b><span>${evLine(e)}</span></li>`).join("")}</ul>
        <div class="kb row"><input id="evn" maxlength="500" placeholder="Internal note or what the customer said" aria-label="Note"><button class="b q" id="addcall">Log call</button><button class="b q" id="addnote">Add note</button></div></section>
    </div>
    <aside class="stack rail">
      <section class="k"><div class="kh"><h2>Customer</h2></div><div class="kb">
        <p><b>${esc(o.customer_name)}</b><br><a href="tel:${esc(o.phone.replace(/[^\d+]/g, ""))}">${esc(o.phone)}</a><br>${esc(title(o.city))}${o.address ? ` · ${esc(o.address)}` : ""}</p>
        ${o.note ? `<p class="note">« ${esc(o.note)} » — customer's note</p>` : ""}
        <div class="row"><a class="b q" href="tel:${esc(o.phone.replace(/[^\d+]/g, ""))}">Call</a>${waTemplate(o)}</div>
        ${o.others.length ? `<p class="fine">Other orders from this phone: ${o.others.map((x) => `<a href="#order/${x.id}">${esc(x.ref)}</a> ${STATUS_EN[x.status] || x.status}`).join(" · ")}</p>` : ""}
        ${o.review_token ? reviewAsk(o) : ""}
      </div></section>
      <section class="k"><div class="kh"><h2>Payment</h2>${chip(PAY_EN[pay], pay === "reçu" ? "ok" : "ne")}</div><div class="kb">
        <p class="fine">Cash on delivery. Record it when the courier has the cash, then when the shop receives it. Delivered ≠ paid.</p>
        ${o.status === "livrée" ? `<div class="seg0">${Object.entries(PAY_EN).map(([k, l]) => `<button class="b ${k === pay ? "k" : "q"} sm" data-pay="${k}">${l}</button>`).join("")}</div>` : `<p class="muted">Available once the order is delivered.</p>`}
      </div></section>
      <section class="k"><div class="kh"><h2>Delivery</h2></div><div class="kb grid1">
        <label class="f">Courier<input id="cour" maxlength="60" value="${esc(o.courier || "")}" placeholder="e.g. Amana, a local courier"></label>
        <label class="f">Tracking number<input id="trk" maxlength="80" value="${esc(o.tracking || "")}" placeholder="Optional"></label>
        <button class="b q" id="savedel">Save delivery details</button>
      </div></section>
    </aside>
  </div>`;
  app.querySelector("#back").onclick = () => go("orders");
  app.querySelectorAll("[data-move]").forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    try { if (await move(o.id, o.status, b.dataset.move, o.ref)) showOrderDetail(o.id); else b.disabled = false; } catch (e) { toast(e.message, true); b.disabled = false; }
  }));
  app.querySelectorAll("[data-pay]").forEach((b) => (b.onclick = async () => {
    try { await api(`/orders/${o.id}/payment`, { method: "PATCH", body: { payment: b.dataset.pay } }); toast("Payment updated ✓"); showOrderDetail(o.id); } catch (e) { toast(e.message, true); }
  }));
  const addEv = (kind) => async () => {
    const v = app.querySelector("#evn").value.trim();
    if (!v) { toast(kind === "call" ? "Write what happened on the call" : "Write the note first", true); return; }
    try { await api(`/orders/${o.id}/events`, { method: "POST", body: { kind, note: v } }); showOrderDetail(o.id); } catch (e) { toast(e.message, true); }
  };
  app.querySelector("#addcall").onclick = addEv("call");
  app.querySelector("#addnote").onclick = addEv("note");
  app.querySelector("#savedel").onclick = async () => {
    try { await api(`/orders/${o.id}/delivery`, { method: "PATCH", body: { courier: app.querySelector("#cour").value, tracking: app.querySelector("#trk").value } }); toast("Saved ✓"); showOrderDetail(o.id); } catch (e) { toast(e.message, true); }
  };
  app.querySelectorAll("[data-prod]").forEach((a) => (a.onclick = async (e) => { e.preventDefault(); editProduct(await api(`/products/${a.dataset.prod}`)); }));
}

// One-tap WhatsApp messages to the customer, in French, adapted to the order status.
function waTemplate(o) {
  const first = o.customer_name.split(" ")[0];
  const items = (o.items || []).map((i) => `${i.name}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", ") || o.product_name;
  const total = fmt(o.total ?? o.price);
  const fee = o.delivery_fee == null ? " (+ frais de livraison)" : o.delivery_fee ? ` (livraison ${fmt(o.delivery_fee)} DH incluse)` : " (livraison offerte)";
  const T = {
    nouvelle: ["WhatsApp: confirm order",
      `Bonjour ${first}, ici ${shop} 👋\nNous avons bien reçu votre commande ${o.ref} : ${items}.\nTotal à payer à la livraison : ${total} DH${fee}.\nLivraison à ${o.city} sous ${delay}.\n\nPouvez-vous confirmer votre commande et votre adresse ? Merci !`],
    "confirmée": ["WhatsApp: confirmed",
      `Bonjour ${first}, votre commande ${o.ref} est confirmée ✅\nOn vous prévient dès qu'elle part. Merci pour votre confiance !`],
    "expédiée": ["WhatsApp: on its way",
      `Bonjour ${first}, votre commande ${o.ref} est en route 🚚\nLe livreur vous appellera avant de passer. Vous pourrez ouvrir le colis et tester le matériel avant de payer ${total} DH.\nSuivi : ${location.origin}/suivi`],
    "échec": ["WhatsApp: missed delivery",
      `Bonjour ${first}, le livreur n'a pas pu vous remettre votre commande ${o.ref}. Quand pouvons-nous repasser ? Merci de confirmer votre adresse.`],
    "annulée": ["WhatsApp", `Bonjour ${first}, au sujet de votre commande ${o.ref} :`],
  };
  const [label, text] = T[o.status] || ["WhatsApp", `Bonjour ${first}, `];
  return `<a class="b wa" href="https://wa.me/${intl(o.phone)}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${label}</a>`;
}

// After delivery: one tap to ask the customer for a review on WhatsApp (message in French for them).
function reviewAsk(o) {
  const link = `${location.origin}/avis/${o.review_token}`;
  const msg = `Bonjour ${o.customer_name.split(" ")[0]}, merci pour votre commande ${o.ref} ! Votre avis nous aide beaucoup : ${link}`;
  return `<div class="review-ask"><span class="muted">Delivered — ask for a review:</span>
    <a class="b wa sm" href="https://wa.me/${intl(o.phone)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Send review link</a></div>`;
}

// ---------- Inventory: stock now, adjust with a reason, the ledger ----------
async function showInventory() {
  const [{ products, reasons }, moves] = await Promise.all([api("/stock"), api("/stock/moves" + (stockPick ? `?product=${stockPick}` : ""))]);
  const name = (p) => `${p.brand ? p.brand + " " : ""}${p.name}`;
  const pick = products.find((p) => p.id === stockPick);
  const RE = { order: "Order", cancelled: "Order cancelled", returned: "Parcel returned", reopened: "Order re-opened", edit: "Changed in product form", ...reasons };
  app.innerHTML = `
  ${head("Stock / Inventory", "Inventory", "Stock changes through orders, or an adjustment with a reason. Every change is in the ledger.", `<button class="b q" id="sexp">Export moves…</button>`)}
  <div class="split">
    <section class="k"><div class="kh"><h2>Stock now</h2><span class="m">On hand = available + in open orders</span></div>
      ${tbl(["Product", "Ref", "On hand", "In orders", "Available", "Waiting", ""], products.map((p) => tr([
        `${esc(name(p))}${p.active ? "" : ` ${chip("Hidden", "ne")}`}`, `<span class="m">${ref(p) || "—"}</span>`, p.stock + p.in_orders, p.in_orders,
        `<b class="${p.stock <= 0 ? "ba" : p.stock <= 2 && p.condition !== "occasion" ? "wa" : ""}">${p.stock}</b>`,
        p.waiting ? `<a href="#" data-wait="${p.id}">${p.waiting} waiting</a>` : "",
        p.condition === "occasion" ? `<span class="m">unit</span>` : `<button class="b q sm" data-adj="${p.id}">Adjust</button>`], [2, 3, 4], p.id === stockPick ? ' class="sel"' : "")), [2, 3, 4])}</section>
    <aside class="stack rail">
      <form class="k" id="adj"><div class="kh"><h2>Adjust stock</h2></div><div class="kb grid1">
        <label class="f">Product<select id="adjp" required><option value="">— choose —</option>${products.filter((p) => p.condition !== "occasion").map((p) => `<option value="${p.id}"${p.id === stockPick ? " selected" : ""}>${esc(name(p))} · ${p.stock}</option>`).join("")}</select></label>
        <div class="two"><label class="f">Change<input id="adjc" inputmode="numeric" placeholder="+5 or -1" required></label><div class="f">New available<b class="n big" id="adjn">${pick ? pick.stock : "—"}</b></div></div>
        <label class="f">Reason<select id="adjr" required><option value="">— choose —</option>${Object.entries(reasons).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></label>
        <label class="f">Note or document <small>(optional)</small><input id="adjnote" maxlength="200" placeholder="Supplier invoice, what happened…"></label>
        <button class="b p" type="submit">Save adjustment</button>
        <p class="fine">Used units are single items: their stock moves only with orders.</p>
      </div></form>
    </aside>
  </div>
  <section class="k"><div class="kh"><h2>Stock ledger${pick ? ` · ${esc(name(pick))}` : ""}</h2>${pick ? `<button class="linkbtn m" id="allmoves">All products →</button>` : ""}</div>
    ${moves.length ? tbl(["When", "Who", "Product", "Change", "Reason", "Detail"], moves.map((mv) => tr([when(mv.created_at), esc((mv.user_email || "store").split("@")[0]), esc(`${mv.brand ? mv.brand + " " : ""}${mv.name || "#" + mv.product_id}`), `<b class="${mv.change > 0 ? "ok" : ""}">${mv.change > 0 ? "+" : ""}${mv.change}</b>`, esc(RE[mv.reason] || mv.reason), mv.ref ? `<span class="m">${esc(mv.ref)}</span>` : esc(mv.note || "")], [3])), [3]) : `<p class="empty">No stock changes recorded yet. From now on every change appears here.</p>`}</section>`;
  const sel = app.querySelector("#adjp"), ch = app.querySelector("#adjc"), nn = app.querySelector("#adjn");
  const calc = () => { const p = products.find((x) => x.id === +sel.value); const c = parseInt(ch.value.replace(/\s/g, ""), 10); nn.textContent = p ? (isNaN(c) ? p.stock : p.stock + c) : "—"; nn.className = "n big" + (p && p.stock + (c || 0) < 0 ? " ba" : ""); };
  sel.onchange = () => { stockPick = +sel.value || 0; showInventory(); };
  app.querySelector("#sexp").onclick = () => exportPanel("stock", "stock moves", true);
  ch.oninput = calc;
  app.querySelectorAll("[data-adj]").forEach((b) => (b.onclick = () => { stockPick = +b.dataset.adj; showInventory().then(() => app.querySelector("#adjc").focus()); }));
  app.querySelectorAll("[data-wait]").forEach((a) => (a.onclick = async (e) => { e.preventDefault(); editProduct(await api(`/products/${a.dataset.wait}`)); }));
  const all = app.querySelector("#allmoves"); if (all) all.onclick = () => { stockPick = 0; showInventory(); };
  app.querySelector("#adj").onsubmit = async (e) => {
    e.preventDefault();
    const change = parseInt(ch.value.replace(/\s/g, ""), 10);
    if (!change) { toast("Enter a change, e.g. +5 or -1", true); return; }
    try {
      await api(`/products/${sel.value}/stock`, { method: "POST", body: { change, reason: app.querySelector("#adjr").value, note: app.querySelector("#adjnote").value } });
      toast("Stock saved ✓"); stockPick = +sel.value; showInventory(); refreshBadges();
    } catch (err) { toast(err.message, true); }
  };
}

// ---------- Search everywhere: orders (ref, name, phone, city), products and used-unit refs ----------
async function showSearch(q) {
  document.getElementById("gq").value = q;
  const [orders, products] = await Promise.all([api("/orders?q=" + encodeURIComponent(q.slice(0, 40))), api("/products")]);
  const nq = pnorm(q).replace(/^tm-?u0*/, "");
  const ps = products.filter((p) => pnorm(`${p.brand} ${p.name} ${ref(p)}`).includes(pnorm(q)) || (/^\d+$/.test(nq) && p.condition === "occasion" && String(p.id) === nq));
  app.innerHTML = `${head("Search", `« ${esc(q)} »`, `${orders.length} order${orders.length === 1 ? "" : "s"} · ${ps.length} product${ps.length === 1 ? "" : "s"}`)}
  ${orders.length ? `<section class="k"><div class="kh"><h2>Orders</h2></div>${tbl(["Order", "Placed", "Customer", "City", "Total", "Status"], orders.slice(0, 30).map((o) => tr([`<a href="#order/${o.id}" class="m strong">${esc(o.ref)}</a>`, when(o.created_at), esc(o.customer_name), esc(title(o.city)), `${fmt(o.total ?? o.price)} DH`, chip(STATUS_EN[o.status] || o.status, STATUS_CLS[o.status])], [4])), [4])}</section>` : ""}
  ${ps.length ? `<section class="k"><div class="kh"><h2>Products</h2></div>${tbl(["Product", "Ref", "Price", "Stock"], ps.slice(0, 30).map((p) => tr([`<a href="#" data-prod="${p.id}">${esc(p.brand ? p.brand + " " : "")}${esc(p.name)}</a>`, `<span class="m">${ref(p) || "—"}</span>`, `${fmt(p.price)} DH`, p.stock], [2, 3])), [2, 3])}</section>` : ""}
  ${!orders.length && !ps.length ? `<p class="empty">Nothing found. Try an order ref (TM-…), a phone number, a product name or a TM-U reference.</p>` : ""}`;
  app.querySelectorAll("[data-prod]").forEach((a) => (a.onclick = async (e) => { e.preventDefault(); editProduct(await api(`/products/${a.dataset.prod}`)); }));
}

// ---------- Products ----------
const PVIEWS = {
  all: ["All", () => true],
  stock: ["In stock", (p) => p.active && p.stock > 0],
  sold: ["Sold out", (p) => p.active && p.stock <= 0],
  hidden: ["Hidden", (p) => !p.active],
  photos: ["Needs unit photos", (p) => p.stock > 0 && needsPhotos(p)],
  uninspected: ["Not inspected", (p) => p.condition === "occasion" && p.stock > 0 && !p.inspection],
  waiting: ["Customers waiting", (p) => p.waiting > 0],
  archived: ["Archived", () => true],
};
const pnorm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
async function showProducts() {
  const archived = productFilter.view === "archived";
  const [all, arch] = await Promise.all([api("/products"), may("delete") ? api("/products?archived=1") : []]);
  if (archived) return showArchived(arch);
  const q = pnorm(productFilter.q);
  const products = all.filter(PVIEWS[productFilter.view][1]).filter((p) => !q || q.split(/\s+/).every((w) => pnorm(`${p.brand} ${p.name} ${categories[p.category]} ${ref(p)}`).includes(w)));
  // 50 per page; the selection survives page changes and filters (cleared after a bulk change).
  const PER = 50, pages = Math.max(1, Math.ceil(products.length / PER));
  productPage = Math.min(productPage, pages - 1);
  const pageRows = products.slice(productPage * PER, productPage * PER + PER);
  for (const id of picked) if (!all.some((p) => p.id === id)) picked.delete(id);
  app.innerHTML = `
    ${head("Stock / Products", "Products", `${all.length} products · ${all.filter((p) => p.active).length} on the store. Stock changes in Inventory.`, `<button class="b q" id="pexp">Export…</button><button class="b q" id="pimp">Import CSV…</button><button class="b p" id="add">+ New product</button>`)}
    ${may("commerce") ? `<div class="demo-bar">${products.some((p) => p.demo)
      ? `<span class="muted">Demo products are online (tagged “demo”). Remove them before sharing the store.</span><span class="row-btns"><button class="mini wa" id="photo-finder">Find real photos</button><button class="mini" id="demo-add">Finish loading</button><button class="mini danger" id="demo-rm">Remove demo products</button></span>`
      : `<span class="muted">Want the store to look full while you photograph real stock?</span><button class="mini" id="demo-add">Add demo products</button>`}</div>` : ""}
    <div class="filters one"><input type="search" id="pq" placeholder="Search products…" value="${esc(productFilter.q)}" aria-label="Search products"></div>
    <div class="seg">${Object.entries(PVIEWS).map(([k, [label, f]]) => { const c = k === "archived" ? arch.length : all.filter(f).length; return k !== "all" && !c && k !== productFilter.view ? "" : `<button data-view="${k}" class="${k === productFilter.view ? "on" : ""}">${label} <span class="n">${c}</span></button>`; }).join("")}</div>
    ${products.length ? "" : `<p class="empty">${all.length ? "No products match." : "No products yet. Add your first one!"}</p>`}
    <div class="bulkbar" id="bulkbar" hidden></div>
    ${products.length ? `<section class="k">${tbl([`<input type="checkbox" id="pall" aria-label="Select all on this page">`, "", "Product", "Price", "Stock", "Status"],
      pageRows.map((p) => tr([
        `<input type="checkbox" data-pick="${p.id}"${picked.has(p.id) ? " checked" : ""} aria-label="Select ${esc(p.name)}">`,
        `<span class="pthumb sm">${p.cover ? `<img src="/img/${p.cover}/t" alt="" loading="lazy">` : ""}</span>`,
        `<button class="linkbtn prod" data-id="${p.id}"><b>${esc(`${p.brand ? p.brand + " " : ""}${p.name}`)}</b></button><br><span class="m">${esc(conditions[p.condition])}${ref(p) ? ` · ${ref(p)}` : ""} · ${esc(categories[p.category] || p.category)}</span>`,
        `${fmt(p.price)} DH${p.old_price ? `<br><s class="m">${fmt(p.old_price)}</s>` : ""}`,
        p.stock > 0 ? String(p.stock) : chip("Sold out", "ne"),
        [p.active ? chip("On the store", "ok") : chip("Hidden", "ne"), p.demo ? chip("demo", "wa") : "", p.condition === "occasion" && !p.own_photos ? chip("No own photos", "wa") : "", p.condition === "occasion" && !p.inspection ? chip("Not inspected", "wa") : "", p.waiting ? chip(`${p.waiting} waiting`, "ac") : ""].filter(Boolean).join(" "),
      ], [3, 4])))}</section>` : ""}
    ${pages > 1 ? `<div class="pager"><button class="b q sm" id="pprev"${productPage ? "" : " disabled"}>← Previous</button><span class="m">Page ${productPage + 1} of ${pages} · ${products.length} products</span><button class="b q sm" id="pnext"${productPage < pages - 1 ? "" : " disabled"}>Next →</button></div>` : ""}
    <div id="bulkhist"></div>`;
  app.querySelector("#add").onclick = () => editProduct(null);
  app.querySelector("#pexp").onclick = () => exportPanel("products", "products", false);
  app.querySelector("#pimp").onclick = () => showImport();
  const pager = (d) => () => { productPage += d; showProducts(); };
  app.querySelector("#pprev") && (app.querySelector("#pprev").onclick = pager(-1));
  app.querySelector("#pnext") && (app.querySelector("#pnext").onclick = pager(1));
  const drawBulk = () => {
    const bar = app.querySelector("#bulkbar");
    bar.hidden = !picked.size;
    bar.innerHTML = picked.size ? `<b>${picked.size} selected</b><select id="bact" aria-label="Bulk change"><option value="">Change…</option>${Object.entries(BULK).filter(([k]) => k !== "import" && (k !== "archive" || may("delete"))).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select><span id="bval"></span><button class="b p sm" id="bprev" disabled>Preview</button><button class="linkbtn" id="bclear">Clear selection</button>` : "";
    if (!picked.size) return;
    const act = bar.querySelector("#bact"), val = bar.querySelector("#bval"), go2 = bar.querySelector("#bprev");
    act.onchange = () => {
      val.innerHTML = act.value === "price_pct" ? `<input id="bv" type="number" step="1" min="-90" max="90" placeholder="-10 or 5" aria-label="Percent"> %`
        : act.value === "price_set" ? `<input id="bv" type="number" min="1" placeholder="DH" aria-label="Price"> DH`
        : act.value === "category" ? `<select id="bv" aria-label="Category">${Object.entries(categories).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select>` : "";
      go2.disabled = !act.value;
    };
    go2.onclick = () => bulkPreview(act.value, val.querySelector("#bv")?.value ?? "");
    bar.querySelector("#bclear").onclick = () => { picked.clear(); showProducts(); };
  };
  app.querySelectorAll("[data-pick]").forEach((c) => (c.onchange = () => { c.checked ? picked.add(+c.dataset.pick) : picked.delete(+c.dataset.pick); drawBulk(); }));
  const pall = app.querySelector("#pall");
  if (pall) { pall.checked = pageRows.length && pageRows.every((p) => picked.has(p.id)); pall.onchange = () => { pageRows.forEach((p) => (pall.checked ? picked.add(p.id) : picked.delete(p.id))); showProducts(); }; }
  drawBulk();
  api("/products-bulk").then(({ history }) => {
    const el = app.querySelector("#bulkhist");
    if (!el || !history.length) return;
    el.innerHTML = `<section class="k"><div class="kh"><h2>Recent bulk changes</h2><span class="m">Undo works for 7 days</span></div><ul class="feed">${history.map((h) => `<li><span class="m n">${when(h.created_at)}</span><b>${esc((h.user_email || "").split("@")[0])}</b><span>${esc(BULK[h.action] || h.action)}${h.value ? ` (${esc(h.action === "category" ? categories[h.value] || h.value : h.action === "import" ? h.value : h.value + (h.action === "price_pct" ? " %" : " DH"))})` : ""} · ${h.n} product${h.n > 1 ? "s" : ""} ${h.undone_at ? `· <span class="m">undone</span>` : `<button class="linkbtn" data-undo="${h.id}">Undo</button>`}</span></li>`).join("")}</ul></section>`;
    el.querySelectorAll("[data-undo]").forEach((b) => (b.onclick = () => undoBulk(+b.dataset.undo)));
  }).catch(() => {});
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

// ---------- CSV import: dry run, then import ----------
const FIELD_EN = { name: "Name", brand: "Brand", category: "Category", price: "Price", old_price: "Struck-out price", new_price: "New price", stock: "Stock", active: "On the store", description: "Description" };
const showVal = (f, v) => (v == null || v === "" ? "—" : f === "active" ? (v ? "yes" : "no") : f === "category" ? categories[v] || v : /price/.test(f) ? `${fmt(v)} DH` : f === "description" ? `${String(v).slice(0, 40)}${String(v).length > 40 ? "…" : ""}` : String(v));
function showImport() {
  history.replaceState(null, "", "#products");
  app.innerHTML = `${head(`<button class="linkbtn m" id="iback">Products</button> / import`, "Import products from a CSV", "Start from Products → Export, change the cells you need in Excel or Google Sheets, and bring the file back here. You see every change before anything is saved.")}
  <section class="k"><div class="kb">
    <ul class="m tight">
      <li>A row with an <b>ID</b> updates that product: name, brand, category, prices, stock, on the store, description. Empty cells are left as they are.</li>
      <li>A row <b>without ID</b> creates a new product (new gear only: used units come in through Used units).</li>
      <li>Stock changes go to the stock ledger as « Correction · CSV import ». A used unit is only put online if it's ready (inspection, grade, 3 photos).</li>
      <li>You can undo an import for 7 days from the Products page (new products are archived; stock corrections stay in the ledger).</li>
    </ul>
    <label class="addphoto">Choose a CSV file<input type="file" accept=".csv,text/csv" hidden id="icsv"></label>
    <p class="m" id="iname"></p>
  </div></section>
  <div id="iplan"></div>`;
  app.querySelector("#iback").onclick = () => go("products");
  let text = "";
  app.querySelector("#icsv").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 1_000_000) return toast("File too big (1 MB maximum)", true);
    text = await f.text();
    app.querySelector("#iname").textContent = `${f.name} · checking…`;
    try {
      const plan = await api("/import/products", { method: "POST", body: { csv: text } });
      app.querySelector("#iname").textContent = f.name;
      drawPlan(plan);
    } catch (err) { app.querySelector("#iname").textContent = f.name; toast(err.message, true); }
  };
  const drawPlan = (plan) => {
    const c = plan.counts;
    const changed = plan.rows.filter((r) => r.action !== "same");
    app.querySelector("#iplan").innerHTML = `<section class="k"><div class="kh"><h2>Dry run · nothing saved yet</h2>
      <div class="ph-act">${c.error ? "" : c.create + c.update ? `<button class="b p" id="igo">Import: ${c.create} new, ${c.update} updated</button>` : ""}</div></div>
      <div class="kb"><p>${chip(`${c.create} new`, "ac")} ${chip(`${c.update} to update`, "ink")} ${chip(`${c.same} unchanged`, "ne")} ${c.error ? chip(`${c.error} with errors`, "ba") : ""}</p>
      ${c.error ? `<p class="banner wa">Fix the rows with errors in your file and choose it again. Nothing is imported while there are errors.</p>` : ""}
      ${plan.unknown.length ? `<p class="m">Columns ignored: ${plan.unknown.map(esc).join(", ")}.</p>` : ""}</div>
      ${changed.length ? tbl(["Line", "Product", "What happens"], changed.map((r) => tr([
        `<span class="m n">${r.line}</span>`,
        esc(r.name),
        r.errors.length ? r.errors.map((x) => `<span class="c ba">× ${esc(x)}</span>`).join("<br>") : r.changes.map(([f, a, b]) => f === "new product" ? `<b>New</b> · ${esc(b)}` : `${esc(FIELD_EN[f] || f)}: ${esc(showVal(f, a))} → <b>${esc(showVal(f, b))}</b>`).join("<br>"),
      ]))) : `<p class="empty">Every row matches the store.</p>`}</section>`;
    const go2 = app.querySelector("#igo");
    if (go2) go2.onclick = async () => {
      if (!confirm(`Import now? ${c.create} new product${c.create === 1 ? "" : "s"} (${c.create ? "hidden unless the file says « yes »" : ""}), ${c.update} updated.`)) return;
      go2.disabled = true;
      try {
        const r = await api("/import/products", { method: "POST", body: { csv: text, apply: true } });
        await go("products");
        undoToast(`Imported: ${r.created} new, ${r.updated} updated${r.conflicts.length ? ` · ${r.conflicts.length} skipped (edited meanwhile)` : ""}`, r.op);
      } catch (err) { toast(err.message, true); go2.disabled = false; }
    };
  };
}

// ---------- Media: every product photo, its kind, where it is stored ----------
const KIND_CLS = { unit: "ok", product: "ink", credited: "ac", demo: "wa", orphan: "ba" };
const mb = (b) => `${(b / 1048576).toFixed(b < 10485760 ? 1 : 0)} MB`;
async function showMedia() {
  const r = await api("/media?" + new URLSearchParams(Object.entries(mediaQ).filter(([, v]) => v !== "" && v != null)));
  const tot = Object.fromEntries(r.totals.map((t) => [t.kind, t]));
  const all = r.totals.reduce((a, t) => ({ n: a.n + t.n, r2: a.r2 + t.in_r2, bytes: a.bytes + (t.bytes || 0) }), { n: 0, r2: 0, bytes: 0 });
  const pages = Math.max(1, Math.ceil(r.count / r.per));
  app.innerHTML = `${head("Stock / Media", "Media", "Every product photo, what kind it is and where it's stored. Photos are added and ordered in the product or unit page.")}
  <section class="k"><div class="kh"><h2>Storage</h2>${r.r2 ? chip("R2 connected", "ok") : chip("R2 not connected", "ne")}</div><div class="kb">
    <p>${all.n} photos · ${mb(all.bytes)} · ${all.r2} in R2, ${all.n - all.r2} in the database.</p>
    ${r.r2 ? (all.n - all.r2 ? `<p><button class="b p" id="mmove">Move ${all.n - all.r2} photo${all.n - all.r2 > 1 ? "s" : ""} to R2</button> <span class="m" id="mprog" role="status"></span></p>` : `<p class="m">All photos are in R2. New photos move there right after they are saved.</p>`)
      : `<p class="m">Photos are kept in the database, which works. Connecting an R2 bucket named PHOTOS keeps the database small and serves photos faster; then use « Move photos to R2 » here.</p>`}
    ${tot.orphan ? `<p><button class="b q" id="mclean">Delete ${tot.orphan.n} unused photo${tot.orphan.n > 1 ? "s" : ""}</button></p>` : ""}
  </div></section>
  <form class="filters xrow" id="mf">
    <div class="seg"><button type="button" data-mk="" class="${mediaQ.kind ? "" : "on"}">All <span class="n">${all.n}</span></button>${Object.entries(r.kinds).filter(([k]) => tot[k]).map(([k, l]) => `<button type="button" data-mk="${k}" class="${mediaQ.kind === k ? "on" : ""}">${esc(l)} <span class="n">${tot[k].n}</span></button>`).join("")}</div>
    <input type="search" name="q" placeholder="Product or credit…" value="${esc(mediaQ.q)}" aria-label="Search photos">
  </form>
  ${r.rows.length ? `<div class="mgrid">${r.rows.map((x) => `<figure class="mcard">
    <img src="/img/${x.id}/t" alt="" loading="lazy">
    <figcaption>${chip(r.kinds[x.kind], KIND_CLS[x.kind])}<b>${x.name ? esc(`${x.brand ? x.brand + " " : ""}${x.name}`) : "Product deleted"}</b>
      <span class="m">${x.position === 0 && x.name ? "Cover · " : ""}${Math.round(x.bytes / 1024)} KB · ${x.store === "r2" ? "R2" : "database"}${x.credit ? ` · ${esc(x.credit).slice(0, 40)}` : ""}</span>
      <span class="row-btns">${x.product_id && x.name ? `<button class="linkbtn" data-mopen="${x.product_id}">Open product</button>` : ""}<button class="linkbtn" data-mdel="${x.id}">Delete…</button></span></figcaption></figure>`).join("")}</div>` : `<p class="empty">No photos match.</p>`}
  ${pages > 1 ? `<div class="pager"><button class="b q sm" id="mprev"${mediaQ.page ? "" : " disabled"}>← Previous</button><span class="m">Page ${mediaQ.page + 1} of ${pages}</span><button class="b q sm" id="mnext"${mediaQ.page < pages - 1 ? "" : " disabled"}>Next →</button></div>` : ""}`;
  app.querySelectorAll("[data-mk]").forEach((b) => (b.onclick = () => { mediaQ = { ...mediaQ, kind: b.dataset.mk, page: 0 }; showMedia(); }));
  app.querySelector("#mf").onsubmit = (e) => { e.preventDefault(); mediaQ = { ...mediaQ, q: new FormData(e.target).get("q"), page: 0 }; showMedia(); };
  const pg = (d) => () => { mediaQ.page += d; showMedia(); };
  app.querySelector("#mprev") && (app.querySelector("#mprev").onclick = pg(-1));
  app.querySelector("#mnext") && (app.querySelector("#mnext").onclick = pg(1));
  app.querySelectorAll("[data-mopen]").forEach((b) => (b.onclick = async () => editProduct(await api(`/products/${b.dataset.mopen}`))));
  app.querySelectorAll("[data-mdel]").forEach((b) => (b.onclick = async () => {
    if (!confirm("Delete this photo for good? It disappears from the product page.")) return;
    try { await api(`/media/${b.dataset.mdel}`, { method: "DELETE" }); toast("Photo deleted"); showMedia(); } catch (e) { toast(e.message, true); }
  }));
  const clean = app.querySelector("#mclean");
  if (clean) clean.onclick = async () => { if (!confirm("Delete photos whose product no longer exists?")) return; const x = await api("/media/cleanup", { method: "POST" }); toast(`${x.rows} unused photo${x.rows === 1 ? "" : "s"} deleted`); showMedia(); };
  const mv = app.querySelector("#mmove");
  if (mv) mv.onclick = async () => {
    mv.disabled = true;
    const prog = app.querySelector("#mprog");
    try {
      // Small batches (free-plan limits): keep going until none are left.
      for (let i = 0; i < 200; i++) {
        const x = await api("/media/move", { method: "POST" });
        prog.textContent = `${x.left} left…`;
        if (!x.left) break;
        if (!x.moved) { toast("R2 refused the last photos: try again later", true); break; }
      }
      toast("Photos moved to R2 ✓");
    } catch (e) { toast(e.message, true); }
    showMedia();
  };
}

// ---------- Bulk changes: preview (nothing saved) → apply → undo ----------
const BULK = { import: "CSV import", show: "Put on the store", hide: "Hide from the store", price_pct: "Change price by %", price_set: "Set price", old_price_clear: "Remove struck-out price", category: "Move to category", archive: "Archive" };
const BULK_FIELD = { active: (v) => (v ? "On the store" : "Hidden"), price: (v) => `${fmt(v)} DH`, old_price: (v) => (v ? `${fmt(v)} DH` : "—"), category: (v) => categories[v] || v, archived_at: (v) => (v ? "Archived" : "—") };
async function bulkPreview(action, value) {
  let rows;
  try { ({ rows } = await api("/products-bulk", { method: "POST", body: { ids: [...picked], action, value, preview: true } })); }
  catch (e) { return toast(e.message, true); }
  const ok = rows.filter((r) => !r.skip), skip = rows.filter((r) => r.skip);
  const diff = (r) => Object.keys(BULK_FIELD).filter((k) => String(r.before[k] ?? "") !== String(r.after[k] ?? "") && !(k === "archived_at" && !r.before[k] && !r.after[k])).map((k) => `${BULK_FIELD[k](r.before[k])} → <b>${BULK_FIELD[k](r.after[k])}</b>`).join("<br>");
  app.innerHTML = `${head(`<button class="linkbtn m" id="bback">Products</button> / bulk change`, `${esc(BULK[action])}${value ? ` · ${esc(action === "category" ? categories[value] : value + (action === "price_pct" ? " %" : " DH"))}` : ""}`, `Preview: nothing is saved yet. ${ok.length} product${ok.length === 1 ? "" : "s"} will change${skip.length ? `, ${skip.length} left as they are` : ""}.`, `<button class="b q" id="bcancel">Cancel</button>${ok.length ? `<button class="b p" id="bapply">Apply to ${ok.length}</button>` : ""}`)}
  ${ok.length ? `<section class="k"><div class="kh"><h2>Will change</h2></div>${tbl(["Product", "Change"], ok.map((r) => tr([esc(r.name), diff(r)])))}</section>` : ""}
  ${skip.length ? `<section class="k"><div class="kh"><h2>Left as they are</h2></div>${tbl(["Product", "Why"], skip.map((r) => tr([esc(r.name), `<span class="m">${esc(r.skip)}</span>`])))}</section>` : ""}
  <p class="m">After applying you can undo this change for 7 days from the Products page. Products edited by someone in the meantime are not touched by the undo.</p>`;
  const back = () => go("products");
  app.querySelector("#bback").onclick = back;
  app.querySelector("#bcancel").onclick = back;
  const ap = app.querySelector("#bapply");
  if (ap) ap.onclick = async () => {
    ap.disabled = true;
    try {
      const r = await api("/products-bulk", { method: "POST", body: { ids: ok.map((x) => x.id), action, value } });
      picked.clear();
      await go("products");
      undoToast(`${r.changed} product${r.changed > 1 ? "s" : ""} changed${r.skipped ? ` · ${r.skipped} left as they were` : ""}`, r.op);
    } catch (e) { toast(e.message, true); ap.disabled = false; }
  };
}
function undoToast(msg, op) {
  const t = document.createElement("div");
  t.className = "toast";
  t.setAttribute("role", "status");
  t.innerHTML = `${esc(msg)} <button class="linkbtn">Undo</button>`;
  t.querySelector("button").onclick = () => { t.remove(); undoBulk(op); };
  document.body.append(t);
  setTimeout(() => t.remove(), 10000);
}
async function undoBulk(op) {
  if (!confirm("Undo this bulk change?")) return;
  try {
    const r = await api(`/products-bulk/${op}/undo`, { method: "POST" });
    toast(`Undone: ${r.restored} restored${r.kept.length ? ` · ${r.kept.length} kept because they were edited since (${r.kept.slice(0, 3).join(", ")}${r.kept.length > 3 ? "…" : ""})` : ""}`);
    go("products");
  } catch (e) { toast(e.message, true); }
}

function editProduct(p) {
  const isNew = !p;
  p = p || { category: "boitier", condition: "occasion", stock: 1, active: 1, images: [] };
  let images = (p.images || []).map((id) => ({ id }));
  const opt = (obj, val) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === val ? " selected" : ""}>${v}</option>`).join("");

  app.innerHTML = `
  ${head(`Stock / Products${isNew ? "" : ` / ${esc(ref(p) || "#" + p.id)}`}`, isNew ? "New product" : esc(`${p.brand ? p.brand + " " : ""}${p.name}`), isNew ? "" : `${conditions[p.condition]}${ref(p) ? ` · ${ref(p)}` : ""} · ${p.active ? "on the store" : "hidden"}`, `<button class="b q" id="back">← Products</button>`)}
  <p class="banner wa" id="conflict" hidden>! Someone else saved this product while you were editing it. Saving now would overwrite their change. <button type="button" class="b q sm" id="reload">Load their version</button> (your edits on screen will be lost)</p>
  <form class="order" id="pf">
    <nav class="es-nav" aria-label="Sections">${[["photos", "Photos"], ["what", "What it is"], ["cond", "Condition"], ["price", "Price & stock"], ["text", "Store text"]].map(([k, l]) => `<a href="#" data-es="${k}">${l}</a>`).join("")}</nav>
    <section class="es" id="es-photos"><h2>Photos</h2>
    <p class="warnbox" id="photo-warn" hidden>No photos of this unit yet: customers see “Photo d'illustration”. Add your own photos of this exact item so buyers can trust it.</p>
    <div class="photos" id="photos"></div>
    <label class="addphoto">+ Add photos<input type="file" accept="image/*" multiple hidden id="files"></label>
    </section>
    <section class="es" id="es-what"><h2>What it is</h2>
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
    </section>
    <section class="es" id="es-cond"><h2>Condition</h2>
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
    </section>
    <section class="es" id="es-price"><h2>Price & stock</h2>
    <div class="two">
      <label>Price (DH)<input name="price" type="number" min="0" inputmode="numeric" required value="${p.price ?? ""}"></label>
      <label><span>Old price <small>(struck out)</small></span><input name="old_price" type="number" min="0" inputmode="numeric" value="${p.old_price ?? ""}"></label>
    </div>
    <div class="two">
      ${isNew ? `<label>Stock<input name="stock" type="number" min="0" inputmode="numeric" value="${p.stock ?? 1}"></label>` : `<div class="f">Stock<b class="n big">${p.stock}</b><small>${p.condition === "occasion" ? "A single unit: moves with orders." : `<a href="#" id="adjust">Adjust stock with a reason →</a>`}</small></div>`}
      <label>Visibility<select name="active"><option value="1"${p.active ? " selected" : ""}>Online</option><option value="0"${p.active ? "" : " selected"}>Hidden</option></select></label>
    </div>
    </section>
    <section class="es" id="es-text"><h2>Store text <small class="m">French</small></h2>
    <label>Description<textarea name="description" rows="6" maxlength="4000" placeholder="Shown to customers in French: condition, what's included, warranty…">${esc(p.description)}</textarea></label>
    <label><span>Spec sheet <small>(one per line, “Label : value”, in French)</small></span><textarea name="specs" rows="5" maxlength="2000" placeholder="Capteur : plein format 33 Mpx&#10;Vidéo : 4K 60p 10 bits&#10;Monture : Sony E&#10;Poids : 658 g">${esc(p.specs || "")}</textarea></label>
    </section>
    <div class="savebar"><button type="submit" id="save">${isNew ? "Publish" : "Save"}</button></div>
    ${isNew ? "" : `<div class="row-btns"><button type="button" class="mini wa" id="one-photo">Find free photos</button><a class="mini" href="/p/${esc(p.slug)}" target="_blank">View page</a>${may("delete") ? `<button type="button" class="mini danger" id="del">Archive…</button>` : ""}</div><p class="fine">Last saved ${when(p.updated_at || p.created_at)}.</p>`}
  </form>`;

  app.querySelectorAll("[data-es]").forEach((a) => (a.onclick = (e) => { e.preventDefault(); app.querySelector("#es-" + a.dataset.es).scrollIntoView({ behavior: "smooth", block: "start" }); }));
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
          <input data-cn="${k}" maxlength="160" value="${esc(note || "")}" placeholder="${r === "defect" ? "Describe the defect, in French (required)" : r === "nt" ? "Why it was not tested (required)" : "Note, in French (optional)"}"${!r || r === "na" ? " hidden" : ""}></div>`;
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
    if (!confirm("Archive this product? It leaves the store and the product list. You can restore it from Products → Archived.")) return;
    try { await api(`/products/${p.id}`, { method: "DELETE" }); toast("Archived ✓"); go("products"); } catch (e) { toast(e.message, true); }
  };
  const adj = app.querySelector("#adjust");
  if (adj) adj.onclick = (e) => { e.preventDefault(); if (!dirty || confirm("Leave without saving your changes?")) { stockPick = p.id; go("inventory"); } };
  const rl = app.querySelector("#reload");
  if (rl) rl.onclick = async () => editProduct(await api(`/products/${p.id}`));

  app.querySelector("#pf").onsubmit = async (e) => {
    e.preventDefault();
    const btn = app.querySelector("#save");
    btn.disabled = true; btn.textContent = "Saving…";
    const body = Object.fromEntries(new FormData(e.target));
    body.active = body.active === "1";
    if (!isNew) body.version = p.version ?? 0;
    readInsp();
    const missing = Object.entries(insp.checks).find(([, [r, n]]) => (r === "defect" || r === "nt") && !n);
    if (body.condition === "occasion" && missing) {
      toast("Describe each defect (and why a check was not tested) before saving", true);
      inspBox.querySelector(`[data-cn="${missing[0]}"]`)?.focus();
      btn.disabled = false; btn.textContent = isNew ? "Publish" : "Save";
      return;
    }
    body.inspection = body.condition === "occasion" ? JSON.stringify({ date: insp.date, checks: insp.checks }) : "";
    body.images = images.map((i) => (i.id ? { id: i.id } : { data: i.data, thumb: i.thumb, mid: i.mid, mime: i.mime }));
    try {
      const saved = await api(isNew ? "/products" : `/products/${p.id}`, { method: isNew ? "POST" : "PUT", body });
      toast(isNew && saved.condition === "occasion" && body.active && !saved.active ? "Saved hidden: finish inspection, grade and 3 unit photos, then publish it from Used units" : isNew ? "Product published ✓" : "Saved ✓", isNew && saved.condition === "occasion" && body.active && !saved.active);
      go("products");
    } catch (err) {
      if (err.status === 409) { app.querySelector("#conflict").hidden = false; window.scrollTo(0, 0); }
      toast(err.message, true);
      btn.disabled = false; btn.textContent = isNew ? "Publish" : "Save";
    }
  };
}

// Archived products: off the store and the list, nothing lost. Restore, or delete for good if never ordered.
function showArchived(arch) {
  app.innerHTML = `${head("Stock / Products / Archived", "Archived products", "Off the store. Restoring keeps a product hidden until you put it back online.", `<button class="b q" id="back">← Products</button>`)}
  ${arch.length ? `<section class="k">${tbl(["Product", "Ref", "Price", "Archived", ""], arch.map((p) => tr([esc(`${p.brand ? p.brand + " " : ""}${p.name}`), `<span class="m">${ref(p) || "—"}</span>`, `${fmt(p.price)} DH`, when(p.archived_at), `<button class="b q sm" data-restore="${p.id}">Restore</button> <button class="b d sm" data-hard="${p.id}">Delete for good…</button>`], [2])), [2])}</section>` : `<p class="empty">Nothing archived.</p>`}`;
  app.querySelector("#back").onclick = () => { productFilter.view = "all"; go("products"); };
  app.querySelectorAll("[data-restore]").forEach((b) => (b.onclick = async () => { try { await api(`/products/${b.dataset.restore}/restore`, { method: "POST" }); toast("Restored (hidden) ✓"); go("products"); } catch (e) { toast(e.message, true); } }));
  app.querySelectorAll("[data-hard]").forEach((b) => (b.onclick = async () => {
    if (!confirm("Delete this product and its photos for good? This can't be undone. Products that were ordered can't be deleted.")) return;
    try { await api(`/products/${b.dataset.hard}?hard=1`, { method: "DELETE" }); toast("Deleted"); go("products"); } catch (e) { toast(e.message, true); }
  }));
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
  const [st, com, al] = await Promise.all([api("/settings"), api("/commerce"), api("/alert-kinds")]);
  app.innerHTML = `
  ${head("Settings", "Commerce", "The rules customers read. Each change shows at once on every page that uses it: homepage, product pages, FAQ, delivery and warranty pages.")}
  <form class="order" id="comf">
    <h2>Delivery, returns, warranty, support</h2>
    <div class="two">
      <label><span>Delivery time <small>(French, e.g. 24 à 48 h)</small></span><input name="com_delay" maxlength="30" value="${esc(com.com_delay)}" required></label>
      <label><span>WhatsApp hours <small>(optional, e.g. 7j/7, 9h à 21h)</small></span><input name="site_wa_hours" maxlength="60" value="${esc(com.site_wa_hours)}"></label>
    </div>
    <div class="two">
      <label><span>Warranty, new gear (months)</span><input name="site_warranty_new" type="number" min="1" max="60" inputmode="numeric" value="${esc(com.site_warranty_new)}" required></label>
      <label><span>Warranty, used gear (months)</span><input name="site_warranty_used" type="number" min="1" max="60" inputmode="numeric" value="${esc(com.site_warranty_used)}" required></label>
    </div>
    <label><span>Returns <small>(French · FAQ and « Livraison & retours »)</small></span><textarea name="com_returns" rows="3" maxlength="600" required>${esc(com.com_returns)}</textarea></label>
    <label><span>Not covered by the warranty <small>(French · one per line · « Garantie » page)</small></span><textarea name="com_warranty_excl" rows="5" maxlength="800">${esc(com.com_warranty_excl)}</textarea></label>
    <label><span>What a warranty claim gives the customer <small>(French · repair, replacement, refund, who pays transport · « Garantie » page, FAQ, help. Leave empty until decided: the store then says « On examine le problème et on vous répond avec la solution prévue par la garantie. »)</small></span><textarea name="com_warranty_remedy" rows="3" maxlength="600">${esc(com.com_warranty_remedy || "")}</textarea></label>
    <p class="fine left">Check returns and warranty wording against Moroccan consumer law (loi 31-08) before changing it.</p>
    <button type="submit">Review and save…</button>
  </form>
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
    <p class="fine left">Choose what is sent to your Telegram. Send a test to check it's working.</p>
    <div class="alert-kinds">${Object.entries(al.kinds).map(([k, l]) => `<label class="tick"><input type="checkbox" data-alert="${k}"${al.off.includes(k) ? "" : " checked"}> <span>${esc(l)}</span></label>`).join("")}</div>
    <button class="primary" id="tg">Send test alert</button>
    <p class="fine left" id="tg-r" role="status"></p>
  </div>`;
  app.querySelectorAll("[data-alert]").forEach((c) => (c.onchange = async () => {
    const off = [...app.querySelectorAll("[data-alert]")].filter((x) => !x.checked).map((x) => x.dataset.alert);
    try { await api("/alert-kinds", { method: "PUT", body: { off } }); toast(c.checked ? `${al.kinds[c.dataset.alert]}: on` : `${al.kinds[c.dataset.alert]}: off`); }
    catch (e) { toast(e.message, true); c.checked = !c.checked; }
  }));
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
  app.querySelector("#comf").onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    const EN = { com_delay: "Delivery time", site_wa_hours: "WhatsApp hours", site_warranty_new: "Warranty, new", site_warranty_used: "Warranty, used", com_returns: "Returns text", com_warranty_excl: "Warranty exclusions", com_warranty_remedy: "Warranty remedy" };
    const changed = Object.keys(EN).filter((k) => String(body[k] ?? "").trim() !== String(com[k] ?? "").trim());
    if (!changed.length) return toast("Nothing changed");
    if (!confirm(`Save and show on the store at once?\n\n${changed.map((k) => "• " + EN[k]).join("\n")}`)) return;
    try { await api("/commerce", { method: "PUT", body }); toast("Saved ✓"); showSettings(); } catch (err) { toast(err.message, true); }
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
// Homepage and page texts are saved as a draft; the store changes only when someone with « publish » publishes.
const KEY_EN = { site_announce: "announcement", site_hero_title: "hero title", site_hero_text: "hero text", site_hero_product: "hero photo", site_featured: "featured products", site_sections: "sections", site_brands: "brand order", site_promo_on: "promo banner", site_promo_title: "promo heading", site_promo_text: "promo text", site_promo_cta: "promo button", site_promo_url: "promo link", site_promo_product: "promo photo", site_promo_from: "promo start", site_promo_to: "promo end", site_instagram: "Instagram", site_tiktok: "TikTok", site_new_note: "new gear note", site_founder_quote: "founder quote", site_founder_text: "founder text", site_founder_short: "founder text (phone)", site_about_title: "About title", site_about_intro: "About intro", site_about_offer: "About offer" };
function draftBar(sf, again) {
  const n = sf.changes.length;
  const html = `<div class="k draftbar"><div class="kh"><h2>${n ? `Draft · ${n} change${n > 1 ? "s" : ""} not published` : "Everything is published"}</h2>
    <div class="ph-act"><a class="b q" href="/?apercu=1" target="_blank" rel="noopener">Preview ↗</a>${n ? `<button type="button" class="b q" id="discard">Discard draft</button>` : ""}${n && sf.can_publish ? `<button type="button" class="b p" id="publish">Publish ${n} change${n > 1 ? "s" : ""}…</button>` : ""}</div></div>
    <div class="kb">${n ? `<p class="m">Changed: ${sf.changes.map((k) => esc(KEY_EN[k] || k)).join(", ")}.${sf.can_publish ? "" : " Someone with the Owner, Admin or Content role publishes it."}</p>` : `<p class="m">Saving puts your changes in a draft. Nothing changes on the store until it is published.</p>`}
    ${sf.history.length ? `<details><summary>Published versions (${sf.history.length})</summary><ul class="feed">${sf.history.map((h, i) => `<li><span class="m n">${when(h.created_at)}</span><b>${esc((h.user_email || "").split("@")[0])}</b><span>${i ? `<button type="button" class="linkbtn" data-restore="${h.id}">Put back in the draft</button>` : "current"}</span></li>`).join("")}</ul></details>` : ""}</div></div>`;
  const bind = () => {
    const d = app.querySelector("#discard"), p = app.querySelector("#publish");
    if (d) d.onclick = async () => { if (!confirm("Throw away the draft? The store keeps what is published.")) return; await api("/storefront/draft", { method: "DELETE" }); toast("Draft discarded"); again(); };
    if (p) p.onclick = async () => {
      if (!confirm(`Publish to the store now?\n\n${sf.changes.map((k) => "• " + (KEY_EN[k] || k)).join("\n")}`)) return;
      try { await api("/storefront/publish", { method: "POST" }); toast("Published ✓"); again(); } catch (e) { toast(e.message, true); }
    };
    app.querySelectorAll("[data-restore]").forEach((b) => (b.onclick = async () => {
      if (!confirm("Put this older version in the draft? You can check it with Preview, then publish it.")) return;
      await api(`/storefront/restore/${b.dataset.restore}`, { method: "POST" }); toast("Older version is now the draft"); again();
    }));
  };
  return { html, bind };
}

async function showStorefront() {
  const [sf, products] = await Promise.all([api("/storefront"), api("/products")]);
  const { values: v, sections } = sf;
  const online = products.filter((p) => p.active);
  const withPhoto = online.filter((p) => p.cover);
  const label = (p) => `${p.brand ? p.brand + " " : ""}${p.name} · ${fmt(p.price)} DH${p.stock > 0 ? "" : " (sold out)"}`;
  const photoSelect = (name, cur, none) => `<select name="${name}"><option value="">${none}</option>${withPhoto.map((p) => `<option value="${p.id}"${String(p.id) === String(cur) ? " selected" : ""}>${esc(label(p))}</option>`).join("")}</select>`;
  let order = (v.site_sections || "").split(",").filter((k) => sections[k]);
  const all = Object.keys(sections);
  let sec = order.concat(all.filter((k) => !order.includes(k))).map((k) => ({ k, on: order.includes(k) }));
  let featured = (v.site_featured || "").split(",").filter(Boolean).map(Number).filter((id) => online.some((p) => p.id === id));
  const bar = draftBar(sf, showStorefront);
  app.innerHTML = `${head("Storefront", "Homepage", "Sections, hero, featured products and banner. Founder and About texts are under Pages.")}
  ${bar.html}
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
  </div>
  <div class="order">
    <h2>New gear claim (French)</h2>
    <p class="fine left">Shown to customers only when filled in. Write only what is true for your business.</p>
    <label><span>New gear note <small>(product pages of new items)</small></span><input name="site_new_note" maxlength="120" value="${esc(v.site_new_note)}" placeholder="e.g. Neuf, original, dans son emballage d'origine."></label>
  </div>
  <div class="savebar"><button type="submit">Save draft</button></div>
  </form>`;
  bar.bind();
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
    try { await api("/storefront", { method: "PUT", body }); toast("Draft saved ✓ Preview it, then publish."); showStorefront(); }
    catch (err) { toast(err.message, true); }
  };
}

// ---------- Pages: founder (homepage) and About; same draft as the homepage ----------
async function showPages() {
  const sf = await api("/storefront");
  const v = sf.values;
  const bar = draftBar(sf, showPages);
  const ta = (name, label, rows, max, hint = "") => `<label class="f">${label}${hint ? ` <small>${hint}</small>` : ""}<textarea name="${name}" rows="${rows}" maxlength="${max}">${esc(v[name])}</textarea></label>`;
  app.innerHTML = `${head("Storefront", "Pages", "Texts in French. Delivery, returns and warranty wording comes from Settings → Commerce, so every page says the same thing.")}
  ${bar.html}
  <form id="pgf">
    <section class="k"><div class="kh"><h2>Le fondateur (homepage)</h2></div><div class="kb">
      <label class="f">Quote <small>no quotation marks, they are added</small><input name="site_founder_quote" maxlength="160" value="${esc(v.site_founder_quote)}"></label>
      ${ta("site_founder_text", "Text on computers", 5, 900, "a blank line starts a new paragraph")}
      ${ta("site_founder_short", "Text on phones", 3, 300, "one short paragraph")}
      <p class="m">The founder stays anonymous: no name or photo is shown.</p>
    </div></section>
    <section class="k"><div class="kh"><h2>À propos</h2><a class="linkbtn m" href="/a-propos?apercu=1" target="_blank" rel="noopener">Preview ↗</a></div><div class="kb">
      <label class="f">Title<input name="site_about_title" maxlength="90" value="${esc(v.site_about_title)}"></label>
      ${ta("site_about_intro", "Introduction", 3, 500)}
      ${ta("site_about_offer", "« Ce que nous proposons »", 3, 500)}
      <p class="m">« Pourquoi nous faire confiance » and « Comment ça marche » are built from the commerce settings.</p>
    </div></section>
    <div class="savebar"><button type="submit">Save draft</button></div>
  </form>`;
  bar.bind();
  app.querySelector("#pgf").onsubmit = async (e) => {
    e.preventDefault();
    try { await api("/storefront", { method: "PUT", body: Object.fromEntries(new FormData(e.target)) }); toast("Draft saved ✓ Preview it, then publish."); showPages(); }
    catch (err) { toast(err.message, true); }
  };
}

// ---------- Notes (buying guides) ----------
async function showNotes() {
  const { notes } = await api("/notes");
  const order = notes.map((n) => n.slug);
  app.innerHTML = `${head("Storefront", "Notes", "Buying guides on the store (« Notes » on the homepage). Each note is edited as a draft, then published.", `<button class="b p" id="newnote">+ New note</button>`)}
  ${tbl(["N°", "Note", "On the store", "Draft", ""], notes.map((n, i) => tr([
    `<span class="m n">${String(i + 1).padStart(2, "0")}</span>`,
    `<button class="linkbtn" data-note="${esc(n.slug)}"><b>${esc(n.title)}</b></button><br><span class="m">/guides/${esc(n.slug)}</span>`,
    n.live ? chip("Published", "ok") : n.hidden ? chip("Hidden", "ne") : chip("Not published", "wa"),
    n.draft ? chip("Changes waiting", "ac") : "",
    `<span class="sec-move"><button class="mini" data-up="${i}" aria-label="Move up"${i ? "" : " disabled"}>↑</button><button class="mini" data-down="${i}" aria-label="Move down"${i < notes.length - 1 ? "" : " disabled"}>↓</button></span>`,
  ])))}
  <p class="m">The first published note leads the « Notes » section of the homepage.</p>`;
  app.querySelectorAll("[data-note]").forEach((b) => (b.onclick = () => go("note/" + b.dataset.note)));
  app.querySelectorAll("[data-up],[data-down]").forEach((b) => (b.onclick = async () => {
    const i = +(b.dataset.up ?? b.dataset.down), j = b.dataset.up != null ? i - 1 : i + 1;
    [order[i], order[j]] = [order[j], order[i]];
    await api("/notes/order", { method: "PUT", body: { order } });
    showNotes();
  }));
  app.querySelector("#newnote").onclick = () => showNote("");
}

async function showNote(slug) {
  const n = slug ? await api(`/notes/${slug}`) : { slug: "", title: "", teaser: "", description: "", body: "", links: "", draft: false, live: false, history: [], can_publish: may("publish") };
  history.replaceState(null, "", slug ? `#note/${slug}` : "#notes");
  const acts = slug ? `<a class="b q" href="/guides/${esc(slug)}?apercu=1" target="_blank" rel="noopener">Preview ↗</a>${n.draft ? `<button class="b q" id="ndiscard">Discard draft</button>` : ""}${n.can_publish && n.draft ? `<button class="b p" id="npub">Publish</button>` : ""}${n.can_publish && !n.draft ? (n.live ? `<button class="b q" id="nhide">Hide from the store</button>` : `<button class="b q" id="nshow">Show on the store</button>`) : ""}` : "";
  app.innerHTML = `${head(`<button class="linkbtn m" data-go="notes">Notes</button> / ${slug ? `/guides/${esc(slug)}` : "new"}`, slug ? esc(n.title) : "New note", slug ? `${n.live ? "On the store" : "Not on the store"}${n.draft ? " · a draft is waiting to be published" : ""}` : "Saved as a draft. It appears on the store once published.", acts)}
  <form id="nf" class="k"><div class="kb">
    <label class="f">Title <small>French</small><input name="title" maxlength="90" required value="${esc(n.title)}"></label>
    <label class="f">Teaser <small>one line under the title on cards</small><input name="teaser" maxlength="160" value="${esc(n.teaser)}"></label>
    <label class="f">Description for Google <small>optional</small><input name="description" maxlength="200" value="${esc(n.description)}"></label>
    <label class="f">Text<textarea name="body" rows="18" maxlength="20000" required>${esc(n.body)}</textarea></label>
    <p class="m">Format: <code>## Titre</code> for a section · a blank line between paragraphs · <code>- </code> for a list · <code>**gras**</code> · <code>[texte](/occasion)</code> for a link · <code>| Modèle | Capteur |</code> lines for a comparison table (first line = column titles). No HTML: anything else shows as plain text. 3 sections or more get a contents list.</p>
    <label class="f">« Voir le matériel » links <small>one per line: Label | /page</small><textarea name="links" rows="4" maxlength="1000">${esc(n.links)}</textarea></label>
    <div class="savebar"><button type="submit">Save draft</button></div>
  </div></form>
  ${n.history.length ? `<section class="k"><div class="kh"><h2>Published versions</h2></div><ul class="feed">${n.history.map((h, i) => `<li><span class="m n">${when(h.created_at)}</span><b>${esc((h.user_email || "").split("@")[0])}</b><span>${i ? `<button class="linkbtn" data-nrestore="${h.id}">Put back in the draft</button>` : "current"}</span></li>`).join("")}</ul></section>` : ""}`;
  app.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => go(b.dataset.go)));
  const act = async (a, msg, q) => { if (q && !confirm(q)) return; try { await api(`/notes/${slug}/${a}`, { method: "POST" }); toast(msg); showNote(slug); } catch (e) { toast(e.message, true); } };
  const on = (id, f) => { const el = app.querySelector(id); if (el) el.onclick = f; };
  on("#npub", () => act("publish", "Published ✓", "Publish this note on the store now?"));
  on("#ndiscard", () => act("discard", "Draft discarded", "Throw away the draft? The published note stays as it is."));
  on("#nhide", () => act("hide", "Hidden from the store", "Hide this note from the store? You can show it again later."));
  on("#nshow", () => act("show", "On the store ✓"));
  app.querySelectorAll("[data-nrestore]").forEach((b) => (b.onclick = () => act(`restore/${b.dataset.nrestore}`, "Older version is now the draft", "Put this older version in the draft?")));
  app.querySelector("#nf").onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    try {
      if (slug) { await api(`/notes/${slug}`, { method: "PUT", body }); toast("Draft saved ✓"); showNote(slug); }
      else { const r = await api("/notes", { method: "POST", body }); toast("Draft saved ✓"); go("note/" + r.slug); }
    } catch (err) { toast(err.message, true); }
  };
}

// ---------- Team & roles ----------
async function showTeam() {
  const [users, { roles, perms }] = await Promise.all([api("/users"), api("/roles")]);
  const pick = Object.entries(roles).filter(([, r]) => !r.legacy);
  const roleSel = (cur, attrs = "") => `<select ${attrs}>${cur === "staff" ? `<option value="staff" selected disabled>${esc(roles.staff.label)}</option>` : ""}${pick.map(([k, r]) => `<option value="${k}"${k === cur ? " selected" : ""}>${esc(r.label)}</option>`).join("")}</select>`;
  app.innerHTML = `${head("Settings", "Team & roles", "Roles are checked by the server on every action, including through Claude; the screens only hide what a role can't use.")}
  ${tbl(["Name", "Email", "Role", "Two-step sign-in", "Last sign-in", ""], users.map((u) => tr([
    `<b>${esc(u.name)}</b>${u.must_change ? `<br><span class="m">temporary password</span>` : ""}${u.locked_until && u.locked_until > Date.now() ? `<br><span class="m">locked</span>` : ""}`,
    esc(u.email),
    u.id === user.id ? chip(roles[u.role]?.label || u.role, "ink") : roleSel(u.role, `data-role="${u.id}" aria-label="Role of ${esc(u.name)}"`),
    u.totp_enabled ? chip("On", "ok") : ["owner", "admin"].includes(u.role) ? chip("Required, off", "ba") : chip("Off", "wa"),
    when(u.last_login),
    u.id === user.id ? `<span class="m">you</span>` : `<button class="linkbtn" data-reset="${u.id}">Reset password</button> · <button class="linkbtn" data-del="${u.id}">Remove…</button>`,
  ])))}
  <section class="k"><div class="kh"><h2>What each role can do</h2></div>${tbl(["Permission", ...pick.map(([, r]) => r.label), roles.staff.label], Object.entries(perms).map(([k, label]) => tr([esc(label), ...[...pick, ["staff", roles.staff]].map(([, r]) => (r.perms.includes(k) ? `<b class="ok">✓</b>` : `<span class="m">—</span>`))])))}
  <div class="kb"><p class="m">Owner and Admin must use two-step sign-in. « Staff (before roles) » is for accounts made earlier: choose a new role for them when you can. Changing someone's role signs them out everywhere, Claude included.</p></div></section>
  <form class="k" id="uf"><div class="kh"><h2>Add a team member</h2></div><div class="kb">
    <p class="m">They get a temporary password and choose their own at first sign-in.</p>
    <div class="two">
      <label class="f">Name<input name="name" required maxlength="60"></label>
      <label class="f">Role${roleSel("orders", 'name="role"')}</label>
    </div>
    <label class="f">Email<input name="email" type="email" required></label>
    <label class="f">Temporary password <small>10 characters min.</small><input name="password" required minlength="10" autocomplete="new-password"></label>
    <button type="submit" class="b p">Create account</button>
  </div></form>`;
  app.querySelector("#uf").onsubmit = async (e) => {
    e.preventDefault();
    try { await api("/users", { method: "POST", body: Object.fromEntries(new FormData(e.target)) }); toast("Account created ✓"); showTeam(); }
    catch (err) { toast(err.message, true); }
  };
  app.querySelectorAll("[data-role]").forEach((sel) => (sel.onchange = async () => {
    const u = users.find((x) => x.id === +sel.dataset.role);
    if (!confirm(`Make ${u.name} ${roles[sel.value].label}? They will be signed out everywhere.`)) { sel.value = u.role; return; }
    try { await api(`/users/${u.id}`, { method: "PATCH", body: { role: sel.value } }); toast("Role changed ✓"); showTeam(); } catch (e) { toast(e.message, true); sel.value = u.role; }
  }));
  app.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => {
    if (!confirm("Remove this account? They will be signed out everywhere.")) return;
    try { await api(`/users/${b.dataset.del}`, { method: "DELETE" }); toast("Account removed"); showTeam(); } catch (e) { toast(e.message, true); }
  }));
  app.querySelectorAll("[data-reset]").forEach((b) => (b.onclick = async () => {
    const pw = prompt("New temporary password (10 characters min.). Their two-step sign-in is turned off too:");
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
  const required = ["owner", "admin"].includes(user.role) && (user.need_2fa || user.totp_enabled);
  app.innerHTML = `
  <div class="bar"><h2>My security</h2><span class="muted">${esc(user.role_label || "")}</span></div>
  ${user.need_2fa ? `<div class="banner" role="alert"><b>Turn on two-step sign-in to continue.</b> Your role (${esc(user.role_label)}) can change settings and publish to the store, so a password alone isn't enough.</div>` : ""}
  <div class="order">
    <h2>Two-step verification (2FA) ${user.totp_enabled ? `<span class="tag ok">On</span>` : `<span class="tag off">Off</span>`}</h2>
    <p class="fine left">${user.totp_enabled
      ? "A code from your app is required every time you sign in. If you lose your phone, sign in with one of your recovery codes."
      : "Even if someone steals your password, they can't get in without your phone."}</p>
    <div id="twofa">${user.totp_enabled
      ? `${required ? "" : `<button class="mini danger" id="tfoff">Turn off 2FA</button> `}<button class="mini" id="tfrc">New recovery codes</button>`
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
        const r = await api("/me/2fa/enable", { method: "POST", body: { code: app.querySelector("#tfcode").value } });
        user.totp_enabled = 1; toast("2FA turned on ✓");
        showRecovery(r.recovery, user.need_2fa);
      } catch (e) { toast(e.message, true); }
    };
  };
  const rcb = app.querySelector("#tfrc");
  if (rcb) rcb.onclick = async () => {
    const password = prompt("Your password:"); if (!password) return;
    const code = prompt("Current 2FA code:"); if (!code) return;
    try { const r = await api("/me/2fa/recovery", { method: "POST", body: { password, code } }); showRecovery(r.recovery, false); }
    catch (e) { toast(e.message, true); }
  };
  const off = app.querySelector("#tfoff");
  if (off) off.onclick = async () => {
    const password = prompt("Your password:"); if (!password) return;
    const code = prompt("Current 2FA code:"); if (!code) return;
    try { await api("/me/2fa/disable", { method: "POST", body: { password, code } }); user.totp_enabled = 0; toast("2FA turned off"); showSecurity(); }
    catch (e) { toast(e.message, true); }
  };
}

// Recovery codes are shown once: the server only keeps their fingerprints.
function showRecovery(codes, reload) {
  app.innerHTML = `<div class="bar"><h2>Your recovery codes</h2></div>
  <div class="order">
    <p class="fine left">If you lose your phone, type one of these instead of the 6-digit code. Each works once. Keep them somewhere safe and offline (written down, or in a password manager). They won't be shown again; any older codes no longer work.</p>
    <ol class="codes">${codes.map((c) => `<li><code>${esc(c)}</code></li>`).join("")}</ol>
    <button class="primary" id="rcdone">I've saved them</button>
  </div>`;
  app.querySelector("#rcdone").onclick = () => (reload ? location.reload() : showSecurity());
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
  "2fa.recovery_used": "Recovery code used", "2fa.recovery_new": "New recovery codes", "user.role": "Role changed",
  "storefront.published": "Homepage published", "storefront.discarded": "Homepage draft discarded", "storefront.restored": "Older homepage put in the draft",
  "note.created": "Note created", "note.publish": "Note published", "note.hide": "Note hidden", "note.show": "Note shown", "note.discard": "Note draft discarded", "note.restore": "Older note put in the draft", "note.order": "Notes reordered",
  "commerce.updated": "Commerce rules changed",
  "bulk.applied": "Bulk change", "bulk.undone": "Bulk change undone", "export.csv": "CSV exported", "alerts.updated": "Telegram alerts changed",
  "order.payment": "Payment updated", "order.event": "Order note or call", "order.delivery": "Delivery details", "stock.adjusted": "Stock adjusted",
  "product.archived": "Product archived", "product.restored": "Product restored", "unit.intake": "Unit taken in", "unit.updated": "Unit updated", "unit.published": "Unit published", "unit.unpublished": "Unit taken off the store",
  "import.applied": "CSV import", "media.deleted": "Photo deleted", "media.moved": "Photos moved to R2",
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
async function showAudit(append) {
  const params = new URLSearchParams(Object.entries(auditQ).filter(([, v]) => v));
  if (append) params.set("before", append.next);
  const r = await api("/audit?" + params);
  const rows = append ? append.rows.concat(r.rows) : r.rows;
  const KIND_EN = { security: "Sign-ins & security", orders: "Orders", products: "Products & stock", units: "Used units & buy-ins", storefront: "Storefront", team: "Team", settings: "Settings", claude: "Claude" };
  app.innerHTML = `${head("Insight", "Activity log", "Who did what, newest first. Kept as long as the store exists.")}
  <form class="filters xrow" id="af">
    <input type="search" name="q" placeholder="Search: order ref, product, IP…" value="${esc(auditQ.q)}" aria-label="Search the log">
    <select name="kind" aria-label="Kind"><option value="">Everything</option>${r.kinds.map((k) => `<option value="${k}"${k === auditQ.kind ? " selected" : ""}>${esc(KIND_EN[k] || k)}</option>`).join("")}</select>
    <select name="who" aria-label="Person"><option value="">Everyone</option>${r.people.map((p) => `<option${p === auditQ.who ? " selected" : ""}>${esc(p)}</option>`).join("")}</select>
    <button class="b q sm" type="submit">Filter</button>
  </form>
  ${rows.length ? `<section class="k">${tbl(["When", "Who", "What", "Detail", "IP"], rows.map((x) => tr([
    `<span class="m n">${when(x.created_at)}</span>`,
    esc((x.user_email || "—").replace(/@.*/, "")),
    `<span class="${x.action.startsWith("login.") && x.action !== "login.ok" ? "warn" : ""}">${esc(ACTIONS[x.action] || (x.action.startsWith("mcp.") ? "Claude: " + x.action.slice(4).replace(/_/g, " ") : x.action))}</span>`,
    esc(niceDetail(x.detail || "")).slice(0, 160),
    `<span class="m">${esc(x.ip || "")}</span>`,
  ])))}</section>` : `<p class="empty">Nothing matches.</p>`}
  ${r.next ? `<div class="pager"><button class="b q sm" id="amore">Older →</button></div>` : ""}`;
  app.querySelector("#af").onsubmit = (e) => { e.preventDefault(); auditQ = Object.fromEntries(new FormData(e.target)); showAudit(); };
  const more = app.querySelector("#amore");
  if (more) more.onclick = () => showAudit({ rows, next: r.next });
}

// ---------- Reports ----------
const pct = (x) => (x == null ? "—" : `${Math.round(x * 100)} %`);
async function showReports() {
  const to = reportRange.to || daysAgo(0), from = reportRange.from || daysAgo(reportRange.days - 1);
  const r = await api(`/reports?from=${from}&to=${to}`);
  const D = r.definitions;
  const kpi = (label, val, def, sub = "") => `<div class="kpi"><p class="m">${label}</p><b class="n">${val}</b>${sub ? `<span class="m">${sub}</span>` : ""}<details><summary>How it's counted</summary><p>${esc(def)}</p></details></div>`;
  const max = Math.max(1, ...r.days.map((d) => d.revenue));
  app.innerHTML = `${head("Insight", "Reports", `${from} → ${to} · dates and times in UTC`, `<button class="b q" id="rexp">Export orders…</button>`)}
  <form class="filters xrow" id="rf">
    <div class="seg">${[7, 30, 90, 365].map((n) => `<button type="button" data-days="${n}" class="${!reportRange.from && reportRange.days === n ? "on" : ""}">${n === 365 ? "12 months" : n + " days"}</button>`).join("")}</div>
    <label class="f">From<input type="date" name="from" value="${from}"></label><label class="f">To<input type="date" name="to" value="${to}"></label><button class="b q sm" type="submit">Show</button>
  </form>
  <div class="kpis4">
    ${kpi("Delivered revenue", `${fmt(r.revenue)} DH`, D.revenue, `${r.delivered} order${r.delivered === 1 ? "" : "s"} delivered`)}
    ${kpi("Cash received", `${fmt(r.cash.amount)} DH`, D.cash, `${r.cash.n} order${r.cash.n === 1 ? "" : "s"}`)}
    ${kpi("Average delivered order", r.aov == null ? "—" : `${fmt(r.aov)} DH`, D.aov)}
    ${kpi("Orders placed", fmt(r.placed), D.placed, `${r.cancelled} cancelled`)}
    ${kpi("Confirmation rate", pct(r.confirmRate), D.confirmRate)}
    ${kpi("Failed deliveries", pct(r.failRate), D.failRate, `${r.failed} of ${r.shipped} handed to the courier`)}
    ${r.margin ? kpi("Margin on used units", `${fmt(r.margin.margin)} DH`, D.margin, `${r.margin.withCost} of ${r.margin.units} sold unit${r.margin.units === 1 ? "" : "s"} have a cost${r.margin.sold ? ` · ${pct(r.margin.margin / r.margin.sold)} of their price` : ""}`) : ""}
  </div>
  <section class="k"><div class="kh"><h2>Delivered revenue per day</h2><span class="m">Highest day ${fmt(max === 1 ? 0 : max)} DH</span></div><div class="kb"><div class="bars rbars" role="img" aria-label="Delivered revenue per day">${r.days.map((d) => `<span class="bar" data-h="${Math.max(2, Math.round((d.revenue / max) * 120))}" title="${d.d}: ${fmt(d.revenue)} DH, ${d.n} order${d.n === 1 ? "" : "s"}"></span>`).join("")}</div><div class="xrow m"><span>${from}</span><span>${to}</span></div></div></section>
  <div class="split">
    <section class="k"><div class="kh"><h2>Top products</h2><span class="m">Delivered orders</span></div>${r.top.length ? tbl(["Product", "Sold", "Revenue"], r.top.map((t) => tr([esc(t.name), String(t.qty), `${fmt(t.revenue)} DH`], [1, 2])), [1, 2]) : `<p class="empty">Nothing delivered in this period.</p>`}</section>
    <section class="k"><div class="kh"><h2>Cities</h2><span class="m">Delivered orders</span></div>${r.cities.length ? tbl(["City", "Orders", "Revenue"], r.cities.map((c) => tr([esc(title(c.city)), String(c.n), `${fmt(c.revenue)} DH`], [1, 2])), [1, 2]) : `<p class="empty">Nothing delivered in this period.</p>`}</section>
  </div>
  <section class="k"><div class="kh"><h2>Orders placed in the period, by status today</h2></div><div class="kb">${Object.keys(r.byStatus).length ? STATUSES.filter((x) => r.byStatus[x]).map((x) => `${chip(STATUS_EN[x], STATUS_CLS[x])} <b class="n">${r.byStatus[x]}</b>`).join(" &nbsp; ") : `<p class="m">No orders in this period.</p>`}</div></section>`;
  app.querySelectorAll(".rbars [data-h]").forEach((b) => (b.style.height = b.dataset.h + "px"));
  app.querySelectorAll("[data-days]").forEach((b) => (b.onclick = () => { reportRange = { days: +b.dataset.days }; showReports(); }));
  app.querySelector("#rf").onsubmit = (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); reportRange = { days: 30, from: f.from, to: f.to }; showReports(); };
  app.querySelector("#rexp").onclick = () => exportPanel("orders", "orders", true);
}

// ---------- Used units: intake → inspection → grade → price → unit photos → publish → sold → warranty ----------
const STAGE_EN = { awaiting: "Awaiting inspection", inspecting: "Under inspection", repair: "Needs repair", photos: "Ready for photos", ready: "Ready to publish", live: "On the store", reserved: "Reserved in an order", sold: "Sold" };
const STAGE_CLS = { awaiting: "wa", inspecting: "wa", repair: "ba", photos: "wa", ready: "ac", live: "ok", reserved: "ink", sold: "ne" };
const STAGE_ORDER = ["awaiting", "inspecting", "repair", "photos", "ready", "live", "reserved", "sold"];
let unitFilter = "";
async function showUnits() {
  const units = await api("/units");
  const cnt = (k) => units.filter((u) => u.stage === k).length;
  const list = unitFilter ? units.filter((u) => u.stage === unitFilter) : units.filter((u) => u.stage !== "sold");
  app.innerHTML = `
  ${head("Stock / Used units", "Used units", "One record per physical item. A unit goes on the store only once inspected, graded, priced and photographed.", `<button class="b p" id="intake">+ Take in a unit</button>`)}
  <div class="pipe">${STAGE_ORDER.map((k) => `<button data-stage="${k}"${unitFilter === k ? ' class="on"' : ""}><span class="m">${STAGE_EN[k]}</span><b class="n ${cnt(k) ? STAGE_CLS[k] : ""}">${cnt(k)}</b></button>`).join("")}</div>
  ${unitFilter ? `<p class="fine"><button class="linkbtn" id="allu">← All units (except sold)</button></p>` : ""}
  ${list.length ? `<section class="k">${tbl(["Ref", "Unit", "Grade", "Price", "Stage", "Inspection", "Unit photos", "Received", ""], list.map((u) => tr([
    `<a href="#unit/${u.id}" class="m strong">${u.ref}</a>`, esc(`${u.brand ? u.brand + " " : ""}${u.name}`), u.grade ? esc(grades[u.grade]) : `<span class="ne">—</span>`, `${fmt(u.price)} DH`,
    chip(STAGE_EN[u.stage], STAGE_CLS[u.stage]), `${u.insp.recorded}/${u.insp.total}${u.insp.notTested ? ` <span class="wa">· ${u.insp.notTested} not tested</span>` : ""}${u.insp.defects ? ` <span class="ba">· ${u.insp.defects} defect${u.insp.defects > 1 ? "s" : ""}</span>` : ""}`,
    `<span class="${u.demo || u.own_photos < 3 ? "wa" : "ok"}">${u.demo ? 0 : u.own_photos} / 3</span>`, esc(u.acquired_at || "—"), `<a class="b q sm" href="#unit/${u.id}">Open</a>`], [3], ` data-row="${u.id}"`)), [3])}</section>`
    : `<p class="empty">${units.length ? "No unit at this stage." : "No used units yet. Take one in to start its record."}</p>`}`;
  app.querySelector("#intake").onclick = () => go("intake");
  app.querySelectorAll("[data-stage]").forEach((b) => (b.onclick = () => { unitFilter = unitFilter === b.dataset.stage ? "" : b.dataset.stage; showUnits(); }));
  const allu = app.querySelector("#allu"); if (allu) allu.onclick = () => { unitFilter = ""; showUnits(); };
  app.querySelectorAll("[data-row]").forEach((r) => (r.onclick = (e) => { if (!e.target.closest("a,button")) go("unit/" + r.dataset.row); }));
}

async function showIntake() {
  const buyins = (await api("/sell")).filter((b) => b.status !== "declined" && b.status !== "bought");
  const opt = (obj, val) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === val ? " selected" : ""}>${v}</option>`).join("");
  app.innerHTML = `
  ${head("Stock / Used units / New", "Take in a used unit", "It gets its TM-U reference now and stays off the store until it is inspected, graded and photographed.", `<button class="b q" id="back">← Used units</button>`)}
  <form class="order" id="intf">
    <div class="two"><label class="f">Brand<input name="brand" maxlength="40" placeholder="Canon"></label><label class="f">Model<input name="name" required maxlength="120" placeholder="EOS R6"></label></div>
    <div class="two"><label class="f">Category<select name="category" required>${opt({ "": "— choose —", ...categories }, "")}</select></label><label class="f">Serial number <small>private · for warranty</small><input name="serial" maxlength="80"></label></div>
    <div class="two"><label class="f">Where it came from<select name="source">${opt({ "Walk-in seller": "Walk-in seller", "Buy-in request": "Buy-in request (from the website)", Supplier: "Supplier", "Trade-in": "Trade-in" }, "Walk-in seller")}</select></label>
      <label class="f">Linked buy-in request <small>optional</small><select name="buyin_id"><option value="">—</option>${buyins.map((b) => `<option value="${b.id}">${esc(b.ref)} · ${esc(b.model)}${b.asking_price ? ` · asked ${fmt(b.asking_price)} DH` : ""}</option>`).join("")}</select></label></div>
    <div class="two"><label class="f">Received on<input name="acquired_at" type="date" value="${new Date().toISOString().slice(0, 10)}"></label>${may("costs") ? `<label class="f">Cost (DH) <small>private · never on the store</small><input name="cost" type="number" min="0" inputmode="numeric"></label>` : ""}</div>
    <div class="two"><label class="f">Asking price (DH)<input name="price" type="number" min="1" inputmode="numeric" required><small>You can change it after inspection</small></label><label class="f">Shutter count <small>cameras, if known</small><input name="shutter_count" type="number" min="0" inputmode="numeric"></label></div>
    <label class="f">What came with it<input name="accessories" maxlength="300" placeholder="Battery, charger, strap, body cap"></label>
    <label class="f">First look <small>internal · what you saw on arrival</small><textarea name="note" rows="3" maxlength="600" placeholder="Grip rubber slightly worn. Screen clean. Sensor to check."></textarea></label>
    <div class="savebar"><button type="submit" id="save">Create unit and start inspection →</button></div>
  </form>`;
  app.querySelector("#back").onclick = () => go("units");
  const f = app.querySelector("#intf");
  f.querySelector("[name=buyin_id]").onchange = (e) => { if (e.target.value) f.querySelector("[name=source]").value = "Buy-in request"; };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = app.querySelector("#save"); btn.disabled = true;
    try { const r = await api("/units", { method: "POST", body: Object.fromEntries(new FormData(f)) }); toast(`TM-U${String(r.id).padStart(4, "0")} created ✓`); go("unit/" + r.id); }
    catch (err) { toast(err.message, true); btn.disabled = false; }
  };
}

async function showUnit(id) {
  const u = await api(`/units/${id}`);
  let insp = {};
  try { insp = JSON.parse(u.inspection || "null") || {}; } catch {}
  insp.checks = insp.checks || {};
  const list = CFG.checklists[u.category] || [];
  const life = ["Taken in", "Inspected", "Graded and priced", "Unit photos", "On the store", "Sold", "Under warranty"];
  const done = [true, u.insp.complete, !!u.grade && u.price > 0, !u.demo && u.own_photos >= 3, ["live", "reserved", "sold"].includes(u.stage), u.stage === "sold", !!u.warranty_until];
  const margin = u.cost ? u.price - u.cost : null;
  const RES = { ok: ["OK", "ok"], defect: ["Defect", "ba"], na: ["N/A", "ne"], nt: ["Not tested", "wa"] };
  app.innerHTML = `
  ${head(`Stock / Used units / ${u.ref}`, `${u.ref} · ${esc(`${u.brand ? u.brand + " " : ""}${u.name}`)}`, `${chip(STAGE_EN[u.stage], STAGE_CLS[u.stage])} ${u.grade ? esc(grades[u.grade]) + " · " : ""}${fmt(u.price)} DH`,
    `<button class="b q" id="back">← Used units</button>${u.slug ? `<a class="b q" href="/p/${esc(u.slug)}" target="_blank" rel="noopener">${u.active ? "View on store ↗" : "Preview ↗"}</a>` : ""}${u.stage === "live" ? `<button class="b q" id="unpub">Take off the store</button>` : u.stock > 0 ? `<button class="b p" id="pub"${u.problems.length ? " disabled" : ""}>Publish</button>` : ""}`)}
  <ol class="steps-bar">${life.map((l, i) => `<li class="${done[i] ? "done" : ""}">${done[i] ? "✓ " : ""}${l}</li>`).join("")}</ol>
  ${u.problems.length && u.stock > 0 && u.stage !== "live" ? `<p class="banner wa">! Can't be published yet: ${u.problems.map(esc).join(" · ")}.</p>` : ""}
  <div class="split">
    <div class="stack">
      <form class="k" id="inspf"><div class="kh"><h2>Inspection · ${u.insp.recorded} of ${u.insp.total}</h2><label class="row m">Inspected on <input type="date" id="idate" value="${esc(insp.date || new Date().toISOString().slice(0, 10))}"></label></div>
        <div class="tw"><table class="t insp-t"><thead><tr><th>Check</th><th>Result</th><th>Note <span class="ne">(required for Defect and Not tested · French, shown to customers)</span></th></tr></thead><tbody>
        ${list.map(([k, en]) => { const [r, note] = insp.checks[k] || ["", ""]; return `<tr><td><b>${esc(en)}</b></td><td><div class="segr" role="radiogroup" aria-label="${esc(en)}">${Object.entries(RES).map(([v, [l]]) => `<label class="${r === v ? "on " + RES[v][1] : ""}"><input type="radio" name="ck-${k}" value="${v}"${r === v ? " checked" : ""}>${l}</label>`).join("")}</div></td><td><input data-note="${k}" maxlength="160" value="${esc(note || "")}" placeholder="${r === "defect" ? "Describe the defect" : r === "nt" ? "Why not tested" : "Optional"}"></td></tr>`; }).join("")}
        </tbody></table></div>
        <div class="kb row"><button class="b k" type="submit">Save inspection</button><span class="fine">« Not tested » keeps the unit off the store and is never shown to customers as checked.</span></div></form>
      <section class="k"><div class="kh"><h2>Photos of this unit · ${u.demo ? 0 : u.own_photos} of 3 needed</h2><button class="b q sm" id="photos">Add or manage photos</button></div><div class="kb">
        ${u.images.length ? `<div class="uthumbs">${u.images.map((im) => `<figure><img src="/img/${im.id}/t" alt="" loading="lazy"><figcaption class="m">${im.credit ? "Credited · not this unit" : u.demo ? "Demo drawing" : "Unit photo"}</figcaption></figure>`).join("")}</div>` : `<p class="muted">No photos yet.</p>`}
        <p class="fine">Take them here, of this exact item: front, back, top, mount or sensor, screen, what's included. Credited model photos and demo drawings don't count and never show on a used unit's page.</p></div></section>
      ${u.orders.length ? `<section class="k"><div class="kh"><h2>Orders</h2></div>${tbl(["Order", "Placed", "Customer", "Status"], u.orders.map((o) => tr([`<a href="#order/${o.id}" class="m strong">${esc(o.ref)}</a>`, when(o.created_at), esc(`${o.customer_name} · ${title(o.city)}`), chip(STATUS_EN[o.status] || o.status, STATUS_CLS[o.status])])))}</section>` : ""}
    </div>
    <aside class="stack rail">
      <form class="k" id="gradef"><div class="kh"><h2>Grade and price</h2></div><div class="kb grid1">
        <label class="f">Grade <small>shown to customers</small><select name="grade">${Object.entries(grades).map(([k, v]) => `<option value="${k}"${k === (u.grade || "") ? " selected" : ""}>${v}</option>`).join("")}</select></label>
        <label class="f">Why this grade <small>internal</small><input name="grade_reason" maxlength="300" value="${esc(u.grade_reason || "")}"></label>
        <div class="two"><label class="f">Price (DH)<input name="price" type="number" min="1" inputmode="numeric" value="${u.price ?? ""}"></label><label class="f">New price (DH)<input name="new_price" type="number" min="0" inputmode="numeric" value="${u.new_price ?? ""}"></label></div>
        ${may("costs") ? `<div class="two"><label class="f">Cost (DH) · private<input name="cost" type="number" min="0" inputmode="numeric" value="${u.cost ?? ""}"></label><div class="f">Margin · private<b class="n">${margin != null ? `${fmt(margin)} DH · ${Math.round((margin / u.price) * 100)} %` : "—"}</b></div></div>` : ""}
        ${u.category === "boitier" ? `<label class="f">Shutter count<input name="shutter_count" type="number" min="0" inputmode="numeric" value="${u.shutter_count ?? ""}"></label>` : ""}
        <label class="f">Notes on this unit <small>French, shown to customers</small><textarea name="notes" rows="2" maxlength="600">${esc(u.notes || "")}</textarea></label>
        <button class="b k" type="submit">Save</button></div></form>
      <form class="k" id="intakef"><div class="kh"><h2>Intake record</h2></div><div class="kb grid1">
        <label class="f">Serial number · private<input name="serial" maxlength="80" value="${esc(u.serial || "")}"></label>
        <div class="two"><label class="f">Source<input name="source" maxlength="40" value="${esc(u.source || "")}"></label><label class="f">Received on<input name="acquired_at" type="date" value="${esc(u.acquired_at || "")}"></label></div>
        <label class="f">Came with<input name="accessories" maxlength="300" value="${esc(u.accessories || "")}"></label>
        ${u.buyin ? `<p class="fine">From buy-in request <b>${esc(u.buyin.ref)}</b> · ${esc(u.buyin.model)}${u.buyin.asking_price ? ` · asked ${fmt(u.buyin.asking_price)} DH` : ""}</p>` : ""}
        <button class="b q" type="submit">Save intake</button></div></form>
      <section class="k"><div class="kh"><h2>Repair</h2></div><div class="kb"><p class="fine">A unit that needs repair leaves the store until it is fixed and re-inspected.</p><button class="b ${u.unit_status === "repair" ? "k" : "q"}" id="repair">${u.unit_status === "repair" ? "Repaired: back to inspection" : "Mark « needs repair »"}</button></div></section>
      ${u.warranty_until ? `<section class="k"><div class="kh"><h2>Warranty</h2>${chip(new Date(u.warranty_until) > new Date() ? "Active" : "Ended", new Date(u.warranty_until) > new Date() ? "ok" : "ne")}</div><div class="kb"><p>Sold in <b>${esc(u.sold_ref)}</b>, delivered ${when(u.delivered_at).split(",")[0]}.<br>Covered until <b>${esc(u.warranty_until)}</b>${u.serial ? ` · serial ${esc(u.serial)}` : ""}.</p></div></section>` : ""}
    </aside>
  </div>`;
  app.querySelector("#back").onclick = () => go("units");
  const patch = async (body, msg = "Saved ✓") => { try { await api(`/units/${u.id}`, { method: "PATCH", body: { ...body, version: u.version ?? 0 } }); toast(msg); showUnit(u.id); } catch (e) { toast(e.message, true); } };
  // Result buttons light up as they are picked; the note's hint follows the result.
  app.querySelectorAll(".segr input").forEach((r) => (r.onchange = () => {
    const g = r.closest(".segr"); g.querySelectorAll("label").forEach((l) => (l.className = l.querySelector("input").checked ? "on " + RES[l.querySelector("input").value][1] : ""));
    const n = app.querySelector(`[data-note="${r.name.slice(3)}"]`); n.placeholder = r.value === "defect" ? "Describe the defect" : r.value === "nt" ? "Why not tested" : "Optional"; if (r.value === "defect" || r.value === "nt") n.focus();
  }));
  app.querySelector("#inspf").onsubmit = (e) => {
    e.preventDefault();
    const checks = {};
    for (const [k, en] of list) {
      const r = app.querySelector(`[name="ck-${k}"]:checked`)?.value, note = app.querySelector(`[data-note="${k}"]`).value.trim();
      if (!r) continue;
      if ((r === "defect" || r === "nt") && !note) { toast(`${en}: ${r === "defect" ? "describe the defect" : "say why it wasn't tested"}`, true); app.querySelector(`[data-note="${k}"]`).focus(); return; }
      checks[k] = [r, r === "na" ? "" : note];
    }
    patch({ inspection: JSON.stringify({ date: app.querySelector("#idate").value, checks }) }, "Inspection saved ✓");
  };
  app.querySelector("#gradef").onsubmit = (e) => { e.preventDefault(); patch(Object.fromEntries(new FormData(e.target))); };
  app.querySelector("#intakef").onsubmit = (e) => { e.preventDefault(); patch(Object.fromEntries(new FormData(e.target))); };
  app.querySelector("#repair").onclick = () => patch({ repair: u.unit_status !== "repair" }, u.unit_status === "repair" ? "Back to inspection ✓" : "Marked « needs repair » · off the store");
  app.querySelector("#photos").onclick = async () => editProduct(await api(`/products/${u.id}`));
  const pub = app.querySelector("#pub");
  if (pub) pub.onclick = async () => { if (!confirm(`Put ${u.ref} on the store at ${fmt(u.price)} DH?`)) return; try { await api(`/units/${u.id}/publish`, { method: "POST", body: { on: true } }); toast("On the store ✓"); showUnit(u.id); } catch (e) { toast(e.message, true); } };
  const unpub = app.querySelector("#unpub");
  if (unpub) unpub.onclick = async () => { try { await api(`/units/${u.id}/publish`, { method: "POST", body: { on: false } }); toast("Taken off the store"); showUnit(u.id); } catch (e) { toast(e.message, true); } };
}
