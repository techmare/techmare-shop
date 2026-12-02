// Admin panel: orders + products. Plain JS, no build step.
const { categories, conditions } = window.TM;
const STATUSES = ["nouvelle", "confirmée", "expédiée", "livrée", "annulée"];
const app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (n) => (n == null ? "" : Number(n).toLocaleString("fr-FR"));
const intl = (p) => { const d = String(p).replace(/\D/g, ""); return d.startsWith("0") ? "212" + d.slice(1) : d; };

async function api(path, opts = {}) {
  const res = await fetch("/api/admin" + path, {
    ...opts,
    headers: { "content-type": "application/json" },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401) { location.reload(); throw new Error("Non connecté"); }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Erreur");
  return data;
}

function toast(msg, bad) {
  const t = document.createElement("div");
  t.className = "toast" + (bad ? " bad" : "");
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}

// ---------- Tabs ----------
document.querySelectorAll(".tabs button").forEach((b) =>
  b.addEventListener("click", () => {
    document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("on", x === b));
    b.dataset.tab === "orders" ? showOrders() : showProducts();
  })
);

// ---------- Orders ----------
async function showOrders() {
  app.innerHTML = `<p class="empty">Chargement…</p>`;
  const orders = await api("/orders");
  const open = orders.filter((o) => o.status === "nouvelle").length;
  app.innerHTML = `
    <div class="bar"><h2>Commandes</h2><span class="pill">${open} nouvelle${open > 1 ? "s" : ""}</span></div>
    ${orders.length ? "" : `<p class="empty">Pas encore de commande.</p>`}
    <div class="list">${orders.map(orderCard).join("")}</div>`;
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

function orderCard(o) {
  const date = new Date(o.created_at.replace(" ", "T") + "Z").toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
  return `<div class="item" data-status="${esc(o.status)}">
    <div class="item-head"><b>${esc(o.ref)}</b><span class="muted">${date}</span></div>
    <div class="item-title">${esc(o.product_name)} · <b>${fmt(o.price)} DH</b></div>
    <div>${esc(o.customer_name)} — ${esc(o.city)}${o.address ? ", " + esc(o.address) : ""}</div>
    ${o.note ? `<div class="muted">📝 ${esc(o.note)}</div>` : ""}
    <div class="item-actions">
      <a class="mini" href="tel:${esc(o.phone)}">📞 ${esc(o.phone)}</a>
      <a class="mini wa" href="https://wa.me/${intl(o.phone)}" target="_blank" rel="noopener">WhatsApp</a>
      <select data-order="${o.id}">${STATUSES.map((s) => `<option${s === o.status ? " selected" : ""}>${s}</option>`).join("")}</select>
    </div>
  </div>`;
}

// ---------- Products ----------
async function showProducts() {
  app.innerHTML = `<p class="empty">Chargement…</p>`;
  const products = await api("/products");
  app.innerHTML = `
    <div class="bar"><h2>Produits</h2><button class="primary" id="add">+ Ajouter</button></div>
    ${products.length ? "" : `<p class="empty">Aucun produit. Ajoutez le premier !</p>`}
    <div class="list">${products
      .map(
        (p) => `<button class="item prod" data-id="${p.id}">
        <div class="pthumb">${p.cover ? `<img src="/img/${p.cover}" alt="">` : ""}</div>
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
  // images: existing {id} or new {data, mime, preview}
  let images = (p.images || []).map((id) => ({ id }));
  const opt = (obj, val) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === val ? " selected" : ""}>${v}</option>`).join("");

  app.innerHTML = `
  <div class="bar"><button class="linkbtn" id="back">← Produits</button><h2>${isNew ? "Nouveau produit" : "Modifier"}</h2></div>
  <form class="order" id="pf">
    <div class="photos" id="photos"></div>
    <label class="addphoto">+ Ajouter des photos<input type="file" accept="image/*" multiple hidden id="files"></label>
    <label>Nom<input name="name" required value="${esc(p.name)}" placeholder="Sony A7 III + 28-70mm"></label>
    <div class="two">
      <label>Marque<input name="brand" value="${esc(p.brand)}" placeholder="Sony"></label>
      <label>Catégorie<select name="category">${opt(categories, p.category)}</select></label>
    </div>
    <div class="two">
      <label>État<select name="condition">${opt(conditions, p.condition)}</select></label>
      <label>Déclenchements<input name="shutter_count" type="number" inputmode="numeric" value="${p.shutter_count ?? ""}" placeholder="occasion seulement"></label>
    </div>
    <div class="two">
      <label>Prix (DH)<input name="price" type="number" inputmode="numeric" required value="${p.price ?? ""}"></label>
      <label><span>Ancien prix <small>(barré)</small></span><input name="old_price" type="number" inputmode="numeric" value="${p.old_price ?? ""}"></label>
    </div>
    <div class="two">
      <label>Stock<input name="stock" type="number" inputmode="numeric" value="${p.stock ?? 1}"></label>
      <label>Visible<select name="active"><option value="1"${p.active ? " selected" : ""}>En ligne</option><option value="0"${p.active ? "" : " selected"}>Masqué</option></select></label>
    </div>
    <label>Description<textarea name="description" rows="6" placeholder="État, ce qui est inclus, garantie…">${esc(p.description)}</textarea></label>
    <button type="submit" id="save">${isNew ? "Mettre en ligne" : "Enregistrer"}</button>
    ${isNew ? "" : `<div class="row-btns"><a class="mini" href="/p/${esc(p.slug)}" target="_blank">Voir la page</a><button type="button" class="mini danger" id="del">Supprimer</button></div>`}
  </form>`;

  const photos = app.querySelector("#photos");
  const drawPhotos = () => {
    photos.innerHTML = images
      .map(
        (img, i) => `<div class="ph-item">
        <img src="${img.id ? `/img/${img.id}` : img.preview}" alt="">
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

  app.querySelector("#back").onclick = showProducts;
  const del = app.querySelector("#del");
  if (del) del.onclick = async () => {
    if (!confirm("Supprimer ce produit ?")) return;
    await api(`/products/${p.id}`, { method: "DELETE" });
    toast("Supprimé");
    showProducts();
  };

  app.querySelector("#pf").onsubmit = async (e) => {
    e.preventDefault();
    const btn = app.querySelector("#save");
    btn.disabled = true; btn.textContent = "Envoi…";
    const body = Object.fromEntries(new FormData(e.target));
    body.active = body.active === "1";
    body.images = images.map((i) => (i.id ? { id: i.id } : { data: i.data, mime: i.mime }));
    try {
      await api(isNew ? "/products" : `/products/${p.id}`, { method: isNew ? "POST" : "PUT", body });
      toast(isNew ? "Produit en ligne ✓" : "Enregistré ✓");
      showProducts();
    } catch (err) {
      toast(err.message, true);
      btn.disabled = false; btn.textContent = isNew ? "Mettre en ligne" : "Enregistrer";
    }
  };
}

// Shrink photos on the phone before upload: max 1400px, WebP. Keeps the free database small.
async function compress(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  let mime = "image/webp";
  let url = c.toDataURL(mime, 0.8);
  if (!url.startsWith("data:image/webp")) { mime = "image/jpeg"; url = c.toDataURL(mime, 0.82); }
  return { data: url.split(",")[1], mime, preview: url };
}

showOrders().catch((e) => (app.innerHTML = `<p class="error">${esc(e.message)}</p>`));
