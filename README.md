# Techmare Camera shop

An online store for camera gear. It runs for free on Cloudflare Workers, with a D1 database.

- **Storefront** (French): product grid, filters, search, product pages with photo gallery and shutter count
- **Shopping cart**: works without JavaScript, so it runs on any phone. Each item's stock is reserved in a single transaction, so an item can never be sold twice.
- **Cash-on-delivery checkout**: checks Moroccan phone numbers, has a spam trap, and limits orders per connection.
- **Search engine**: works without accents, matches every word, understands synonyms ("appareil photo occasion"), handles model codes ("a7iv") and tolerates typos ("canonn"). Live suggestions with photos appear while you type, with full keyboard support, and there's a search button in the header on every page. When nothing matches, the closest products are shown along with a "ask us on WhatsApp" link.
- **Filters**: by category, new/used, brand and price, plus sorting. Product pages show "Vous aimerez aussi" suggestions.
- **Verified reviews**: after delivery, the backoffice gives you a private review link to send to the customer on WhatsApp. Only those customers can leave a review. You moderate reviews before they go live, and the star ratings appear in Google results through structured data.
- **Info pages**: À propos, Livraison & retours, Garantie, Avis clients, and a FAQ with FAQPage structured data.
- **Order tracking** (`/suivi`): customers enter their order number + phone and see a status timeline. Guesses are rate-limited.
- **"Vendez votre matériel"** (`/vendre`): people describe gear they want to sell you. Each request lands in Backoffice → Buy-ins and sends a Telegram alert.
- **Delivery fees** (Backoffice → Settings): a default fee, a price per city and an optional free-delivery threshold. The cart shows the fee as soon as the customer types their city, and it's added to the order total.
- **MCP server** at `/mcp`: manage the store from Claude (see below).
- **Alerts**: each new order is sent to your Telegram, and the customer gets a WhatsApp confirm button
- **Backoffice** at `/admin` (in English; the store itself is in French):
  - Dashboard: orders to confirm or ship, revenue this month, stock value
  - Orders: search, status filter, one-tap call or WhatsApp
  - Products: photos are shrunk before upload
  - Team accounts: owner and staff roles
  - Security settings and an activity log
- **TECHMARE Ops (Android app)**: the backoffice on the phone (repo techmare/techmare-ops). It signs in on `/api/app/login` with the same accounts, rate limits, 2FA and roles, gets a 30-day token (listed in My security › devices, revocable there) and then uses the same `/api/admin` routes with `Authorization: Bearer`. Those routes need the `X-Techmare-App: 1` header to sign in, so other websites can't drive them.


How the pieces fit together (request flow, data, checkout, caching, tests): see [ARCHITECTURE.md](ARCHITECTURE.md).

## Selling features

- **One-tap WhatsApp messages:** each order in the backoffice has a pre-written French message for its status (confirm, confirmed, shipped with tracking link, cancelled).
- **Complétez votre kit:** product pages suggest matching items (same lens mount, the right battery, universal accessories) with a "+ Ajouter" button.
- **Prévenez-moi:** sold items let customers leave their number. The backoffice shows "🔔 n waiting" and you get a Telegram ping when you put the item back in stock. One tap sends "it's back" on WhatsApp.
- **Photo zoom:** tap a product photo for a full-screen viewer (tap to zoom, drag, swipe).
- **Dark mode:** follows the phone's setting automatically.

## Used gear, tags and trust (what customers see)

- **Condition grades** for used items: Comme neuf, Excellent état, Bon état, Traces d'usure. Pick one in the product editor; it shows on cards, product pages and the "Usure" filter, and is explained on /garantie#etats.
- **Notes on this unit** ("À savoir sur cet exemplaire") for honest details like a small scratch.
- **New price**: enter what the item costs new and the page shows "Vous économisez X DH".
- **Spec sheet**: one "Label : valeur" per line, shown as a "Caractéristiques" table.
- **Photo labels**: photos you upload yourself show "📷 Photos réelles de l'article". Free Wikimedia photos and demo pictures say "Photo d'illustration" with a link to ask for real photos on WhatsApp.
- **Automatic tags**, nothing to set: Retour en stock (back in stock in the last 14 days), Bonne affaire (used, 20%+ below the new price), Meilleure vente (3+ sold in 90 days), Nouveau (added in the last 14 days).
- **Categories**: Boîtiers, Objectifs, Vidéo, Audio, Éclairage, Accessoires.
- **Homepage**: a "buy here vs from a private seller" comparison, and a "Clients satisfaits" photo wall that appears once 3 approved reviews include a customer photo (customers can add one on the review page; you approve it in Reviews).

## Used items: inspection record
- Every used unit has an inventory reference built from its id (`TM-U0003`). It shows on the product page as "Exemplaire", so a customer can name the exact unit on WhatsApp. There is nothing to type and no new column.
- The product editor has an **Inspection** checklist inside the used-item box. The checks depend on the category (body, lens, audio, lighting, support, accessory) and live in `src/inspection.js`. Each check is OK, Defect or N/A, with a short note in French. A defect needs a note: the form and the server both refuse it without one.
- The product page lists only what was recorded: ✓ for OK, ! plus the note for a defect, and N/A is hidden. It shows a count such as "5 · 1 défaut signalé" and "Contrôlé le …" when a date was given. Items with no record look exactly as before.
- Used items whose photos are all imported illustrations get a yellow warning in the editor and a "No own photos" tag in the list. Saving still works (owner's choice, Dec 2026). Items with no record get a "Not inspected" tag.
- The MCP tools read and write the same record (`inspection`, `inventory_ref`, `own_photos`).

## Tests
- `npm test` runs the customer journeys in Chromium (Playwright) against a **local** copy of the store: `wrangler dev` with a fresh database in `.wrangler/e2e`, an owner account, a 40 DH delivery fee and the demo catalogue. The live site is never touched.
- First time on a computer: `npx playwright install chromium`.
- Covered (27 tests): home page, rayon counts against every category page and the database, phone menu, search (typos, empty result, suggestions), used-only listing and brand filter, breadcrumbs, old URL redirects, 404s, product price and structured data, condition report, gallery, sticky buy bar, checkout validation, a full order (fee, total, stock, empty cart, tracking), a unique used item that cannot be sold twice, refusing to reopen a cancelled order whose unit was resold, one order per checkout form (double tap and resend), the price-change notice, older checkout forms, backoffice price / hide / stock changes showing on the store at once, and the caching rules.
- GitHub Actions runs them on every pull request and every push to `main` (`.github/workflows/e2e.yml`).

- `npm run test:unit` runs fast checks of the database setup on a real in-memory SQLite (Node's built-in `node:sqlite`, no extra package). `npm test` runs these first, then the browser tests.

## Changing the CSS safely
- `node tests/visual/css-overrides.mjs public/style.css` lists declarations that can never apply, because a later rule with the same selector always overrides them. `--write` removes them.
- `VISUAL_OUT=before npm run test:visual` takes 271 full-page screenshots: 64 pages, phone and desktop, light and dark, the menus, a full cart and the backoffice. Change the CSS, run it again with `VISUAL_OUT=after`, then `python3 tests/visual/compare.py before after` lists every changed screenshot. Two runs of unchanged code differ on at most 3 known spots (two photos in dark mode, the backoffice tab bar).

## Database setup and schema version
- On a fresh server instance, `ensureSchema` reads one value, `schema_v` in `settings`. If it matches `SCHEMA_VERSION` in `src/db.js`, the setup is skipped: one query instead of about 25.
- Otherwise it creates the missing tables, columns and indexes, runs the one-time migrations, and then writes the version. Two instances upgrading at once are safe.
- **When you change the schema** (new table, column, index or migration), add it to the setup and raise `SCHEMA_VERSION` by one. The unit tests check both paths.

## Caching
- Workers Caching is on (`"cache"` in `wrangler.jsonc`). Only product and review photos are cacheable (one year; a photo never changes, a new upload gets a new id). Every other response is sent `private`, so pages, the cart and the backoffice are never stored at the edge.
- On the live site, a photo's second request answers `cf-cache-status: HIT`. Each deploy starts a fresh cache.
- In memory, each server instance keeps the header menu (counts per category, brand and system), the storefront settings and the Google switch. Every write that changes them bumps one shared stamp (`cache_v` in `settings`): product save or delete, sale, order status change, settings, demo data. The writes can come from the backoffice, checkout or Claude (MCP). The instance that wrote rebuilds at once; every other instance checks the stamp at most every 3 s. A 10-minute expiry remains only as a safety net.

## Checkout guards
- **One order per form.** Each drawing of the checkout form carries a random one-time token (`ot`), saved on the order (`orders.submit_token`, unique). Sending the same form again (double tap, slow network, back and resend) shows the order it already made instead of creating a second one, even when both copies arrive at the same moment.
- **No silent price change.** The form also carries the prices and quantities the customer saw (`seen`). If one changed before "Confirmer", the cart comes back with the new total and a message naming the product, old and new price; confirming again orders at the new price.
- A form opened before this update (no `ot` or `seen`) still orders as before.

## Orders: reopening a cancelled order
- Cancelling gives the items back to stock. Reopening takes them again, and is refused (HTTP 409, shown as a red message in the backoffice) if an item was sold since: a unique used unit can never sit in two live orders.

## Storefront today (Dec 2026)
- **Header and footer** follow the approved concept: wordmark, Matériel · Occasion · Notes · Aide, an underlined search field and "Panier (n)"; on phones the search opens from the magnifier icon (no JavaScript needed, `#recherche`), with "(n)" and "Menu" (the numbered drawer). No announcement bar, no bottom tab bar, light theme only.
- **Homepage** (`editorialHome` in `src/views.js`) is the concept's seven frames, desktop and phone artboards, fed by live data. The selection uses the first product ticked in Backoffice → Storefront → featured, otherwise a used item in stock.
- **Shopping pages** (Phase 5): listing pages open on a "Rayon —" plate; product pages frame the photo with crop marks and a frame id (TM-U… for used units), show a one-line serif lead, key facts as spec rows and numbered sections (01 — L'essentiel, 02 — Rapport d'état…); basket and checkout use numbered steps and a white order sheet; guides use serif titles.
- **Policy** (owner, 9 Dec 2026): delivery everywhere in Morocco in 24 to 48 h, cash on delivery, test before paying; no returns once a parcel is accepted and paid; warranty after that. See `docs/commercial-claims.md`.

## Look: TECHMARE, "La planche contact" (Dec 2026, branch feature/techmare-design-system)
- **Idea**: an editorial equipment house built on the photographer's contact sheet: numbered sections (`01 — Sélection`), frame ids (`01A`, or a used unit's real reference `TM-U0003`), fine crop marks around photos, and one orange grease-pencil circle for a real editorial pick. Square corners, no shadows.
- **Colours**: Warm Paper `#F2F0E9`, Carbon `#202326`, White, Mist, Technical Grey (rules only), Annotation Grey (secondary text), Signal Orange (the circle and the logo dot only), Orange Ink `#A84B29` (purchase buttons), Orange Light (accent on dark). All defined once in `public/store.css` §1; components use semantic names (`--bg`, `--fg`, `--action`, `--ok`…).
- **Type** (self-hosted): Archivo variable (weight and width) for everything readable, IBM Plex Mono for labels, references and specs, Instrument Serif for guide titles and one-line accents, IBM Plex Sans Arabic loaded only when a page contains Arabic. Metric-matched fallback to avoid layout shift.
- **Components** (`src/views.js`): `secLabel`, `pickMark`, `frameRef`, `availLine`, `keyFacts`/`specRows`, `featuredProduct` (editorial block with the real add-to-basket form), `serviceSheet` (only facts backed by settings, see `docs/commercial-claims.md`).
- **Showcase**: `/admin/design` (log in first). Every component, fed by the live catalogue.
- **Search**: suggestions show brand, reference or category, price, availability and condition, with loading and no-result states; a used unit's reference (`TM-U0003`) finds it directly.

## Look: Hybride (Dec 2026, replaced)
- **Design**: a Swiss poster crossed with a spec sheet. Off-white ground (`#f4f4f1`), black 2px rules, square corners, red (`#e3141b`) for the hero block, deal badges and the order button. The backoffice keeps its own look.
- **Type**: Inter Tight for big titles and prices, IBM Plex Mono for labels, data, menus and the footer. Both self-hosted in `public/fonts/` (SIL Open Font License, see the `*-OFL.txt` files).
- **Homepage**: the hero is a red block. The backoffice hero title is split at its last comma: the end becomes the giant line ("… , testé avant de payer."). Under it: [✓] checks built from the warranty and delivery settings, and the hero product as "Occasion de la semaine" with shutter count, grade and saving. Rayons show as a numbered index, brands as one line, and a black 1-2-3 band follows the comparison table.
- **Deal tag**: used items 20%+ below the new price show "−X % vs neuf" instead of "Bonne affaire".
- **Product page**: giant title and price, key facts as a 2×2 (phone) or 4-column (desktop) grid of big numbers, condition report under a black label bar.
- **Dark mode** follows the phone: near-black ground, light rules, same red.
- The Hybride styles are the last block of `public/style.css` (search "HYBRIDE"). The earlier blocks still hold what the current look builds on. Everything they set that a later rule always overrode, and every rule for markup that no longer exists, was removed in Dec 2026 with no visible change.

## Look: viewfinder (before Dec 2026)
- **Design**: a camera's viewfinder. Cool grey background, products on white plates, one font (Archivo, self-hosted in `public/fonts/`, wide for titles and narrow for the camera-screen strip). Red is only for the order button and the logo dot; green means "checked".
- **Phones**: a bottom bar (Accueil, Rayons, Panier, WhatsApp). The homepage opens on "Que cherchez-vous ?" with a search box, three big buttons and the "commandez, testez, payez" steps.
- **Product page**: the key facts of the unit (shutter count, condition, mount, warranty) in a dark strip like a camera screen; "Ajouter au panier" and "Commander" side by side.
- **Checkout**: the address (quartier, rue or a landmark) is required, so the courier can find the customer.
- **Dark mode** follows the phone setting.

## Menu, categories and compatibility
- **Menu**: 6 families (Appareils photo, Objectifs, Audio, Éclairage, Supports & stabilisation, Accessoires), then Occasions (used gear, Nouveautés, Bonnes affaires), Marques (systems + brands) and Aide (tracking, delivery & returns, warranty, FAQ, sell your gear, WhatsApp). Desktop: dropdowns with counts. Phones: a "Menu" drawer grouped Boutique / Collections / Aide. Empty subcategories hide themselves.
- **Real category pages**: `/appareils-photo`, `/appareils-photo/hybrides`, `/objectifs/sony-e`, `/occasion`, `/occasion/objectifs`, `/bonnes-affaires`, `/nouveautes`, `/marque/sony`, `/systeme/canon-rf`, each with breadcrumbs (also for Google) and in the sitemap. Old `/?cat=` links redirect.
- **Subcategory, mount, sensor, "fits these cameras"** fields in the backoffice. Leave them on "Auto" and they're worked out from the name and specs.
- **Filters** (condition, grade, type, mount, sensor, brand, price) only offer values that exist, with counts; on phones they open as a bottom sheet whose button shows the live result count. Extra sorts: best deals, used first.
- **Search** understands types ("reflex", "micro"), systems ("objectif sony"), camera models ("objectif pour a7 iv", "batterie a7 iv"), whole focal lengths ("50mm") and a few English words. Every search ends with a WhatsApp request.
- **Product page**: breadcrumb, mount in the title, delivery price for the customer's city, 4 key facts, "Compatible avec" line, sticky buy bar on phones, linked brand/category, "Souvent achetés avec" for items in small categories, photo counter.
- **Cart**: city chosen from a list ("Autre ville…" for the rest), remembered for next time, progress bar to free delivery. **Thank-you page**: WhatsApp confirmation first, copy order number.
- **Homepage**: category shortcuts, "Par système" links, the 8 latest arrivals, Occasions vérifiées and Bonnes affaires rows, "Vus récemment", and 4 FAQ answers.
- **Used product pages**: a "Rapport d'état" (grade, shutter count, notes on the unit, what's included, real vs illustration photos). Lens pages show focal length and aperture read from the name or spec sheet.
- **Delivery fees** are explained by one shared text (`src/policy.js`) built from Backoffice → Settings, so the FAQ, the delivery page and the cart always agree.
- **Order tracking**: accepts `TM-AB12C`, `ab12c` or `TM AB12C`, checks fields before sending, shows a progress bar.

## Homepage and Storefront tab (Dec 2026)

- **Homepage**: announcement bar, hero (message, "Voir le catalogue" + "Occasions vérifiées", search, one real product photo), Rayons grid, featured rail, used-gear rail (dark band), new arrivals rail, optional promo banner, brands, benefits + comparison, buying guides, reviews (once there are enough), FAQ. Rails swipe on phones and have arrows on desktop.
- **Backoffice → Storefront** (owner): announcement text, hero title/text/photo, show/hide/reorder homepage sections, featured products, promo banner (heading, text, button, link, photo, dates), brand order, Instagram/TikTok links (icons hide when empty), WhatsApp hours, and an optional "new gear" line for product pages. Stored in the existing `settings` table: no migration.
- **Best sellers** are only called "Meilleures ventes" when 3+ products have real orders in the last 90 days; otherwise the section shows your ticked products as "Notre sélection", or hides.
- **Menu**: Boutique (mega menu of every family), Neuf, Occasions, Marques, Bonnes affaires, Guides, Aide. New pages `/boutique` (everything), `/neuf`, `/guides` and three buying guides.
- **Warranty** is set in one place (Storefront tab: months for new and for used). Every page, the FAQ, product pages and the homepage read it; don't write warranty text in product descriptions.
- **Search** understands Arabic and Darija words (كاميرا مستعملة, عدسة سوني, camira mosta3mal…).
- Guides and FAQ show as one short block of links, "Avant d'acheter". It sits where the first of the two sections is in the Storefront order, and each column shows only when its section is on. A question link opens its answer on `/faq` (`#q-…` anchors, opened by `ui.js`).
- On phones the footer shows the Boutique and Aide lists side by side.
- "Why buy here" (the `trust` section) is one compact block, "Acheter chez nous, sans risque": the 3 steps on one line and 6 guarantees in a grid. It replaced the benefits list, the comparison table and the steps band, which repeated the same promises.
- Homepage on a 390 px phone: 5,550 px → 4,329 px (Dec 2026).

## Shopping extras

- **Favourites**: a heart on every product (saved on the visitor's phone, no account). A heart appears in the header with the count, linking to /favoris.
- **Trade-in**: on camera and lens pages, "Échangez votre ancien matériel" opens WhatsApp with the product filled in.
- **Shutter wear**: used cameras show a 4-level wear meter next to the shutter count (very low < 10k, low < 50k, medium < 100k, high).
- **Business quotes**: the cart has "Pour une entreprise ? Demandez un devis ou une facture", which opens WhatsApp with the cart and fields for company name and ICE.
- **Lighter photos on phones**: every photo also has an 800 px version. New uploads and Wikimedia imports get it automatically; older Wikimedia photos get it the first time someone views them.

## Visitor stats (Cloudflare Web Analytics, free, no cookies)

Cloudflare dashboard → **Analytics & Logs → Web Analytics → Add a site**, choose "manual" (JS snippet) and copy the `token` value from the snippet. Then in the Worker → **Settings → Variables and Secrets**, add `CF_BEACON_TOKEN` with that value. Nothing loads until it's set.

## Real photos from Wikimedia Commons

Go to **Backoffice → Products → Find real photos** (or **Find free photos** inside a product). You'll see free-licensed photos for each product. The author and licence are read live from the Wikimedia API, and anything not under CC0, CC BY, CC BY-SA or public domain is filtered out. Tap a photo to import it. The required credit ("Photo : author, licence, via Wikimedia Commons", linked to the file page) is then shown under the photos on the product page.

## Hidden from Google until launch

While the store is a concept, every page carries `X-Robots-Tag: noindex` and `robots.txt` blocks all crawlers. When you launch, turn on **Backoffice → Settings → Show in Google**. Lighthouse's SEO score shows "blocked from indexing" until then; that's expected.

## Speed & SEO

Lighthouse scores, mobile and desktop, on the home and product pages: **100 / 100 / 100 / 100** (Performance, Accessibility, Best Practices, SEO).

- The CSS is one file at `/s/<fingerprint>.css`, cached for a year by phones and the edge. Pages are 4–8 KB compressed instead of 27–31 KB, because they no longer carry a copy of it. Any change to `public/style.css` gives the file a new name, so nothing stale is ever served. There are no frameworks.
- Each photo is stored twice: a 480px thumbnail for the grids and a 1400px version for product pages. `srcset` picks the right one, and the first row of products loads first.
- Product pages include structured data (schema.org `Product` / `Offer`: price in MAD, stock, new/used), so Google can show price and availability. There's also a `sitemap.xml`, canonical URLs, and Open Graph tags so links shared on Facebook and WhatsApp show a preview.
- Static files are cached for a long time, and there's a web app manifest so the shop can be installed on a phone's home screen.

## Security

- Real accounts: each person has their own email and password. Passwords are hashed with **PBKDF2-SHA256** (100k rounds, random salt) and are never stored in plain text.
- **Sessions**: a random 256-bit token in a `__Host-` cookie (HttpOnly, Secure, SameSite). Only its SHA-256 hash is stored in the database. Sessions expire after 14 days, you can log out other devices one by one, and changing your password logs out your other devices.
- **2FA (TOTP)**: optional, works with Google Authenticator, Authy or 2FAS. Codes can't be reused, and the code step is its own screen, so you don't retype your password.
- **Brute-force protection**: 10 login attempts per IP per 15 minutes. After 5 wrong passwords, the account is locked for 15 minutes. A wrong email takes as long as a wrong password, so attackers can't use timing to find which emails exist.
- **CSRF protection**: every backoffice API call needs the session's token. Login, logout and order forms also check that the request comes from your own site.
- **Roles**: staff can manage orders and products. Only the owner can delete products, manage the team or read the activity log.
- **Temporary passwords**: new team members must choose their own password before they can do anything.
- **Activity log** of logins, failed attempts, lockouts and every change.
- **Strict security headers**: CSP with no inline scripts, HSTS, frame blocking, nosniff, and a referrer policy.
- **Uploads**: only real image types (WebP, JPEG, PNG) are accepted and served, so an HTML file can't be disguised as a photo.
- **Order spam limit**: 5 orders per hour per connection, plus a hidden trap field for bots.
- **No account setup by strangers**: creating the first (owner) account requires the `SETUP_KEY` secret. The setup page turns itself off once that account exists.

## Deploy (from your phone or computer)

1. Make a free account at **dash.cloudflare.com**.
2. Go to **Workers & Pages → Create → Import a repository** and pick this GitHub repo. Keep the default settings and press **Deploy**.
   The database is created automatically on the first deploy.
3. Open the Worker, go to **Settings → Variables and Secrets**, and add:
   - `SETUP_KEY` (Secret): any long random text. It's only used once, to create your owner account.
   - `TELEGRAM_BOT_TOKEN` (Secret): optional, see below
   - `TELEGRAM_CHAT_ID` (Secret): optional
4. Your shop is live at `https://techmare-shop.<your-subdomain>.workers.dev`.
5. Open `/admin`. It sends you to the setup page, where you enter the `SETUP_KEY` and create your owner account.
   Then go to **Sécurité** and turn on 2FA.

### Telegram order alerts (optional, free)

1. In Telegram, message **@BotFather**, send `/newbot`, and copy the token it gives you into `TELEGRAM_BOT_TOKEN`.
2. Send any message to your new bot, then open
   `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser. Copy the number after `"chat":{"id":` into `TELEGRAM_CHAT_ID`.

## Manage the store from Claude (MCP)

1. In Claude, go to **Settings → Connectors → Add custom connector**. Name it "Techmare shop" and use the URL `https://<your-site>/mcp`.
2. Claude opens your backoffice login (password + 2FA). Press **Allow**.
3. Then just ask, for example: "What orders are waiting?", "Mark TM-AB12C as shipped", "Lower the A7 III price to 9000 DH", or "Add a used Canon RF 50mm at 1490 DH".

How it's secured:
- Sign-in uses OAuth 2.1 with PKCE and dynamic client registration.
- Access tokens last 1 hour and are refreshed automatically. Refresh tokens rotate, and only hashes of the tokens are stored.
- Claude acts with your account and role, and every change it makes is written to the activity log.
- You can disconnect it anytime in **Backoffice → Security → Connected apps**.

Tools: `get_dashboard`, `list_buyin_requests`, `update_buyin_request`, `set_delivery_fees`, `load_demo_products`, `remove_demo_products`, `list_orders`, `get_order`, `update_order_status`, `list_products`, `get_product`, `create_product`, `update_product`, `delete_product` (owner only), `list_reviews`, `moderate_review`. Photos are still added in the backoffice.

## Change settings

In `wrangler.jsonc`:
- `WHATSAPP`: the shop's WhatsApp number in international format (212…)
- `SHOP_NAME`: the shop name shown in titles
- `WARRANTY_USED_MONTHS`, `DELIVERY_DELAY`: shown on product pages and the Garantie / Livraison pages
- `TIKTOK_URL`, `INSTAGRAM_URL`: the social links in the footer and on À propos

## Run locally

```
npm install
echo "SETUP_KEY=dev-setup-key" > .dev.vars
npx wrangler dev
```
