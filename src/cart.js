// Shopping cart kept in a cookie ("12:1,5:2" = product 12 ×1, product 5 ×2).
// No JavaScript needed: every button is a small form, so it works on any phone.
import { getProduct } from "./db.js";
import { needsPhotos } from "./catalog.js";

const COOKIE = "tm_cart";
const MAX_LINES = 20;
const MAX_QTY = 10;

export function readCart(request) {
  const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)tm_cart=([0-9:,]*)/);
  const lines = new Map();
  if (!m) return lines;
  for (const part of m[1].split(",").slice(0, MAX_LINES)) {
    const [id, qty] = part.split(":").map((n) => parseInt(n, 10));
    if (id > 0 && qty > 0) lines.set(id, Math.min(qty, MAX_QTY));
  }
  return lines;
}

export function cartCookie(lines) {
  const value = [...lines].slice(0, MAX_LINES).map(([id, q]) => `${id}:${q}`).join(",");
  return value
    ? `${COOKIE}=${value}; Path=/; Secure; SameSite=Lax; Max-Age=${30 * 86400}`
    : `${COOKIE}=; Path=/; Secure; SameSite=Lax; Max-Age=0`;
}

export const cartCount = (lines) => [...lines.values()].reduce((a, b) => a + b, 0);

// Loads the products in the cart, drops anything no longer for sale, caps quantities at stock.
export async function loadCart(db, lines) {
  const items = [];
  const notes = [];
  for (const [id, qty] of lines) {
    const p = await getProduct(db, { id });
    if (!p || !p.active) { notes.push("Un article n'est plus disponible et a été retiré du panier."); continue; }
    if (p.stock <= 0) { notes.push(`« ${p.name} » vient d'être vendu et a été retiré du panier.`); continue; }
    if (needsPhotos(p)) { notes.push(`« ${p.name} » attend ses photos réelles : il se commande dès qu'elles sont en ligne. On peut vous les envoyer avant, sur WhatsApp.`); continue; }
    const q = Math.min(qty, p.stock);
    if (q < qty) notes.push(`Il ne reste que ${p.stock} « ${p.name} » : quantité ajustée.`);
    items.push({ product: p, qty: q });
  }
  const total = items.reduce((s, i) => s + i.product.price * i.qty, 0);
  return { items, total, notes };
}

export function applyAction(lines, action, id, qty) {
  id = parseInt(id, 10);
  if (!(id > 0)) return lines;
  const cur = lines.get(id) || 0;
  if (action === "add") lines.set(id, Math.min(cur + Math.max(1, parseInt(qty, 10) || 1), MAX_QTY));
  if (action === "inc") lines.set(id, Math.min(cur + 1, MAX_QTY));
  if (action === "dec") cur > 1 ? lines.set(id, cur - 1) : lines.delete(id);
  if (action === "remove") lines.delete(id);
  if (lines.size > MAX_LINES) lines.delete(lines.keys().next().value);
  return lines;
}

// What the customer saw when the checkout form was drawn: "id:price:qty" per line.
// Checkout compares it with the cart as it is now, so a price change is never charged silently.
export const cartSignature = (items) => items.map((i) => `${i.product.id}:${i.product.price}:${i.qty}`).join(",");
