// Alerts to your Telegram. Silently skipped if the bot isn't set up yet.

export async function sendTelegram(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
    });
  } catch (e) {
    console.error("telegram failed", e);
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
