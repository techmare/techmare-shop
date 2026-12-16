# Architecture

Techmare Camera is a single Cloudflare Worker with a D1 database. The same Worker serves:
- the store: server-rendered HTML, with a cart that works without JavaScript
- the backoffice at `/admin`
- the Claude connector (MCP) at `/mcp`

It has no runtime dependencies. Playwright is a dev dependency, used for tests only.

## A request, in order (`src/index.js`, `fetch`)

1. **`syncCaches`** reads the whole `settings` table in one query, at most every 3 s per instance. That one read gives the shared stamp `cache_v` (if it changed, the menu snapshot is dropped), the storefront settings, the Google switch and the schema version, so a fresh instance makes one database trip before the page instead of four.
2. **`withSite`** puts the storefront settings into `env.SITE`, and the published settings into `env.SETTINGS` for pages that only show delivery rules (checkout reads the database).
3. **`route`** matches the path and renders a page (`views.js`, `pages.js`, `pages2.js`, `guides.js`) or answers the backoffice API (`/api/admin/…`) or MCP (`mcp.js`).
4. **HTML post-processing** fills in the menu (`<!--NAV-->`, built from the in-memory snapshot) and the cart count from the `tm_cart` cookie.
5. **Headers:** CSP, HSTS and the other security headers. Then the caching rule: only photos (`/img/<id>`, `/rimg/<id>`) and the two current stylesheets (`/s/<fingerprint>.css`) are public and cached for a year. Every other response is `private, no-cache`.

## Files

| File | What it holds |
|---|---|
| `src/index.js` | Entry point, router, checkout (`placeOrder`), backoffice API, caching and security headers |
| `src/db.js` | Schema (`ensureSchema`, `SCHEMA_VERSION`), every read and write, stock reservation, the cache stamp (`bump`) |
| `src/views.js` | Layout, menu, product cards and pages, cart, homepage blocks, condition report |
| `src/pages.js` | Info pages: about, delivery and returns, warranty |
| `src/pages2.js` | FAQ, order tracking, sell your gear, search page |
| `src/guides.js` | Buying guides |
| `src/inspection.js` | Checklists per category, validation, `invRef` (TM-U0003) |
| `src/cart.js` | Cookie cart, `cartSignature` (detects a price change) |
| `src/catalog.js` | Families, types, mounts, sensors (menu and URLs) |
| `src/site.js` | Storefront settings: homepage sections, hero, promo, brands |
| `src/policy.js` | Delivery, warranty and FAQ texts built from settings |
| `src/mcp.js` | Claude connector: OAuth and tools, which use the same `db.js` functions |
| `src/auth.js`, `src/notify.js`, `src/search.js`, `src/demo.js`, `src/commons.js` | Login and 2FA; Telegram alerts and number formatting; search ranking; demo catalogue; Wikimedia photo import |
| `public/store.css` | The storefront stylesheet: TECHMARE design system "La planche contact" (Dec 2026). §1 tokens are the only place colours, type, space and motion are set. Imported as text, served at `/s/<FNV hash>.css` |
| `src/showcase.js` | Internal design-system showcase at `/admin/design` (staff only, noindex), built from the live catalogue and settings |
| `public/style.css` | The backoffice stylesheet (admin and login pages only), served the same way under its own fingerprint |
| `public/*.js` | Small progressive enhancements (`ui.js`, `search.js`, `product.js`, `shop.js`, `review.js`) and the backoffice app (`admin.js`) |

## Data (D1)

Tables:
- **Store:** `products`, `images`, `orders` and `order_items`, `reviews`, `stock_alerts`, `sell_requests`
- **Settings:** `settings` (key/value)
- **Login:** `users`, `sessions`, `login_challenges`
- **Claude connector:** `oauth_clients`, `oauth_codes`, `oauth_tokens`
- **Housekeeping:** `rate_limits`, `audit_log`, and `guard`, a helper table for the atomic stock check

Some values to know:
- **`settings.schema_v`** is the schema version the database is at. On a fresh instance, `ensureSchema` skips the setup when it equals `SCHEMA_VERSION`, so the check costs one query.
- **`settings.cache_v`** changes on every write that shoppers can see. See Caching.
- **`products.inspection`** holds JSON (`{date, checks: {key: [ok|defect|na, note]}}`), for used items only. A defect needs a note.
- **`orders.submit_token`** is unique. It makes a checkout form create one order, however many times it is sent.
- **Photos** are stored as text (base64) in `images`, with phone (`mid`) and thumbnail sizes. Moving them to R2 is postponed.

**Changing the schema:** add the table or column in `ensureSchema` (with `addColumn` for a new column), then raise `SCHEMA_VERSION` by one. If you skip the version bump, databases already at the current version never get the new column.

## Checkout (`placeOrder`)

- The cart is a cookie: product ids and quantities. Prices always come from the database.
- The form carries a one-time token (`ot`) and the cart as the customer saw it (`seen`: id, price and quantity for each item).
  - A second post with the same token shows the first order.
  - If `seen` no longer matches, the cart page comes back with the old and new prices and HTTP 409. Nothing is charged.
- Stock is reserved in one batch: `UPDATE … WHERE stock >= ?`, followed by an insert into `guard` that fails when no row changed. That aborts the whole batch, so a unique used item can't be sold twice.
- Reopening a cancelled order checks the stock first, and refuses if the unit has been sold again.

## Caching

| Layer | What | How it stays correct |
|---|---|---|
| Browser and Cloudflare edge | Photos and the stylesheet, for a year | Photo ids never change. The stylesheet's name carries a fingerprint of its content |
| Memory of each instance | Menu snapshot, storefront settings, Google switch | `db.bump()` after each write; every instance checks `cache_v` at most every 3 s. 10-minute safety expiry |
| Nothing else | Pages, cart, search, admin, MCP | Sent `private, no-cache` |

## Tests

- **`npm test`** runs two suites:
  - `tests/unit`: the database setup on a real in-memory SQLite (`node:sqlite`)
  - `tests/e2e`: Playwright against `wrangler dev --local`, on a fresh database loaded with the demo catalogue. It covers browsing, product pages, cart and checkout, checkout guards, the backoffice, caching rules, the used-item record, the cache stamp, prices and contrast.
- **GitHub Actions** (`.github/workflows/e2e.yml`) runs `npm test` on every pull request and every push to `main`.
- **Run by hand around CSS changes** (not in CI, because pixels differ between machines):
  - `npm run test:visual` takes 271 screenshots, and `tests/visual/compare.py` compares two runs.
  - `tests/visual/css-overrides.mjs` finds declarations that are always overridden.

## Deploy

Cloudflare Workers Builds deploys `main` a minute or two after a merge. Its builds for pull-request branches fail, which is known and harmless; GitHub Actions is the check that matters for a pull request.

## Storefront structure ("Le Comptoir", Dec 2026)

- **Homepage ("Test it. Then pay.", Dec 2026, `views.js planHome`, `store.css` §22):** one page for every screen. 01 hero with a real item (its price circled) and four facts (a real shutter count, warranty, delay, payment); a departures-board band with the live stock count; 02 recent arrivals with a budget slider (`public/ui.js`), which on phones become a stack of cards you step through; 03 how it works in three steps, with the Commerce returns text; 04 the condition report of one used unit in stock; 05 the founder's quote (Backoffice → Storefront). The delivery fee is never named on the homepage: the basket shows it. A used unit still waiting for its own photos is never featured. The footer ends with the wordmark at full width on every page.
- **Intent pages:** `/pour/premier-appareil` (cameras, cheapest first, budget chips, a 3-question guide) and `/pour/video` (stock grouped by step, with one-tap "+ Ajouter" that returns to the same item through the cart's `ret` field, limited to `/pour/...`). "A lens for my camera" is `/systeme`.
- **Compare:** cameras and lenses get a ▯▯ button (cookie `tm_cmp`, 3 max, `public/ui.js`); `/comparer?ids=1,2,3` shows price, condition, stock, mount, sensor, shutter count, warranty and every spec-sheet line, differences marked. Only data entered in the backoffice.
- **Product page:** answers in order: what it is, price and stock, buy, the essentials, condition report (used), compatibility and kit, guarantees, details (spec sheet folded). The sticky phone buy bar shows whenever the main buttons are off screen.
