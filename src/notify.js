// Alerts to your Telegram. Silently skipped if the bot isn't set up yet.

// Returns { ok, error } so the backoffice test button can say what went wrong.
export async function sendTelegram(env, text) {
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
  await sendTelegram(env, text);
}

export const fmt = (n) => (n == null ? "" : Number(n).toLocaleString("fr-FR").replace(/ | /g, " "));

export function toIntl(phone) {
  const d = String(phone).replace(/\D/g, "");
  if (d.startsWith("212")) return d;
  if (d.startsWith("0")) return "212" + d.slice(1);
  return d;
}
