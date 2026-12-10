// Alerts to your Telegram. Silently skipped if the bot isn't set up yet.

// Kinds of alert the owner can turn off (Settings → Commerce → Telegram alerts). Saved as alerts_off.
export const ALERT_KINDS = {
  order: "New order",
  failed: "Delivery failed",
  soldout: "A new product sells out",
  buyin: "Buy-in request",
  review: "New review",
  restock: "Customer asks for a restock",
  backinstock: "Back in stock with customers waiting",
};
export const alertOff = (env, kind) => !!kind && (env.SITE?.alertsOff || []).includes(kind);

// Returns { ok, error } so the backoffice test button can say what went wrong.
// kind: one of ALERT_KINDS (skipped when turned off); none = always sent (the test button).
export async function sendTelegram(env, text, kind) {
  if (alertOff(env, kind)) return { ok: false, error: "turned_off" };
  // Forgiving about how the token was pasted: a full link, "bot" in front, quotes or spaces.
  const raw = String(env.TELEGRAM_BOT_TOKEN || "");
  const token = (raw.match(/\d{6,}:[\w-]{30,}/) || [raw.trim()])[0];
  const chat = String(env.TELEGRAM_CHAT_ID || "").replace(/[^\d-]/g, "");
  if (!token || !chat) return { ok: false, error: "not_configured" };
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
    });
    const d = await r.json().catch(() => ({}));
    if (!d.ok) console.error("telegram refused", r.status, d.description);
    return { ok: !!d.ok, status: r.status, error: d.ok ? "" : d.description || `HTTP ${r.status}` };
  } catch (e) {
    console.error("telegram failed", e);
    return { ok: false, error: String(e.message || e) };
  }
}

export async function notifyNewOrder(env, order, items, siteUrl) {
  const text = [
    `🛒 New order ${order.ref}`,
    ``,
    ...items.map((i) => `📦 ${i.name}${i.qty > 1 ? ` ×${i.qty}` : ""} — ${fmt(i.price * i.qty)} DH`),
    `💰 Total ${fmt(order.total ?? order.price)} DH (cash on delivery)`,
    ``,
    `👤 ${order.customer_name}`,
    `📞 ${order.phone}`,
    `📍 ${order.city}${order.address ? " — " + order.address : ""}`,
    order.note ? `📝 ${order.note}` : null,
    ``,
    `WhatsApp: https://wa.me/${toIntl(order.phone)}`,
    `Backoffice: ${siteUrl}/admin`,
  ]
    .filter((l) => l !== null)
    .join("\n");
  await sendTelegram(env, text, "order");
}

// After an order: new products that just reached 0 (used units always sell out, so they are left out).
export async function notifySoldOut(env, db, order, siteUrl) {
  const { results } = await db.prepare(
    `SELECT DISTINCT p.brand, p.name FROM order_items i JOIN products p ON p.id = i.product_id WHERE i.order_id = ? AND p.stock <= 0 AND p.condition = 'neuf'`
  ).bind(order.id).all();
  for (const p of results) await sendTelegram(env, `📦 Sold out: ${p.brand} ${p.name} (order ${order.ref}).
Restock it in Inventory: ${siteUrl}/admin#inventory`, "soldout");
}

export async function notifyFailed(env, order, reason, siteUrl) {
  await sendTelegram(env, `⚠️ Delivery failed: ${order.ref} · ${order.customer_name} · ${order.city}${reason ? `\n${reason}` : ""}\nRetry or mark it returned: ${siteUrl}/admin#order/${order.id}`, "failed");
}

export const fmt = (n) => (n == null ? "" : Number(n).toLocaleString("fr-FR").replace(/ | /g, " "));

export function toIntl(phone) {
  const d = String(phone).replace(/\D/g, "").replace(/^00(?=212)/, "");
  if (d.startsWith("212")) return d;
  if (d.startsWith("0")) return "212" + d.slice(1);
  return d;
}
