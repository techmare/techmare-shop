// Backoffice UI. Plain JS, no build step, no inline scripts (strict CSP).
const CFG = JSON.parse(document.getElementById("tm-config").textContent);
const { categories, conditions, user, csrf } = CFG;
const STATUSES = ["nouvelle", "confirmée", "expédiée", "livrée", "annulée"];
const app = document.getElementById("app");
const tabsEl = document.getElementById("tabs");
const isOwner = user.role === "owner";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (n) => (n == null ? "" : Number(n).toLocaleString("fr-FR"));
const intl = (p) => { const d = String(p).replace(/\D/g, ""); return d.startsWith("0") ? "212" + d.slice(1) : d; };
const when = (s) => (s ? new Date(s.replace(" ", "T") + "Z").toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—");

async function api(path, opts = {}) {
  const res = await fetch("/api/admin" + path, {
    method: opts.method || "GET",
    headers: { "content-type": "application/json", "X-CSRF-Token": csrf },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
  });
  if (res.status === 401) { location.reload(); throw new Error("Session expirée"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Erreur");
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
  ["dashboard", "Tableau de bord", showDashboard],
  ["orders", "Commandes", showOrders],
  ["products", "Produits", showProducts],
  ...(isOwner ? [["team", "Équipe", showTeam]] : []),
  ["security", "Sécurité", showSecurity],
  ...(isOwner ? [["audit", "Journal", showAudit]] : []),
];

function go(tab) {
  const t = TABS.find((x) => x[0] === tab) || TABS[0];
  tabsEl.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.tab === t[0]));
  history.replaceState(null, "", "#" + t[0]);
  app.innerHTML = `<p class="empty">Chargement…</p>`;
  t[2]().catch((e) => (app.innerHTML = `<p class="error">${esc(e.message)}</p>`));
}

if (user.must_change) {
  tabsEl.remove();
  showForcedPassword();
} else {
  tabsEl.innerHTML = TABS.map(([k, label]) => `<button data-tab="${k}">${label}</button>`).join("");
  tabsEl.querySelectorAll("button").forEach((b) => (b.onclick = () => go(b.dataset.tab)));
  go(location.hash.slice(1) || "dashboard");
}

// ---------- Dashboard ----------
async function showDashboard() {
  const s = await api("/stats");
  const n = (k) => s.byStatus[k] || 0;
  app.innerHTML = `
  <div class="bar"><h2>Bonjour ${esc(user.name)} 👋</h2></div>
  <div class="kpis">
    <button class="kpi alert" data-go="orders"><span>À confirmer</span><b>${n("nouvelle")}</b></button>
    <div class="kpi"><span>À expédier</span><b>${n("confirmée")}</b></div>
    <div class="kpi"><span>En livraison</span><b>${n("expédiée")}</b></div>
    <div class="kpi"><span>Encaissé ce mois</span><b>${fmt(s.month.revenue)} DH</b><small>${s.month.n} livrée${s.month.n > 1 ? "s" : ""}</small></div>
    <div class="kpi"><span>Produits en stock</span><b>${s.stock.in_stock}</b><small>sur ${s.stock.products} en ligne</small></div>
    <div class="kpi"><span>Valeur du stock</span><b>${fmt(s.stock.stock_value)} DH</b></div>
  </div>
  <div class="bar"><h2>Dernières commandes</h2></div>
  ${s.recent.length ? `<div class="list">${s.recent.map(orderCard).join("")}</div>` : `<p class="empty">Pas encore de commande.</p>`}`;
  app.querySelector("[data-go]").onclick = () => go("orders");
  bindOrderSelects();
}

// ---------- Orders ----------
let orderFilter = { status: "", q: "" };
async function showOrders() {
  const params = new URLSearchParams(Object.entries(orderFilter).filter(([, v]) => v));
  const orders = await api("/orders?" + params);
  app.innerHTML = `
  <div class="bar"><h2>Commandes</h2></div>
  <div class="filters">
    <input type="search" id="oq" placeholder="Réf, nom, téléphone, ville…" value="${esc(orderFilter.q)}">
    <select id="os"><option value="">Tous les statuts</option>${STATUSES.map((s) => `<option${s === orderFilter.status ? " selected" : ""}>${s}</option>`).join("")}</select>
  </div>
  ${orders.length ? `<div class="list">${orders.map(orderCard).join("")}</div>` : `<p class="empty">Aucune commande.</p>`}`;
  let timer;
  app.querySelector("#oq").oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { orderFilter.q = e.target.value.trim(); showOrders(); }, 400); };
  app.querySelector("#os").onchange = (e) => { orderFilter.status = e.target.value; showOrders(); };
  bindOrderSelects();
}

function orderCard(o) {
  return `<div class="item" data-status="${esc(o.status)}">
    <div class="item-head"><b>${esc(o.ref)}</b><span class="muted">${when(o.created_at)}</span></div>
    <div class="item-title">${esc(o.product_name)} · <b>${fmt(o.price)} DH</b></div>
    <div>${esc(o.customer_name)} — ${esc(o.city)}${o.address ? ", " + esc(o.address) : ""}</div>
    ${o.note ? `<div class="muted">📝 ${esc(o.note)}</div>` : ""}
    <div class="item-actions">
      <a class="mini" href="tel:${esc(o.phone.replace(/[^\d+]/g, ""))}">📞 ${esc(o.phone)}</a>
      <a class="mini wa" href="https://wa.me/${intl(o.phone)}" target="_blank" rel="noopener">WhatsApp</a>
      <select data-order="${o.id}">${STATUSES.map((s) => `<option${s === o.status ? " selected" : ""}>${s}</option>`).join("")}</select>
    </div>
  </div>`;
}

function bindOrderSelects() {
  app.querySelectorAll("select[data-order]").forEach((s) =>
    s.addEventListener("change", async () => {
      try {
        await api(`/orders/${s.dataset.order}`, { method: "PATCH", body: { status: s.value } });
        s.closest(".item").dataset.status = s.value;
        toast("Statut mis à jour");
      } catch (e) { toast(e.message, true); }
    })
  );
}

// ---------- Products ----------
async function showProducts() {
  const products = await api("/products");
  app.innerHTML = `
    <div class="bar"><h2>Produits</h2><button class="primary" id="add">+ Ajouter</button></div>
    ${products.length ? "" : `<p class="empty">Aucun produit. Ajoutez le premier !</p>`}
    <div class="list">${products
      .map(
        (p) => `<button class="item prod" data-id="${p.id}">
        <div class="pthumb">${p.cover ? `<img src="/img/${p.cover}/t" alt="" loading="lazy">` : ""}</div>
        <div>
          <div class="item-title">${esc(p.name)}</div>
          <div class="muted">${fmt(p.price)} DH · ${esc(conditions[p.condition])} · stock ${p.stock}${p.active ? "" : " · masqué"}</div>
        </div>
      </button>`
      )
      .join("")}</div>`;
  app.querySelector("#add").onclick = () => editProduct(null);
  app.querySelectorAll(".prod").forEach((b) => (b.onclick = async () => editProduct(await api(`/products/${b.dataset.id}`))));
}

function editProduct(p) {
  const isNew = !p;
  p = p || { category: "boitier", condition: "occasion", stock: 1, active: 1, images: [] };
  let images = (p.images || []).map((id) => ({ id }));
  const opt = (obj, val) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === val ? " selected" : ""}>${v}</option>`).join("");

  app.innerHTML = `
  <div class="bar"><button class="linkbtn" id="back">← Produits</button><h2>${isNew ? "Nouveau produit" : "Modifier"}</h2></div>
  <form class="order" id="pf">
    <div class="photos" id="photos"></div>
    <label class="addphoto">+ Ajouter des photos<input type="file" accept="image/*" multiple hidden id="files"></label>
    <label>Nom<input name="name" required maxlength="120" value="${esc(p.name)}" placeholder="A7 III + 28-70mm"></label>
    <div class="two">
      <label>Marque<input name="brand" maxlength="40" value="${esc(p.brand)}" placeholder="Sony"></label>
      <label>Catégorie<select name="category">${opt(categories, p.category)}</select></label>
    </div>
    <div class="two">
      <label>État<select name="condition">${opt(conditions, p.condition)}</select></label>
      <label>Déclenchements<input name="shutter_count" type="number" min="0" inputmode="numeric" value="${p.shutter_count ?? ""}" placeholder="occasion"></label>
    </div>
    <div class="two">
      <label>Prix (DH)<input name="price" type="number" min="0" inputmode="numeric" required value="${p.price ?? ""}"></label>
      <label><span>Ancien prix <small>(barré)</small></span><input name="old_price" type="number" min="0" inputmode="numeric" value="${p.old_price ?? ""}"></label>
    </div>
    <div class="two">
      <label>Stock<input name="stock" type="number" min="0" inputmode="numeric" value="${p.stock ?? 1}"></label>
      <label>Visible<select name="active"><option value="1"${p.active ? " selected" : ""}>En ligne</option><option value="0"${p.active ? "" : " selected"}>Masqué</option></select></label>
    </div>
    <label>Description<textarea name="description" rows="6" maxlength="4000" placeholder="État, ce qui est inclus, garantie…">${esc(p.description)}</textarea></label>
    <button type="submit" id="save">${isNew ? "Mettre en ligne" : "Enregistrer"}</button>
    ${isNew ? "" : `<div class="row-btns"><a class="mini" href="/p/${esc(p.slug)}" target="_blank">Voir la page</a>${isOwner ? `<button type="button" class="mini danger" id="del">Supprimer</button>` : ""}</div>`}
  </form>`;

  const photos = app.querySelector("#photos");
  const drawPhotos = () => {
    photos.innerHTML = images
      .map(
        (img, i) => `<div class="ph-item">
        <img src="${img.id ? `/img/${img.id}/t` : img.preview}" alt="">
        ${i === 0 ? `<span class="cover">Couverture</span>` : `<button type="button" data-first="${i}" title="Mettre en couverture">★</button>`}
        <button type="button" data-rm="${i}" class="rm" title="Retirer">×</button>
      </div>`
      )
      .join("");
    photos.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { images.splice(+b.dataset.rm, 1); drawPhotos(); }));
    photos.querySelectorAll("[data-first]").forEach((b) => (b.onclick = () => { images.unshift(images.splice(+b.dataset.first, 1)[0]); drawPhotos(); }));
  };
  drawPhotos();

  app.querySelector("#files").onchange = async (e) => {
    for (const file of e.target.files) {
      if (images.length >= 8) { toast("8 photos maximum", true); break; }
      try { images.push(await compress(file)); } catch { toast("Photo illisible", true); }
      drawPhotos();
    }
    e.target.value = "";
  };

  app.querySelector("#back").onclick = () => go("products");
  const del = app.querySelector("#del");
  if (del) del.onclick = async () => {
    if (!confirm("Supprimer ce produit ?")) return;
    try { await api(`/products/${p.id}`, { method: "DELETE" }); toast("Supprimé"); go("products"); } catch (e) { toast(e.message, true); }
  };

  app.querySelector("#pf").onsubmit = async (e) => {
    e.preventDefault();
    const btn = app.querySelector("#save");
    btn.disabled = true; btn.textContent = "Envoi…";
    const body = Object.fromEntries(new FormData(e.target));
    body.active = body.active === "1";
    body.images = images.map((i) => (i.id ? { id: i.id } : { data: i.data, thumb: i.thumb, mime: i.mime }));
    try {
      await api(isNew ? "/products" : `/products/${p.id}`, { method: isNew ? "POST" : "PUT", body });
      toast(isNew ? "Produit en ligne ✓" : "Enregistré ✓");
      go("products");
    } catch (err) {
      toast(err.message, true);
      btn.disabled = false; btn.textContent = isNew ? "Mettre en ligne" : "Enregistrer";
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
  return { data: full.split(",")[1], thumb: thumb.split(",")[1], mime, preview: thumb };
}

// ---------- Team (owner) ----------
async function showTeam() {
  const users = await api("/users");
  app.innerHTML = `
  <div class="bar"><h2>Équipe</h2></div>
  <div class="list">${users
    .map(
      (u) => `<div class="item">
      <div class="item-head"><b>${esc(u.name)}</b><span class="tag ${u.role}">${u.role === "owner" ? "Propriétaire" : "Équipe"}</span></div>
      <div class="muted">${esc(u.email)}</div>
      <div class="muted">Dernière connexion : ${when(u.last_login)} · 2FA ${u.totp_enabled ? "✓" : "✗"}${u.must_change ? " · mot de passe temporaire" : ""}${u.locked_until && u.locked_until > Date.now() ? " · 🔒 verrouillé" : ""}</div>
      ${u.id === user.id ? "" : `<div class="item-actions"><button class="mini" data-reset="${u.id}">Nouveau mot de passe</button><button class="mini danger" data-del="${u.id}">Retirer</button></div>`}
    </div>`
    )
    .join("")}</div>
  <form class="order" id="uf">
    <h2>Ajouter un membre</h2>
    <p class="fine left">Il recevra un mot de passe temporaire à changer à sa première connexion. Rôle « Équipe » : commandes et produits uniquement.</p>
    <div class="two">
      <label>Nom<input name="name" required maxlength="60"></label>
      <label>Rôle<select name="role"><option value="staff">Équipe</option><option value="owner">Propriétaire</option></select></label>
    </div>
    <label>Email<input name="email" type="email" required></label>
    <label><span>Mot de passe temporaire <small>(10 car. min.)</small></span><input name="password" required minlength="10" autocomplete="new-password"></label>
    <button type="submit">Créer le compte</button>
  </form>`;
  app.querySelector("#uf").onsubmit = async (e) => {
    e.preventDefault();
    try { await api("/users", { method: "POST", body: Object.fromEntries(new FormData(e.target)) }); toast("Compte créé ✓"); showTeam(); }
    catch (err) { toast(err.message, true); }
  };
  app.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => {
    if (!confirm("Retirer ce compte ? Il sera déconnecté partout.")) return;
    try { await api(`/users/${b.dataset.del}`, { method: "DELETE" }); toast("Compte retiré"); showTeam(); } catch (e) { toast(e.message, true); }
  }));
  app.querySelectorAll("[data-reset]").forEach((b) => (b.onclick = async () => {
    const pw = prompt("Nouveau mot de passe temporaire (10 caractères min.) :");
    if (!pw) return;
    try { await api(`/users/${b.dataset.reset}/reset`, { method: "POST", body: { password: pw } }); toast("Mot de passe réinitialisé"); showTeam(); } catch (e) { toast(e.message, true); }
  }));
}

// ---------- Security (my account) ----------
function passwordForm(title, intro = "") {
  return `<form class="order" id="pwf">
    <h2>${title}</h2>${intro}
    <label>Mot de passe actuel<input type="password" name="current" required autocomplete="current-password"></label>
    ${user.totp_enabled ? `<label>Code 2FA<input name="code" inputmode="numeric" maxlength="7" required autocomplete="one-time-code"></label>` : ""}
    <label><span>Nouveau mot de passe <small>(10 car. min.)</small></span><input type="password" name="password" required minlength="10" autocomplete="new-password"></label>
    <label>Confirmer<input type="password" name="confirm" required minlength="10" autocomplete="new-password"></label>
    <button type="submit">Changer le mot de passe</button>
  </form>`;
}
function bindPasswordForm(after) {
  app.querySelector("#pwf").onsubmit = async (e) => {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(e.target));
    if (b.password !== b.confirm) return toast("Les mots de passe ne correspondent pas", true);
    try { await api("/me/password", { method: "POST", body: b }); toast("Mot de passe changé ✓"); after(); }
    catch (err) { toast(err.message, true); }
  };
}

function showForcedPassword() {
  app.innerHTML = passwordForm("Choisissez votre mot de passe", `<p class="fine left">Votre compte utilise un mot de passe temporaire. Choisissez le vôtre pour continuer.</p>`);
  bindPasswordForm(() => location.reload());
}

async function showSecurity() {
  const sessions = await api("/me/sessions");
  app.innerHTML = `
  <div class="bar"><h2>Sécurité</h2></div>
  <div class="order">
    <h2>Validation en deux étapes (2FA) ${user.totp_enabled ? `<span class="tag ok">Activée</span>` : `<span class="tag off">Désactivée</span>`}</h2>
    <p class="fine left">${user.totp_enabled
      ? "Un code de votre application est demandé à chaque connexion."
      : "Recommandé : même si quelqu'un vole votre mot de passe, il ne pourra pas entrer sans votre téléphone."}</p>
    <div id="twofa">${user.totp_enabled
      ? `<button class="mini danger" id="tfoff">Désactiver la 2FA</button>`
      : `<button class="primary" id="tfstart">Activer la 2FA</button>`}</div>
  </div>
  ${passwordForm("Changer mon mot de passe", `<p class="fine left">Vos autres appareils seront déconnectés.</p>`)}
  <div class="bar"><h2>Appareils connectés</h2></div>
  <div class="list">${sessions
    .map(
      (s) => `<div class="item">
      <div class="item-head"><b>${esc(device(s.user_agent))}</b>${s.current ? `<span class="tag ok">Cet appareil</span>` : `<button class="mini danger" data-kill="${s.id}">Déconnecter</button>`}</div>
      <div class="muted">${esc(s.ip)} · depuis ${when(s.created_at)}</div>
    </div>`
    )
    .join("")}</div>`;
  bindPasswordForm(showSecurity);
  app.querySelectorAll("[data-kill]").forEach((b) => (b.onclick = async () => { await api(`/me/sessions/${b.dataset.kill}`, { method: "DELETE" }); toast("Appareil déconnecté"); showSecurity(); }));

  const start = app.querySelector("#tfstart");
  if (start) start.onclick = async () => {
    const { secret, uri } = await api("/me/2fa/start", { method: "POST" });
    app.querySelector("#twofa").innerHTML = `
      <ol class="steps">
        <li>Installez <b>Google Authenticator</b>, <b>Authy</b> ou <b>2FAS</b>.</li>
        <li><a class="mini" href="${esc(uri)}">Ouvrir dans l'application</a> ou entrez cette clé :<code class="secret">${esc(secret.match(/.{1,4}/g).join(" "))}</code></li>
        <li>Entrez le code à 6 chiffres affiché :</li>
      </ol>
      <div class="two"><input id="tfcode" inputmode="numeric" maxlength="7" placeholder="123456" autocomplete="one-time-code"><button class="primary" id="tfok">Valider</button></div>`;
    app.querySelector("#tfok").onclick = async () => {
      try {
        await api("/me/2fa/enable", { method: "POST", body: { code: app.querySelector("#tfcode").value } });
        user.totp_enabled = 1; toast("2FA activée ✓"); showSecurity();
      } catch (e) { toast(e.message, true); }
    };
  };
  const off = app.querySelector("#tfoff");
  if (off) off.onclick = async () => {
    const password = prompt("Votre mot de passe :"); if (!password) return;
    const code = prompt("Code 2FA actuel :"); if (!code) return;
    try { await api("/me/2fa/disable", { method: "POST", body: { password, code } }); user.totp_enabled = 0; toast("2FA désactivée"); showSecurity(); }
    catch (e) { toast(e.message, true); }
  };
}

function device(ua = "") {
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Mac OS/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Appareil";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return br ? `${br} · ${os}` : os;
}

// ---------- Audit log (owner) ----------
const ACTIONS = {
  "login.ok": "Connexion", "login.failed": "Échec de connexion", "login.locked": "Compte verrouillé", "login.bad2fa": "Mauvais code 2FA",
  "logout": "Déconnexion", "setup.owner_created": "Compte propriétaire créé", "password.changed": "Mot de passe changé",
  "2fa.enabled": "2FA activée", "2fa.disabled": "2FA désactivée", "session.revoked": "Appareil déconnecté",
  "product.created": "Produit ajouté", "product.updated": "Produit modifié", "product.deleted": "Produit supprimé",
  "order.status": "Statut de commande", "user.created": "Membre ajouté", "user.deleted": "Membre retiré", "user.reset": "Mot de passe réinitialisé",
};
async function showAudit() {
  const rows = await api("/audit");
  app.innerHTML = `
  <div class="bar"><h2>Journal d'activité</h2></div>
  <div class="list">${rows
    .map(
      (r) => `<div class="item log ${r.action.startsWith("login.") && r.action !== "login.ok" ? "warn" : ""}">
      <div class="item-head"><b>${esc(ACTIONS[r.action] || r.action)}</b><span class="muted">${when(r.created_at)}</span></div>
      <div class="muted">${esc(r.user_email)}${r.detail ? " · " + esc(r.detail) : ""}${r.ip ? " · " + esc(r.ip) : ""}</div>
    </div>`
    )
    .join("")}</div>`;
}
