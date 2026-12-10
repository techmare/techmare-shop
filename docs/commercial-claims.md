# Commercial claims — verification report (Phase 3, Dec 2026)

Every customer promise the TECHMARE design shows must trace to a source of truth. This report lists each claim from the Phase 2 concept, where it currently comes from, and whether it is safe to publish as a definitive promise.

Sources checked: `wrangler.jsonc` (vars), `src/site.js` (Backoffice → Storefront settings), `src/db.js` (`deliveryRules`, `deliveryFee`, `placeOrder`), `src/policy.js` (FAQ texts), `src/pages.js` (Livraison & retours, Garantie), `src/views.js` (product trust block), and the owner's own statements to the assistant (Dec 2026). The live delivery and warranty values could not be read directly (no MCP tool returns them), so this report relies on the code, the defaults and the owner's statements.

Status meanings: **Verified** = backed by business logic or an explicit owner statement. **Partial** = part is backed, part is not. **Unverified** = only appears in marketing or page copy.

| # | Claim | Current source | Status | Evidence | Business clarification needed | Safe to publish as a promise? |
|---|---|---|---|---|---|---|
| 1 | Cash on delivery (no online payment) | Checkout code | **Verified** | `placeOrder` (src/db.js) stores name, phone, city, address only; there is no payment provider anywhere in the code; FAQ "Dois-je payer en ligne ?" | None | Yes |
| 2 | Warranty 12 months | Backoffice → Storefront (`site_warranty_new`, `site_warranty_used`), default `WARRANTY_USED_MONTHS = 12` | **Partial** | Owner stated "one year on both new and used". Duration is a setting, rendered via `warrantyNew()` / `warrantyUsed()` | What the warranty covers and excludes (drops, water, misuse?), who honours it for new items (shop or brand), and how a claim works | Duration: yes, **always read from the setting, never hard-coded**. Coverage details: no |
| 3 | Warranty covers both new and used | Same settings | **Verified** (duration) | Two separate settings, both 12 by owner statement | As #2 | Yes, from settings |
| 4 | Delivery fee 40 DH | Backoffice → Settings → Delivery (`delivery_default`, per-city, `delivery_free_over`) | **Verified** as a rule, value lives in settings | Owner stated 40 DH for all cities and that the fee should appear only once the customer types a city. `deliveryFee()` computes it; null = announced on the confirmation call | None for the mechanism | Only as the cart computes it. **Do not print "40 DH" as fixed text**; show it from settings, after the city is known |
| 5 | Delivery everywhere in Morocco | FAQ copy, city list with "Autre ville…" | **Partial** | Checkout accepts any city; no courier coverage data exists in code | Confirm the courier covers every city (including remote areas) | Not as "partout" until confirmed; "Livraison dans tout le Maroc" only after owner confirms |
| 6 | Delivery in 24 to 72 h | `DELIVERY_DELAY` var in `wrangler.jsonc` | **Partial** | A config default, never confirmed as a commitment; FAQ already softens it ("En général…") | Confirm typical delay and whether it differs for distant cities | Only as an estimate ("en général 24 à 72 h"), never as a guarantee |
| 7 | Test the equipment before paying, refuse the parcel at no cost | FAQ, product trust block, homepage copy | **Partial** | Consistent with cash on delivery, but nothing in code or courier setup proves the courier lets customers open and test parcels, or who pays the return trip on refusal | Confirm with the courier: opening allowed? waiting time for a camera test? who pays if refused? | Not until confirmed. Existing pages already say it (see "Already live" below) |
| 8 | Returns within 7 days, refund within 15 days | Hard-coded copy in `src/pages.js` and `src/policy.js` | **Unverified** | No return logic or setting exists; text was written as page copy | Confirm the real return window, condition rules, refund method (cash? transfer?) and delay | No. Link to the Livraison & retours page instead of restating terms |
| 9 | Defective item: repair, replace or refund | FAQ copy | **Unverified** | Copy only | Confirm the after-sales process | No |
| 10 | Every used item is inspected, with its own record | Inspection checklist (`src/inspection.js`), "Not inspected" tag in backoffice | **Partial** | Records exist per item, but an item can be published without one | Owner decision: block publishing used items without a record, or keep the warning | Per item only: show "Fiche d'inspection" when the record exists. **No blanket "chaque exemplaire est contrôlé"** |
| 11 | Inventory reference per used unit (TM-U0003) | `invRef()` in `src/inspection.js` | **Verified** | Derived from the product id, always present for used items | None | Yes |
| 12 | Shutter count shown for used cameras | `products.shutter_count` | **Verified** when the field is filled | Data field | None | Yes, per item, only when filled |
| 13 | Free delivery above a threshold | `delivery_free_over` setting | **Verified** mechanism, off unless set | `deliveryFee()` | None | Only when the setting is on, read from it |

## What the design system does with this

- Claims 1, 3, 11, 12: rendered as plain facts.
- Claims 2 and 4: rendered only from the live settings, through the existing helpers. The new "service sheet" component takes its rows from settings and drops a row whose value is missing.
- Claims 5, 6, 7, 8, 9: **not** used as headline promises in any new component. The showcase shows them under "À confirmer" with a neutral placeholder.
- Claim 10: the inspection label appears only on items that have a record.

## Already live before this branch (not changed in Phase 3, flagged)

The current site already publishes claims 5–9 in the FAQ, the Livraison & retours page, the product trust block and the footer. Phase 3 does not rewrite those pages (that is Phase 5 work), but they should be confirmed or softened before launch. Exact places:

- `src/policy.js` — FAQ: test before paying (7), returns 7 days / refund 15 days (8), repair/replace/refund (9), "partout au Maroc" (5)
- `src/pages.js` — Livraison & retours page and its meta description: 5, 6, 7, 8
- `src/views.js` `trustBlock` — product pages: 6, 7
- `src/views.js` `layout` footer and default meta description: 1 (fine), 5
- `src/site.js` default hero text: 5, 6, 7

## Owner confirmation (9 Dec 2026)

The owner confirmed:
- **Delivery everywhere in Morocco**: verified. Safe to publish.
- **Delivery in 24 to 48 h** (not 24–72 h): verified. `DELIVERY_DELAY` is now "24 à 48 h".
- **Test before paying, refuse the parcel if it doesn't suit**: verified. Safe to publish.
- **No 7-day return and no 15-day refund**: those promises were removed from the FAQ, the Livraison & retours page, the warranty page and meta descriptions. The site now says that, since customers test before paying, an accepted and paid parcel is not taken back; after that the warranty applies.

Still unverified: what happens for a fault under warranty (repair, replacement or refund). The site now only says the shop examines the problem and answers with the solution the warranty provides.

## Owner confirmation (9 Dec 2026, later)

- **Refusing the parcel is free**: a customer who refuses the parcel pays nothing, neither the item nor the 40 DH delivery fee. The FAQ, the delivery page and the homepage say so explicitly.
- **« Tested before shipping » applies to used items only**: each used unit is inspected before it is put on sale. New items are not described as tested or verified by the shop; listing intros now say « neufs ou d'occasion vérifiée ».

Still open: the returns wording against law 31-08 (article 36, withdrawal right in distance sales) needs a legal review, and what a warranty claim gives the customer (repair, replacement or refund) is not stated.

## Warranty remedy setting (10 Dec 2026)

Backoffice → Settings → Commerce now has « What a warranty claim gives the customer » (`com_warranty_remedy`). It is **empty by default**: the Garantie page, the FAQ and the help page then keep the neutral sentence « On examine le problème et on vous répond avec la solution prévue par la garantie. » and promise nothing. Once the owner decides repair / replacement / refund, transport costs and what happens to unrepairable equipment, writing it there updates all three pages at once (test `19-quality.spec.js`).

Still open, unchanged: the returns wording (« une fois le colis accepté et payé, nous ne reprenons pas l'article ») needs a legal review against law 31-08 before launch. The code keeps it in one setting (`com_returns`), so the reviewed wording can be pasted in without a deploy.
