# Clearchoice B2B Portal — Handover (updated 27 Nov 2026, phase 3 Place order written)

Upload this file to the new Claude project, then start a chat with:
"Read clearchoice-b2b-handover.md and continue from 'Next steps'."

## Decisions made
- Store: clearchoiceproducts.com (myshopify name **clearchoice-products-pty-limited.myshopify.com**), Shopify **Grow** plan. Dev store: **clearchoice-upgrade.myshopify.com**.
- Unleashed is the inventory system. **Retail** orders sync Shopify → Unleashed via the **Unleashed Software public app** (Shopify Order Status = Paid, on both live and dev integrations). **Trade orders don't use that app** (see below). The "Trade+ Portal" is Unleashed's own separate B2B portal.
- ~200 trade customers. Most use Unleashed **Sell Price Tiers**; ~10% have their own Customer Pricing.
- Trade customers pay **on account, net terms, invoiced later**.
- Chosen approach: **Option A**: a custom Shopify app on Grow that places trade orders as **B2B draft orders** with Unleashed prices (no Shopify Functions, no Plus-only features).
- **Trade orders go straight to Unleashed via its API (decided 26 Nov).** The app creates the Unleashed sales order itself: customer = company's Unleashed code, delivery name = site name, PO number = Customer Reference. The Shopify draft order stays a draft (the Shopify-side record) and is never completed, so the Unleashed Shopify app never imports it and can't duplicate it.
  - Why: the 26 Nov sandbox test showed the Unleashed Shopify app is person-based. It created a new customer from the buyer (code = Shopify customer ID) instead of using the company's Unleashed customer, used the site contact as delivery name, and dropped the PO number. Only the price was right.
- Budgets: a **monthly total per delivery site**, goods only (ex GST, ex freight).
  - Set by **one head-office admin per customer** for all of that customer's sites.
  - Orders that would go over budget are **sent for approval** to that admin.
  - A page shows site budgets (editable), an **annual budget summary** and a **per-site order history report**.
- Store prices are **ex GST**; Shopify adds GST at checkout. Draft order lines use the engine's ex-GST unit price as `priceOverride`.
- Hosting: **Render** (app + Postgres).
- Email sender: **service@clearchoiceproducts.com** (needs SPF/DKIM DNS records for the chosen email service).
- Claude writes the code.
- GitHub repo: https://github.com/GitClearchoice/Clearchoice-B2B-Upgrade-Portal

## Useful links
**Storefront (trade buyers).** The dev store asks for its storefront password first (Admin → Online Store → Preferences → Password protection).
- Log in: https://clearchoice-upgrade.myshopify.com/account/login
- Cart: https://clearchoice-upgrade.myshopify.com/cart
- Store home: https://clearchoice-upgrade.myshopify.com

**Customer account (after logging in)**
- Account home: https://shopify.com/85589721347/account
- Company Management (Site budgets / Site managers / Request a new site): https://shopify.com/85589721347/account/pages/01a220e4-996f-70a3-aa8e-6cbf3c47ef2d

**Shopify admin (staff)**
- Dev store admin: https://admin.shopify.com/store/clearchoice-upgrade
- The app (home, Site budgets, price check): Admin → Apps → Clearchoice B2B Portal
- Checkout & accounts editor (button corner radius): https://admin.shopify.com/store/clearchoice-upgrade/settings/checkout

**Render**
- App web service: https://clearchoice-b2b.onrender.com (Render dashboard → **clearchoice-b2b**)

**GitHub**
- Repo: https://github.com/GitClearchoice/Clearchoice-B2B-Upgrade-Portal

## Setup needed in the new Claude account
1. Settings → Capabilities: allow `clearchoice-upgrade.myshopify.com` and `api.unleashedsoftware.com`.
2. Settings → Connectors: connect GitHub with an account that has Write access to the repo above.
3. In the new chat, provide:
   - the Dev Dashboard app's Client ID and Client Secret (dev store only);
   - the Unleashed sandbox API ID and key go in `.env` only (Unleashed keys can't be regenerated; never paste the live key into a chat).

## Open questions
- GST-free products: if any products are GST-free (Unleashed "Taxable Sales" off), confirm how their lines should be coded on sales orders (phase 3 test).
- Quantity Prices: supported; confirm against 1-CT-0014 in the sandbox.
- Email service: Postmark or Resend (sender service@clearchoiceproducts.com).

## Next steps
**Multiple head-office admins (1 Dec).** Besides the main admin (company metafield `b2b.budget_admin_contact`, else the main contact), a company can have any number of extra head-office admins: company metafield `b2b.head_office_admins` (JSON list of CompanyContact GIDs), Location admin on every site. All have the same powers (budgets, approvals, site managers, new/closed sites, the no-PO setting, all sites' orders). Over-budget orders email every admin with their own link; the first to decide wins and is recorded as the approver. New sites from site requests are given to them automatically. Add them in Company Management → Site managers → Access "Head-office admin" (any head-office admin can), or staff: `npm run set-role:live -- --email x --role headoffice --apply`. Sites added later by import/sync aren't auto-assigned: rerun that command.

**Head-office admins of some sites (1 Dec).** A metafield entry can be `{ "id": contact GID, "sites": [location GIDs] }` instead of a plain GID (= all sites). Such an admin sees and manages only their sites: budgets, budget CSVs and reports, approvals (over-budget orders email only the admins of that site, plus the main admin), orders, lists, closing sites, site managers (only people with one of their sites; edits and removals leave the person's other sites alone; they can't change other head-office admins or give all-sites access). Company-wide settings (no-PO) stay with all-sites admins. A site they request is added to their sites. In Site managers an all-sites admin picks Access "Head-office admin" → Which sites "Only the sites I choose". Staff: `npm run set-role:live -- --email x --role headoffice --own-sites --apply` (head office of the sites they have now).

**POD recipients for non-portal orders (3 Dec).** Was: Unleashed `/Customers/1?customerCode=` → 403 for many codes, so only staff got PODs. Now: the customer's portal site (company location matched by delivery name + Unleashed code) → its site managers and head-office admins; else the portal company's head-office admins; else the Unleashed customer read by its **Guid** (Email, EmailCC, then its Contacts). The log line `[pod] SI-… (CODE, site): customer emails …` shows who was found.

**Postmark approval and POD resend (6 Dec).** Until Postmark approved the account (~5–7 Dec), every email to a non-clearchoiceproducts.com address was refused (422 / ErrorCode 412) and isn't in Postmark Activity; the app logs `[email] Postmark accepted … MessageID …` for each accepted email. The staff Proof of delivery page has **Resend to customer** per POD and **Resend all not sent to a customer** (background, one at a time; customer worked out afresh; Clearchoice's addresses = STAFF_EMAIL + POD_COPY_TO). Order emails from before approval weren't resent.

**Trade account applications (8 Dec).** Customers who aren't on a trade account see "This page is for trade customers" plus the features list on Company Management, and an **Apply here** form (business name, ABN with check-digit test, contact, phone, address, credit limit requested, three trade references (company, contact, phone, email; all required), statement / invoice email, driver licence photo (JPEG/PNG/HEIC/PDF under 7MB, type checked by content; attached to the staff email only, never stored), sites, monthly spend, message; `extensions/site-budgets/src/TradeOnly.jsx` → `/customer/trade-apply`). Emailed to `TRADE_APPLICATION_EMAIL` if set, else `STAFF_EMAIL`, Reply-To the customer, with a link to the customer in Shopify; the customer gets a receipt. In-memory guard: one per customer per 10 min, 50 a day per store. Not saved in the database.

**POD lookup of retail orders (8 Dec).** The driver page pads numbers to 8 digits (SO-00002407); retail orders from Shopify via the Unleashed integration may keep a short number (SO-2407), so after the padded invoice/order searches it tries the short SI-/SO- numbers too (`parseDocketNumber().short`). Typed `SO-<short>` looks up that sales order first (an old invoice SI-0000xxxx with the same digits would otherwise win); drivers must type the SO- for retail orders. Sales order searches also try Completed and Placed. Retail PODs go to the Unleashed customer's email, which is the Shopify buyer's (confirmed 8 Dec).

**Shopping lists for retail customers (9 Dec).** Logged-in customers who aren't company contacts get their own private lists (`/apps/b2b/lists` answers `personal: true`; stored in ShoppingList with companyId = locationId = `retail:<customer id>`, see `retailListOwner`), so they never mix with trade site lists; a trade contact with no usable sites still gets an error, not retail lists. Website: new app block **Add to shopping list** (product page; nothing for trade, who use the Trade price block's button; sign-in link when logged out) and the cart page **Shopping lists** block now also shows for retail ("Show to retail customers"). Header Lists icon for retail → `/cart#cc-lists` (docs/theme-header-icons.md). Company Management is unchanged (trade only). Not done: "+ Add to list" on product cards for retail (cards are only priced for trade).

**Head-office admins land on Company Management (8 Dec).** Shopify always opens the account on Orders. A hidden Orders page block (extension `go-to-dashboard`, target `customer-account.order-index.block.render`; its own extension because a full-page target can't be combined with others) asks `/customer/me` and sends head-office admins (all or some sites) on to Company Management (`extension:site-budgets/`), at most once every 4 hours per browser (extension storage), so they can still open Orders. Must be placed once in Settings → Checkout → Customize → Customer accounts → Orders. The theme header's Account word also opens Company Management for trade buyers (docs/theme-header-icons.md).

**POD copies (2 Dec).** Render env `POD_COPY_TO` (comma-separated) gets a copy of every proof of delivery, on top of the site managers and admins (live: service@ and frank@).

**Location admins = head-office admins of their sites (1 Dec).** Anyone with Shopify's "Location admin" role on a site has head-office admin powers for that site (budgets, reports, approvals, site managers, orders, closing it); over-budget orders for the site also email them, and their own orders there aren't held. Read from the buyer's role assignments (`BuyerContext.adminSiteIds`) and, for approvals, the location's role assignments. Company-wide settings stay with all-sites admins. So for a half-portfolio admin, simply make them Location admin of those sites.

**Phase 1 — complete (25 Nov).** Unleashed client, nightly/changes sync, pricing engine (incl. Quantity Prices), quick check `npm run price -- CUST SKU QTY...`. Prices match Unleashed sales orders for tier, quantity-price and customer-pricing cases. Sandbox: 9,023 products, 2,832 customers, 4,307 customer price lines, 10 quantity prices. Confirmed formats: Customer.DiscountRate and ProductPrices.DiscountValue are fractions (0.1 = 10%).

**Draft-order → Unleashed test (26 Nov).** Completed B2B draft order (Net terms) imported via the Unleashed Shopify app with Shopify Order Status = Pending. Result: price correct; customer wrong (new customer created from the buyer, Peter Zakinthos, instead of ASSETLINKSERVICESPTYLTD); delivery name wrong (site contact Marco Polo instead of Western Sydney International Airport); PO number missing (should be Customer Reference). **Decision: trade orders go straight to Unleashed via the API** (see Decisions and Order flow). Dev store integration set back to Paid; test order and the extra customer to be deleted from the sandbox.

**Phase 2 — code written (26 Nov), not yet run.** Decisions: trade customers = ordered in the last 12 months, reviewed in a CSV (numeric web-customer codes default to N); sites = Unleashed Delivery tab; head-office admin = Unleashed primary contact. Shopify B2B companies, locations and net terms are available on Grow, and the current Admin API has no Plus restriction on company mutations.
1. Add Dev Dashboard app scopes `write_companies`, `write_customers`, `read_payment_terms`; reinstall on the dev store; put Shopify credentials in `.env`.
2. `npm run trade:candidates` → review `data/trade-customers.csv`.
3. `npm run import:companies -- --only "CODE"` (dry run), then `--apply` for one, check in Shopify admin, then all.

**Phase 2 — complete (26 Nov).** Final run: 0 errors; 63 customers imported as 59 Shopify companies (3 groups) on the dev store, ~1,460 sites. Fixes along the way: spaces not allowed in Shopify external IDs (→ `_`); no "due on receipt" terms for B2B locations (Prepaid/Same Day get none); one email can only be a contact for one company. Decisions: HealthShare NSW + SLHD → HealthShare NSW Group (SLHD has moved under HealthShare); CMMD + Grimesquad + Fit Services Syd → FIT Services Group; Ecomist City West + Ecomist Eastern Suburbs → Ecomist Group. Rule of thumb: customers sharing an admin email are one person running several accounts → group them. 7 customers still have no usable address in Unleashed (Palpa, SKL, Essence Clean, Eastern Suburbs Cleaning Group, ABI Australia, Chief Capital Corp, MKD Clean). Skipped sites are listed in `data/skipped-sites.csv` for cleanup in Unleashed; re-running the import adds any fixed ones.

**Phase 3, step 1 — done (26 Nov).** `npm run order:test` sent a Parked test order for Assetlink (Westpoint Blacktown) straight to the Unleashed sandbox: it landed under the right customer. Corrections: tax code OUTPUT ("GST on Income (10%)"), City left blank. Re-tested 26 Nov: customer, delivery name and address, Customer Reference (PO), prices, GST and warehouse all confirmed correct in Unleashed.

**Phase 3, step 2 — app live on Render (27 Nov).** https://clearchoice-b2b.onrender.com, installed on the dev store, sync cron filled Postgres (home page shows the counts). The repo root is the Shopify app (React Router template) as well as the engine (`src/`): Postgres (sessions, pricing), `PrismaStore`, buyer → site → Unleashed code (`src/b2b/buyer.ts`), `GET /apps/b2b/prices`, staff home page (sync status + price check), `render.yaml` (web + Postgres + nightly cron, Singapore). `shopify.app.toml` uses the existing Dev Dashboard app (client ID 4b83…) and keeps the import scopes plus `write_app_proxy`.

**Phase 3, step 3 — "Place order" code written (27 Nov), not yet tested on the store.**
- `src/orders/placeOrder.ts`: site + SKUs read from Shopify (never the browser) → server prices → TradeOrder row with the Unleashed Guid saved first → draft order (company/location/contact, priceOverride ex GST, PO, note, tag `trade-order`, never completed) → `POST /SalesOrders/{guid}` → tags `sent-to-unleashed` + `unleashed-SO-…`, or `unleashed-failed`. Same `requestKey` twice returns the first order. If the draft fails, nothing is kept and the buyer can retry.
- Retries: every 5 min in the web process (`app/orders.server.ts`), up to 10 attempts; each retry first asks Unleashed whether the Guid already exists, so a lost reply can't create a duplicate. Staff emails on failure come with phase 4 (email service).
- `POST /apps/b2b/orders` (JSON only, so a cross-site form can't place an order). Migration `20261127010000_trade_orders` runs on deploy.
- Theme app extension `extensions/trade-portal`: **Trade price** block (product page: price for the selected variant and quantity, ex and inc GST), **Trade order** block (cart page: lines with trade prices, subtotal/GST/total, PO number, delivery note, Place order; re-prices if the cart changed, clears the cart after), **Trade portal** app embed (hides checkout and express-checkout buttons for trade buyers). Uses the buyer's current site from Shopify's own B2B location selector (`customer.current_location`). Retail customers see nothing.
- No budget check yet: every order is sent (budgets/approvals are phase 4).

**Phase 3, storefront set-up — done (27 Nov).** Live theme copied to the dev store (its `templates/product.json` was skipped on upload because of a Search & Discovery dynamic source, `shopify--discovery--product_search_boost`; recreated with that setting emptied). Trade portal embed on, Trade price block on Default product, Trade order block on Cart. Test buyer contact on Assetlink. Product page trade price confirmed working.
- Lessons: the app proxy only works once the app has been opened in the store admin (that stores the offline session on Render); until then the storefront gets "There was an error in the third-party application".
- Changed after testing: no site name on the product price; the **Trade portal** embed hides the theme's retail prices for trade buyers (setting "Theme price elements to hide", default `.price, product-price, .product__price, .product-price, [data-product-price]`) and puts the trade price (qty 1, ex GST, "From" for mixed variants) on product cards: recently viewed, collections, search, recommendations (cards found by their `/products/` link; prices via `/products/<handle>.js` + `/apps/b2b/prices`).

**Phase 3, Place order — tested (27 Nov).** Test order reached the Unleashed sandbox under Assetlink with the right prices (incl. Sell Price Tier 10 lines that are 10% above the store's normal price). Changes from testing:
- Theme cart prices/totals hidden for trade buyers (embed setting "Theme cart price elements to hide"; this theme uses `.price__current`). The theme's cart footer (order note, subtotal) to be hidden the same way once its class is known.
- Trade order block: works inside the theme's cart `<form>` (no nested form); searchable site picker (Shopify `url_to_set_as_current`); delivery note label "Phone Number / Delivery hours"; Place order button Pantone 192 C (#E40046), bold, larger; re-prices when the theme changes the cart (fetch/XHR watch + re-check after clicks and every 4 s; `/cart.js` only, no API cost).
- Quantity breaks: `/apps/b2b/prices?breaks=1` returns each buyer's real breaks (`src/pricing/breaks.ts`); shown under the theme cart's quantity boxes and the product trade price, 16px, active break in red.
- Dev store: stock comes from the Unleashed Shopify app's stock sync; some products still show 0 (Unleashed integration linking/warehouse), so the theme's backorder message shows. **Left as is (28 Nov):** the live store's products are already linked and syncing stock, so this is a dev-store-only gap. Live store sells when out of stock (inventory policy continue + theme's Back order button), so the app needs no stock logic.
- Pricing changes in Unleashed show after the nightly full sync (or Render → clearchoice-b2b-sync → Trigger Run). A daytime changes-sync cron was offered and declined (27 Nov).

**Phase 4 — budgets, approvals, emails: code written (28 Nov), not yet run on the store.** Email service: **Postmark** (decided 27 Nov).
- Budgets live in the app's Postgres (`SiteBudget`), not a metaobject: per site, "default" (every month) or a `YYYY-MM` amount that overrides it; no row = no limit. Staff set them in the app: **Site budgets** page (search company by any part of name or code → all its sites: every month + the three months of an **Australian financial-year quarter** (Q1 Jul–Sep … Q4 Apr–Jun, "Q2 FY2027"), previous/next quarter, "set every month for all sites", **Export CSV / Import CSV** (top right of the budgets table; columns Site, Every month, the quarter's months "Oct 2026 (2026-10)", Site ID; import matches Site ID then name, blank = remove, runs through `saveSiteBudgets`); **quarterly summary** for the same quarter per site: quarter budget, ordered, waiting for approval, remaining; recent trade orders and their status).
- Budget check at Place order (`src/orders/budget.ts`): Sydney calendar month, goods ex GST; committed = sent + sending + retrying (incl. approved); awaiting-approval and declined orders don't count. Over budget → draft tagged `awaiting-approval`, prices locked in the saved Unleashed payload, nothing sent.
- Approver = company metafield `b2b.budget_admin_contact` (CompanyContact GID) → else company main contact → else `STAFF_EMAIL`. An order placed by the approver themselves isn't held.
- Approval email has a **Review order** button → `https://<app>/approvals/<order id>?t=<signed token>` (HMAC with `SHOPIFY_API_SECRET`, 30 days; no Shopify login). Approve → sent to Unleashed with the locked prices, draft tagged `approved`; Decline (optional note) → `rejected`. A second click does nothing.
- Emails (`src/email/`): buyer — order received / waiting for approval / approved / declined; admin — approval request (reply-to = buyer); staff — Unleashed failure on the first attempt and when retries run out. Email failures never stop an order.
- Cart: budget tracker under the delivery site (`GET /apps/b2b/budget`): budget, already ordered, this order, remaining or over by, waiting for approval; over budget turns red and the button says **Send for approval**.
- Migration `20261128000000_budgets` (checked against Postgres 16: applies cleanly, no drift). 102 tests pass.

**Closed and dormant sites (28 Nov).** Unleashed stays the master list of sites.
- A site whose Unleashed delivery address is obsolete (or removed from a customer that still has a Delivery tab), or whose customer is obsolete, is switched off: location metafield `b2b.closed` = true + `SiteStatus` row. It's hidden from the cart site picker, can't be ordered for (`buyerContext` skips it), and is hidden from Site budgets and the quarterly summary. Reactivated in Unleashed → reopened automatically. Never deleted (history kept).
- **Site details follow Unleashed too** (28 Nov): the same daily run first updates existing sites' **name, delivery address and delivery note** from Unleashed (matched on the address Guid, so renames are found; groups keep "Member - Site") and **adds new Delivery tab sites** to existing trade companies, giving them to the contacts who already have every site (the head-office admin). It doesn't create companies or touch contacts / main contact / budget admin. Edit sites in Unleashed, not Shopify: Shopify edits are overwritten. (`applyCompany` with `updateExisting` + `sitesOnly`; `refreshSitesFromUnleashed` in `app/sites.server.ts`.)
- Runs daily in the web process (15 min after start, then every 24 h) and from **Site budgets → "Update sites from Unleashed now"**, which lists every change. Closed sites: "Show closed sites" → why/when/by whom, **Reopen**.
- **Dormant** badge on Site budgets: no order for **6 months** (Unleashed sales orders matched on customer code + delivery name, plus portal orders; recorded by the daily check).
- Head-office admin closes a site: `POST /apps/b2b/sites/close` (only the company's budget approver) → switched off at once + staff emailed to obsolete it in Unleashed. Button comes with the phase 5 customer budgets page.

**Mobile (28 Nov):** checked at 360px and 390px. Cart lines stack on phones below 750px (scoped CSS with !important to beat theme table styles), full-width Place order button, quantity breaks on their own line under the theme's quantity row, two-column order lists in emails and on the approval page. Site budgets (staff, Shopify admin) left desktop-first. Phase 5 customer page to be designed for phones from the start.

**No PO yet (28 Nov):** Trade order block has "I don't have a PO number yet": the PO field becomes "Your first and last name" (prefilled with the buyer's name) and the order goes to Unleashed with Customer Reference **"PO REQUIRED - <name>"**, so staff know to request the PO. Search/collection product cards also show the quantity breaks under the trade price.

**Approver can add the PO and change the order (28 Nov):** the Review order page has a **Purchase order number** box (empty, red "PROVIDE PO BEFORE APPROVING", and required to approve, when the buyer sent "PO REQUIRED - <name>" or the older "PO TO FOLLOW - <name>") and a quantity box per item (0 removes it). **Update totals** re-prices and saves without approving; **Approve order** applies any changes and sends. Changes re-price through the engine (quantity breaks apply), rewrite the saved Unleashed payload (`reviseSalesOrder`) and the Shopify draft (`draftOrderUpdate`), tag `changed-by-approver`, and the buyer's email is "Approved with changes" listing them. Removing every item is refused (decline instead). The approval email flags a missing PO. Emails themselves can't hold forms (mail apps strip them), so all of this is on the page the email links to.

**Staff "New trade order" email (28 Nov):** trade orders are drafts, so Shopify's own "New order" staff email never fires. The app emails `STAFF_EMAIL` when a trade order reaches Unleashed **with a real PO** (within budget, or once approved; never for "PO REQUIRED" orders or ones still waiting for approval). Subject "New trade order SO-…: Company – Site – PO …"; approved orders say who approved and any changes. Sent once, from `sendToUnleashed` (so retries and approvals are covered).

**Companies without POs + daily PO REQUIRED summary (28 Nov):**
- Company setting "We don't use purchase orders" (company metafield `b2b.po_not_required`, who/when in `b2b.po_not_required_by`). Set from **Site budgets → Purchase orders** or the tick box above the PO field on the cart (**head-office admin only**: the box only appears for them — `/apps/b2b/budget` returns `isAdmin` — and `/apps/b2b/settings/po` refuses anyone else; other buyers see "Your company doesn't use purchase orders" when it's on; saved on the company, stays until unticked). When on: PO optional, "I don't have a PO yet" hidden, blank PO → Customer Reference **"NO PO REQUIRED - <buyer name>"**; staff still get the "New trade order" email.
- Also on the customer account **Profile → company → Payment details**: customer account extension `extensions/po-setting` (block target `customer-account.profile.block.render`, placed in Settings → Checkout → Customize → Profile; the company-location Payment details target can only be placed with a B2B market; Preact, `@shopify/ui-extensions` 2026.1) shows a "Purchase orders" section — tick box for the head-office admin, the current setting as text for other buyers. Backend `GET/POST /customer/po-setting` (session token from the customer account; same admin check). The app URL is in `PoSetting.jsx` (`APP_URL`). Needs **network access** allowed for the app's UI extensions in the Dev Dashboard. Placed on the dev store's Profile page (28 Nov, app version 27). The Shopify CLI writes a `uid` into each `shopify.extension.toml` on deploy: keep and commit it (don't discard local changes to those files).
- Daily from 8am Sydney: `STAFF_EMAIL` gets "N trade orders waiting for a PO number" — orders sent as "PO REQUIRED" (last 180 days) whose Customer Reference in Unleashed still says so. Enter the PO in Unleashed and the order drops off (the app records it on the portal order and the Shopify draft order). Only sent when the list isn't empty; once a day (date kept in `SyncState.poSummarySentOn`). Manual "Send the summary now" on the app home page.

**Phase 5 — head-office admin's "Site budgets" page: working on the dev store (28 Nov).** Customer account full-page extension `extensions/site-budgets` (target `customer-account.page.render`, Preact, mobile-first), backend `/customer/budgets` (session token; head-office admin only, others see a note) and `/customer/budgets/export` (CSV, signed 15-minute link). Shared auth: `app/customer-auth.server.ts`; data: `app/customer-budgets.server.ts`.
- Sections: **Waiting for your approval** (Review order → the approval page), **Budgets: Q2 FY2027** (prev/next quarter, site search, 25 at a time; per site: this month's ordered vs budget with a progress bar, every-month + the quarter's months, **Edit budgets**, **We no longer use this site** → `closeSiteForCustomer`), **Year summary: FY2027** (collapsed on load; Jul–Jun, budget vs ordered per month, all sites or one site, prev/next year, **Export report**: CSV with the months then each site's totals for the year, `kind=year`), **Order history** (**Filter by sites**: search and tick several sites, `orderSites` param, also narrows the CSV; **Filter by date** (29 Nov, confirmed working): From / To date fields, either optional, Sydney days inclusive, any range up to 5 years and across financial years (`from`/`to` params, `parseDateRange` in `src/orders/budget.ts`), heading shows "chosen dates", CSV covers the same dates, **Clear dates** goes back to the financial year; latest 200 for the FY/site(s), **Download CSV** for all: one row per product line with Product code, Product description, Product type (Shopify product type), Quantity, Unit and Line ex GST, plus the order's details on each row).
- **Export CSV / Import CSV** at the top right of the Budgets section (28 Nov): export = the company's open sites for the quarter shown (signed 15-minute link, `kind=budgets`); import = choose the edited CSV, the app checks every row first (`src/b2b/budgetCsv.ts`; any bad amount → nothing saved), matches Site ID then name, blank removes. Same file format as the staff page's export/import.
- Setup: deploy, then add the page to the customer account menu (Content → Menus → Customer account main menu → Add menu item → link to the app page "Site budgets").

- Lesson (1 Dec, live store): a **full-page** customer account extension must be **added in the checkout & accounts editor**: active configuration → Edit → **Apps** icon → the app → Site budgets → **Add** → Save. Linking it from a menu isn't enough: without it the page shows "There's a problem loading this page" and the page's extension list (network tab) doesn't include it. Blocks like Purchase orders are added in the same editor.
- Lessons: customer account backend replies must carry CORS headers even on errors (`handleCustomer` in `app/customer-auth.server.ts`), or the extension only sees "NetworkError". In the checkout/accounts **editor preview** (sample customer) these sections always show NetworkError: test in a real customer account. The B2B login asks admins with several sites to pick one: that's Shopify, can't be turned off; budgets/approvals/PO setting are company-wide whichever site is picked.

**Shopping lists — working on the dev store (confirmed 29 Nov).** Lists belong to a **delivery site** and are shared by everyone who orders for it; each product has a usual quantity. Tables `ShoppingList` / `ShoppingListItem` (migration `20261129000000_shopping_lists`); rules in `src/b2b/shoppingLists.ts` (names unique per site ignoring case, max 100 lists per site, 250 products per list); data in `app/shopping-lists.server.ts`.
- Storefront (`/apps/b2b/lists`, buyer's own sites only): **Add to shopping list** under the trade price on the product page (Trade price block setting "Show Add to shopping list"); **+ Add to list** on product cards (Trade portal embed setting); pop-up picks the variant, usual quantity, and an existing list or a new one (remembers the last list). Cart (Trade order block setting "Show shopping lists"): collapsed to one line "Shopping lists (N lists) Show" by default (open/closed remembered per browser; `/cart#cc-lists` opens it); when open, a search box (lists or products, from 6 lists) and 10 lists at a time with "Show more". The site's lists: **Add to cart** (whole list; edited quantities when open; products no longer sold are skipped and named), edit quantities / remove, **Replace with this cart**, Rename, Delete, **Save this cart as a new list**. Links to `/cart#cc-lists` scroll to it.
- **Shopping lists block** (`blocks/shopping-lists.liquid`, 29 Nov): the theme hides its cart sections (and the Trade order block) when the cart is empty, so the lists also come as their own block. Theme editor → Cart template → **Add section → Apps → Shopping lists** (place it outside the theme's cart section). Opens by itself when the cart is empty ("Show the lists open when the cart is empty"); it's only for the empty cart: while the Trade order block is showing (cart has items), the whole block hides itself and the Trade order block's own lists panel (above the quote buttons) and picker are used, so lists and picker show once and in the right place. "Save this cart as a new list" is hidden while the cart is empty. It also has the **"Delivering to" site picker** (setting "Show the delivery site picker when the cart is empty"; shared snippet `snippets/site-picker.liquid`, also used by the Trade order block). Keep the Trade order block's "Show shopping lists" ticked.
- Customer account: **Shopping lists** button on Company Management (`Lists.jsx`, backend `/customer/lists`): pick a site, New list, Edit (quantities, remove, search products by name or code to add), Rename, Delete; the head-office admin sees every open site and can **Copy to sites** (a site with a same-named list gets its products replaced). Buyers who aren't the admin now see their own sites' shopping lists on this page instead of the "only your admin" note.
- Ordering from a list happens in the store cart (the page links to it), so prices, budgets and PO rules are unchanged.

**Customer feedback — working on the dev store (confirmed 29 Nov).** Trade customers report problems or suggest improvements from Company Management; staff track them in the app.
- Only on Company Management (decided 29 Nov). A red floating **Feedback** button in the store was built and then removed: feedback stays on the dashboard only (commit 6890625 has the button code if it's ever wanted again, e.g. for another app).
- Customer account: **Send feedback** button (outlined) under the four blue buttons on Company Management (`Feedback.jsx`, `POST /customer/feedback`); records which view they were on.
- Each item is saved (table `Feedback`, migration `20261129010000_feedback`) and emailed to `FEEDBACK_EMAIL` (optional Render env var) or else `STAFF_EMAIL`, Reply-To = the customer, with a button to the app's Feedback page.
- **Protection limits** (rolling 24 hours; `src/b2b/feedback.ts`, checked in `app/feedback.server.ts`): 5 per person (`FEEDBACK_LIMIT_PER_PERSON`), 20 per company (`FEEDBACK_LIMIT_PER_COMPANY`), 100 for the whole store (`FEEDBACK_LIMIT_PER_DAY`), and 60 seconds between one person's messages (`FEEDBACK_MIN_SECONDS_BETWEEN`); optional Render env vars, 0 = off. Customers who hit one are told to try tomorrow or email/call. When the store limit is reached, staff get one "Feedback daily limit reached" email per day. The Feedback page shows the current limits. Migration `20261129020000_feedback_limits` adds `customerId`.
- App admin → **Feedback** (`app/routes/app.feedback.tsx`): Open / New / In progress / Done / All, newest first; per item: message, who, company, site, page; set status and a staff note.

**My orders and order progress — working on the dev store (confirmed 29 Nov).** Status badges: customer account badges only come in grey or red (Shopify), so each status has an icon too (clock waiting, order received, reorder processing, alert backordered, truck dispatched, delivered-box delivered, x cancelled/declined; red for cancelled/declined). Trade orders stay Shopify draft orders, so they never appear on the customer account's own Orders page; site managers couldn't see their orders or their progress.
- Company Management, site managers (not the admin): buttons **My orders** | **Shopping lists** (+ Send feedback); My orders is the default. Admin: new **Orders** button next to Site managers. `Orders.jsx`, backend `GET /customer/orders` (site managers: every order for the sites they can order for, incl. colleagues'; admin: all open sites). Site filter, Filter by date, 25 at a time with "Show more orders"; each order: date, total, site, SO / draft number, PO, buyer, status badge (+ when it changed), declined reason, "Show products" (lines and delivery note).
- Statuses (`src/orders/orderStatus.ts`): Waiting for approval, Declined, Sending to Clearchoice, then from Unleashed: Parked = Received by Clearchoice, Placed = Being processed, Backordered, **Completed = Dispatched** (Clearchoice's process), Deleted / removed = Cancelled. **Delivered** (29 Nov, confirmed on the dev store) is the final stage: set as soon as a driver sends a POD for the order (first POD's time), whatever Unleashed says, except Cancelled, which always wins. No "dispatched" email for an order that already has a POD (the POD email already told them). `app/delivered.server.ts`; used by My orders / Orders, the admin's Order history and its CSV, and the status check. The admin's Order history and its CSV use the same labels.
- Check **twice a day** (decided 29 Nov, to keep Unleashed API use low; `ORDER_STATUS_EVERY_HOURS`, default 12, 1–168) in the web process (`app/order-status.server.ts`, `startOrderStatusLoop`: looks every 30 minutes, runs when the last check in the database is older than that, so deploys don't add checks; `ORDER_STATUS_DISABLED=1` turns it off): sent orders from the last 120 days not yet Completed/Deleted, oldest check first, up to 300 per run, `GET /SalesOrders/{guid}`. New TradeOrder columns `unleashedStatus`, `unleashedStatusAt`, `statusCheckedAt`, `statusNotified` (migration `20261129030000_order_status`).
- Emails to the buyer who placed it: **Order dispatched** / **Order cancelled** (with the products), once each; not for orders over 3 days old seen for the first time (so going live doesn't email about old orders).

**Proof of delivery (POD) — working on the dev store (confirmed 29 Nov).** Drivers send up to 3 photos per delivery; the site's people get them by email and on My orders.
- Drivers' page: `https://clearchoice-b2b.onrender.com/pod` (save to the phone's home screen: icon = white delivery van with a tick on Clearchoice red, name "POD", opens full screen; files in `public/pod-app/`, source `icon.svg`. Don't name that folder `public/pod`: the server would redirect /pod to /pod/; confirmed working on a phone 29 Nov). Sign in with the shared PIN `POD_DRIVER_PIN` (Render env var; cookie for 30 days, changing the PIN signs every phone out; 8 wrong PINs from one address → 15-minute wait). Per delivery: name (remembered), the invoice or sales order number from the docket in one box (just the digits is fine; at Clearchoice SI-00012345 and SO-00012345 are always the same order). The app looks for the invoice first, **Completed or Parked** (if the plain lookup misses, it asks again with `invoiceStatus=Parked`; the confirm card shows "(parked)"), then the sales order with the same digits if there's no invoice yet → **Find delivery** shows the site and customer to check → **Take photo** / **Choose from phone** (up to 3, shrunk on the phone to ~1600px JPEG) → optional note → **Send proof of delivery**. Warns if a POD was already sent for that delivery.
- Lookup (`app/pod.server.ts`), 1 Dec: sales orders are found in any status: portal orders by their Guid (`GET /SalesOrders/{guid}`), others by number with a plain search then `orderStatus=Parked` and `Backordered` (Unleashed's plain search can leave Parked out). Earlier note: Unleashed `GET /Invoices/1?invoiceNumber=` (or `/SalesOrders/1?orderNumber=`), then the portal order by sales order number. Rules in `src/pod/pod.ts`.
- Saved in Postgres (tables `Pod`, `PodPhoto`, migration `20261129040000_pod`); PDF made on demand (`app/pod-pdf.server.ts`: details + each photo).
- Email ("Delivered: <site> (<invoice>)"), PDF + photos attached (link only if over Postmark's 10 MB), plus a download link valid a year: portal orders → everyone who can order for that site + the head-office admin; other orders → the Unleashed customer's email; nobody found → `STAFF_EMAIL` (so a POD is never lost).
- My orders / Orders on Company Management: "Proof of delivery (3 photos, date)" link on the order (signed, 1 day, refreshed each visit). Staff: app admin → **Proof of delivery** (search, who was emailed, PDF).
- Download links: `/pod/file/<id>?exp=&sig=` (signed with the app secret).
- Confirmed on the dev store with the Unleashed sandbox (invoice lookup, emails, PDF, My orders link).

**Add PO number later (1 Dec).** Orders sent as "PO REQUIRED – <name>" get an **Add PO number** button on the order in Company Management → My orders / Orders, for the person who placed it and the head-office admin (`src/orders/addPo.ts`, `app/order-po.server.ts`, `POST /customer/orders {action:"po"}`). Saving updates the portal record (and the stored Unleashed payload), the Shopify draft order, and for orders already in Unleashed, staff get "PO number for SO-…" to enter it as the Customer Reference: **Unleashed's API can't change an existing sales order** (tested 1 Dec: "…already exists. … update is not supported yet"). Orders waiting for approval: record only (goes with the order). The "Order received" email for no-PO orders has an **Add your PO number** button (store /account; confirmed on live 1 Dec). The daily PO summary keeps such orders, marked **"PO given: … – enter in Unleashed"**, until Unleashed's Customer Reference has a real PO (column `TradeOrder.poGivenAt`, migration `20261201000000_po_given`).

**LIVE since 1 Dec 2026:** Trade Portal Setup theme published on clearchoiceproducts.com; first 14 trade companies + ZZTEST test company. See GO-LIVE.md for what's left (budgets, customer email, drivers, larger customer group).

**Phase 6 — go-live: started 29 Nov. Follow `GO-LIVE.md` (step-by-step, with tick boxes).** Decision: a **separate live copy** (second Shopify app `shopify.app.live.toml`, second Render blueprint `render.live.yaml`: web service `clearchoice-b2b-live`, DB `clearchoice-b2b-live-db`, cron `clearchoice-b2b-live-sync`, live Unleashed), so the dev store stays the place to test changes. Account-page extensions pick the server from the session token's shop (`extensions/*/src/appUrl.js`: dev store → dev URL, any other store → live URL). Live imports: `npm run trade:candidates:live` / `import:companies:live` read `.env.live`. Deploy live: `npm run shopify app deploy -- --config live`.

Older outline of the same checklist (kept for reference):
**Phase 6 — go-live checklist (live store, clearchoiceproducts.com):**
1. Back up: duplicate the live theme. Note the live Unleashed integration settings (order status Paid, stock sync).
2. Shopify app: create the live app (or a second app config, `shopify.app.live.toml`) pointing at the same Render service or a second one; scopes incl. `write_app_proxy`; install on the live store; open it once in the live admin (stores the session).
3. Render: production env vars (live Unleashed API ID/key, live Shopify key/secret, `SHOPIFY_APP_URL`, `STAFF_EMAIL`, `POSTMARK_SERVER_TOKEN`, `POD_DRIVER_PIN`, optionally `FEEDBACK_EMAIL` and the `FEEDBACK_LIMIT_*` limits); run the sync cron once; check the home page counts.
4. Import companies on live (`npm run trade:candidates` → review → `import:companies` dry run → one → all). Add the "Site budgets" menu item and place the "Purchase orders" Profile block.
5. Theme (live): app embed **Trade portal** on (incl. "+ Add to list" on product cards) (check "Theme price elements" / "Theme cart price elements" selectors for this theme), **Trade price** block on the product template, **Trade order** block on the cart, **Shopping lists** block in an Apps section on the cart; account popup menus (below).
6. Tests with one friendly customer + an internal test company: prices vs Unleashed; order within budget (PO / no PO / company without POs); over budget → approve with changes / decline; emails (buyer, admin, staff, PO summary); Unleashed orders (customer, site, PO, prices, GST); **retail orders still import via the Unleashed Shopify app and trade orders are never imported twice**; stock/backorder button; mobile.
7. Go live: budgets set by staff or admins; tell trade customers (login link, how to order, PO options).

**Site managers (28 Nov): final setup.** A separate full-page extension never loaded on Shopify ("There's a problem loading this page", even a minimal test page and after waiting over an hour), so it was removed. Site managers is a view of the Site Budgets page (buttons **Site budgets | Site managers** at the top); the menu item is **"Site Budgets & Managers"**. Earlier: **Site managers (28 Nov).** A second full-page extension (`site-managers`) wouldn't load on Shopify (even a minimal test page: "There's a problem loading this page"), so Site managers is a second view of the **site-budgets** extension: buttons **Site budgets | Site managers** at the top, and the **Site Managers** menu item is a custom link to the Site budgets page's sub-path `/managers` (Shopify drops `?view=` query strings) (`extensions/site-budgets/src/Managers.jsx`), backend `/customer/team` → `app/team.server.ts`. Head-office admin only. Lists the company's contacts (you + main contact shown, locked); **Add site manager** (first/last name, email, Ordering only or Location admin, sites with search / select all shown) → attaches an existing customer or creates the contact, assigns the role on each chosen site, emails them a "you can now order" message with the login link; **Edit** replaces their sites/role; **Remove** = `companyContactRemoveFromCompany` (their login stays). Staff (`STAFF_EMAIL`) get an email for each change. Shopify limit: one company per email.

**Quotes from the cart (28 Nov).** Trade order block: **Download quote (PDF)** / **Quote lines (CSV)** for any trade buyer (admin and site managers). `POST /apps/b2b/quote` prices the cart for the buyer's site (same engine as orders), quote number `Q<yymmdd>-<6 hex>`, valid **30 days**. PDF (`app/quote-pdf.server.ts`, pdfkit, plain single-column layout so ApprovalMax Capture / OCR reads the line table): supplier Clearchoice Products Pty Ltd, ABN 64 086 032 135, 1 Hilton Avenue Sydenham NSW 2044, 02 9557 0111, service@clearchoiceproducts.com (`SUPPLIER` in `src/orders/quote.ts`); customer, site, delivery address; code, description, qty, unit, amount ex GST; subtotal / GST / total. CSV: one row per line with the quote header fields. ApprovalMax has no public API for creating POs and no PO-line CSV import; its Capture reads supplier quotes, hence the PDF. Quotes aren't stored.

**Site codes (28 Nov).** The customer's own identifier for each site (`SiteStatus.siteCode`, `app/site-codes.server.ts`, migration `20261128030000_site_code`). Set by staff (Site budgets table "Site code" column) or the head-office admin (Edit budgets), or in bulk through the budgets CSV ("Site code" column; files without the column leave codes alone, blank clears). Shown on site cards (searchable), quote PDF ("Site code: …" under Deliver to) and quote CSV, order history CSV, year report site table, budgets CSV.

**Request a new site (28 Nov).** Head-office admin: Budgets section → **Request a new site** (name, address, state, postcode, **site contact and phone (required)**, optional site code, delivery notes, monthly budget, site managers to give access). Saved as `SiteRequest` (migration `20261128040000_site_requests`), emailed to `STAFF_EMAIL` to add to the customer's Delivery tab in Unleashed (address name = requested site name), listed on the page as pending (cancellable). When the site sync (daily or "Update sites from Unleashed now") brings in a site whose name matches (`matchesRequest`: ignores case/punctuation, accepts a group's "Member - Name"), `completeSiteRequests` applies the site code, "every month" budget and site manager access, marks it done and emails the admin "Your new site is ready". The portal never creates sites itself (Unleashed is the master list).

**Theme: account popup (28 Nov, dev theme).** The header uses Shopify's `<shopify-account menu="…">` component, which shows its menu even when logged out. Header section edited: no menu when logged out; B2B customers get setting `customer_account_menu_trade` ("Trade account menu": Site Budgets, Log out `/account/logout`), retail customers `customer_account_menu_retail` ("Retail account menu": Log out). Don't put Orders/Profile in these: the component already shows them as buttons when logged in; falls back to the old `customer_account_menu`. "Customer account main menu" (account pages' left nav) keeps Site Budgets. Repeat on the live theme: create both menus, make the same header edit (one line + two schema settings), select the menus in Header → Customer account.

**Phase 4 next:**
1. You: Postmark account → add sender signature / domain **clearchoiceproducts.com**, add its DKIM and Return-Path DNS records, create a Server and copy its **Server API token**.
2. You: on Render, web service → Environment: `POSTMARK_SERVER_TOKEN` (the token) and `STAFF_EMAIL` (who gets failed orders). Blueprint → Manual Sync if the new keys don't appear. (Until the token is set, emails only go to the Render log.)
3. You: `git pull` → `npm run shopify app deploy` (cart tracker). Render redeploys the web service from main (runs the migration).
4. Test: app → **Site budgets** → Assetlink → small budget on the test buyer's site; make the test contact's company admin someone you can read (metafield `b2b.budget_admin_contact`, or use a site where the buyer isn't the admin); order within budget, then over budget → approval email → Approve → Unleashed; again → Decline.
5. Phase 5: head-office admin's own "Site budgets" page in their customer account, annual summary, per-site order history + CSV.

---

# Technical spec (v0.1)

## Pricing (R1)
Pricing order, mirroring Unleashed:
1. Customer Pricing (product or product group, with min qty and valid-from/to)
2. Quantity Prices
3. The customer's Sell Price Tier, minus the customer's Discount %
4. Default Sell Price

## Shopify data model
- **Company** = Unleashed customer. `company.externalId` = Unleashed Customer Code with spaces turned into `_` (Shopify doesn't allow spaces); the **exact** code is in company metafield `unleashed.customer_code`. Use the metafield when sending orders to Unleashed.
- **Groups** (`config/company-groups.csv`): several Unleashed customers run by one person become **one** Shopify company (`externalId` = `GROUP:<name>`, metafield `unleashed.group_members`). Each site is named "<member> - <site>" and carries its own Unleashed code in **location** metafield `unleashed.customer_code`, plus that member's payment terms. First group: **FIT Services Group** = CMMD, GRIMESQUAD PTY LTD, FIT SERVICES SYD (same admin email, payables@fitservices.com.au; Shopify allows a person to be a contact for only one company).
- **Which Unleashed customer an order goes to:** the site's `unleashed.customer_code` location metafield if present, else the company's `unleashed.customer_code`.
- **Company location** = delivery site from the customer's Unleashed Delivery tab (`externalId` = Unleashed address Guid; its own address, net terms from the Unleashed payment term).
- **Head-office admin** = Unleashed primary contact → company main contact, Location admin on every site, and company metafield `b2b.budget_admin_contact` = the contact's GID.
- **Budgets** = metaobject `site_budget` {location, year, month, amount_ex_gst}, plus a default monthly amount per location.
- Variant SKU = Unleashed Product Code.

## Components
1. **Shopify app** (Shopify CLI, React Router, TypeScript), custom distribution, hosted with Postgres.
2. **Unleashed client + sync.** HMAC-signed requests. Nightly plus on-demand sync of:
   - Products (tier prices, default sell price)
   - SellPriceTiers
   - Customers (tier, discount %)
   - ProductPrices?customerCode= for customers with special pricing
3. **Theme app extension:**
   - shows customer prices on product, collection and cart pages;
   - replaces Checkout with "Place order" for trade customers, with PO number and site.
4. **App proxy endpoints** (signed): prices, place-order, budget status.
5. **Order flow** (revised 26 Nov: trade orders go straight to Unleashed):
   1. Work out prices on the server.
   2. `draftOrderCreate` (company/location, variantId + priceOverride ex GST, PO number, net terms, tag `trade-order`). **Never completed**: it stays a draft as the Shopify-side record.
   3. Budget check: the site's month-to-date spend (Sydney calendar month) + this order's goods ex GST, compared with that month's budget.
      - Buyers see portal orders on the portal's order history page, not in their Shopify account's order list (drafts don't show there). Agreed 26 Nov.
      - **Within budget:** send the order to Unleashed (below), tag the draft `sent-to-unleashed`, store the Unleashed order number on the draft and in the app DB, email the buyer a confirmation.
      - **Over budget:** tag the draft `awaiting-approval`, lock prices, email the head-office admin. Approve → send to Unleashed. Reject → tag `rejected`, notify the buyer.
   4. **Send to Unleashed** (`POST /SalesOrders/{guid}`):
      - `Customer.CustomerCode` = company `externalId`; `CustomerRef` = PO number.
      - `DeliveryName` = company location name; delivery street/suburb/city/region/postcode/country = the location's shipping address.
      - Lines: `Product.ProductCode` = SKU, `OrderQuantity`, `UnitPrice` ex GST, `LineTotal`, `LineTax` (10% GST on taxable products).
      - `SubTotal` / `TaxTotal` / `Total` (sum of lines; Total = SubTotal + TaxTotal), `Tax`/`TaxRate`, `ExchangeRate` = 1.
      - `OrderStatus` = **Parked**; `Warehouse` = **Clearchoice Factory**; tax code **OUTPUT** ("GST on Income (10%)") at rate **0.1** (corrected 26 Nov; not G.S.T., which Unleashed uses for two different taxes, sales and purchases). Tax kept in a setting and checked against Unleashed's tax list (code or description) before sending. Delivery suburb goes in `DeliverySuburb`; `DeliveryCity` left blank.
      - `DeliveryInstruction`: the site's note in Shopify (Unleashed delivery instruction + site contacts/phones/dock notes found in the address fields during import) plus the buyer's note from the order form.
      - `Comments`: Shopify draft name, buyer name and email.
      - The app generates the order's Guid and saves it **before** posting, so a retry can never create a duplicate.
      - If Unleashed rejects or is down: the draft is tagged `unleashed-failed`, the order is retried automatically, and Clearchoice staff are emailed. The buyer still sees "order received".
6. **Customer account page "Site budgets"** (head-office admin only):
   - monthly budget per site per month;
   - annual summary;
   - per-site order history with CSV export;
   - approvals queue.
7. **App admin page** for Clearchoice staff:
   - link companies to Unleashed codes;
   - flag head-office admins;
   - sync status;
   - overrides.
8. **Transactional email** (Postmark or Resend).

## Safeguards
- Locations set to "Submit all orders as drafts for review", as a safety net if a buyer reaches native checkout.
- One-time shipping addresses turned off.
- Prices always recalculated on the server.
- Trade drafts are never completed, so the Unleashed Shopify app (set to import Paid orders only) can't import them.
- Stock: trade orders don't reduce Shopify inventory directly; Unleashed allocates the stock and its normal stock export updates Shopify.

## Phases
1. Unleashed client + pricing engine
2. Company/site import and linking
3. Price display + "Place order" (within budget). **Start with a one-off script that creates a test order for Assetlink in the Unleashed sandbox via the API**, and check customer, delivery name/address, Customer Reference and prices before building on it.
4. Budgets, approvals, emails
5. Site budgets page and reports
6. Staging tests (incl. retail orders still importing via the Unleashed Shopify app, trade orders arriving via the API, no duplicates) → production
