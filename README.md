# Techmare Camera shop

An online store for camera gear. It runs for free on Cloudflare Workers, with a D1 database.

- **Storefront** (French): product grid, filters, search, product pages with photo gallery and shutter count
- **Cash-on-delivery orders**: order form, Moroccan phone check, spam trap, stock reserved automatically
- **Alerts**: each new order is sent to your Telegram, and the customer gets a WhatsApp confirm button
- **Admin** at `/admin`: add products from your phone (photos are shrunk before upload) and manage order status. Cancelling an order puts the item back in stock.

## Deploy (from your phone or computer)

1. Make a free account at **dash.cloudflare.com**.
2. Go to **Workers & Pages → Create → Import a repository** and pick this GitHub repo. Keep the default settings and press **Deploy**.
   The database is created automatically on the first deploy.
3. Open the Worker, go to **Settings → Variables and Secrets**, and add:
   - `ADMIN_PASSWORD` (Secret): your admin password
   - `TELEGRAM_BOT_TOKEN` (Secret): optional, see below
   - `TELEGRAM_CHAT_ID` (Secret): optional
4. Your shop is live at `https://techmare-shop.<your-subdomain>.workers.dev`. Go to `/admin` to add your first product.

### Telegram order alerts (optional, free)

1. In Telegram, message **@BotFather**, send `/newbot`, and copy the token it gives you into `TELEGRAM_BOT_TOKEN`.
2. Send any message to your new bot, then open
   `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser. Copy the number after `"chat":{"id":` into `TELEGRAM_CHAT_ID`.

## Change settings

In `wrangler.jsonc`:
- `WHATSAPP`: the shop's WhatsApp number in international format (212…)
- `SHOP_NAME`: the shop name shown in titles

## Run locally

```
npm install
echo "ADMIN_PASSWORD=test123" > .dev.vars
npx wrangler dev
```
