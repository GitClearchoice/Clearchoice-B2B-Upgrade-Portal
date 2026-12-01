# Go live: clearchoiceproducts.com

The live store gets its **own copy** of everything, so the dev store (clearchoice-upgrade, Unleashed sandbox) keeps working for testing changes first:

| | Dev (testing) | Live |
|---|---|---|
| Shopify store | clearchoice-upgrade.myshopify.com | clearchoiceproducts.com (clearchoice-products-pty-limited.myshopify.com) |
| Shopify app config | `shopify.app.toml` | `shopify.app.live.toml` |
| App name / Client ID | Clearchoice B2B Portal (Dev) / `4b83…` | Clearchoice B2B Portal / `fe997c96…` |
| Render blueprint | `render.yaml` | `render.live.yaml` |
| Render web service | clearchoice-b2b | clearchoice-b2b-live |
| App address | https://clearchoice-b2b.onrender.com | https://clearchoice-b2b-live.onrender.com |
| Database | clearchoice-b2b-db | clearchoice-b2b-live-db |
| Unleashed | sandbox | **live** |
| Import settings file (your PC) | `.env` | `.env.live` |

Deploying: `npm run shopify app deploy` = dev; `npm run shopify app deploy -- --config live` = live. Render deploys both web services from GitHub `main` automatically.

**Never paste the live Unleashed key (or any secret) into a chat.** It goes into the Render dashboard and `.env.live` only.

Tick each step as you go. Steps marked **(Claude)** are mine: send me what they ask for.

---

## 1. Back up (10 min)
- [ ] Shopify admin (live) → **Online Store → Themes** → current theme **⋯ → Duplicate**. Rename the copy **"Trade portal setup"**. We set up the trade blocks on this copy and publish it only at the end, so customers see nothing until then.
- [ ] Unleashed (live) → Integrations → Shopify: note the settings (Order Status **Paid**, stock sync). They don't change: retail orders keep flowing exactly as now.

## 2. Create the live Shopify app (10 min, on your PC)
- [ ] In the project folder: `git pull`
- [ ] `npm run shopify app config link`
  - "Create this project as a new app?" → **Yes**
  - App name: **Clearchoice B2B Portal**
  - Configuration file name: **live**

  This creates `shopify.app.live.toml`.
- [x] Client ID sent: `fe997c96c19e2549d9d1bd7073d84866`. **(Claude)** filled in `shopify.app.live.toml` (29 Nov).
- [ ] Your copy of `shopify.app.live.toml` is in the way of the finished one: delete it (`Remove-Item shopify.app.live.toml`), then `git pull`.
- [ ] Make dev the CLI's default again: `npm run shopify app config use shopify.app.toml`. Don't deploy live until step 4.

## 3. Render: the live service (20 min)
- [x] Render dashboard → **New → Blueprint** → choose the GitHub repo → **Blueprint file path: `render.live.yaml`** → Apply.
- [x] Fill in the values it asks for:
  - `UNLEASHED_API_ID`, `UNLEASHED_API_KEY`: **live** Unleashed (Integration → Unleashed API Access). Asked twice: web service and sync job.
  - `SHOPIFY_API_KEY`: the live app's Client ID. `SHOPIFY_API_SECRET`: its Client secret (Dev Dashboard → the live app → Settings).
  - `SHOPIFY_APP_URL`: `https://clearchoice-b2b-live.onrender.com`
  - `POSTMARK_SERVER_TOKEN`: the same token as dev. `STAFF_EMAIL`: who gets staff emails.
  - `POD_DRIVER_PIN`: a new PIN for the drivers (different from the dev one).
  - Optional: `FEEDBACK_EMAIL`, `FEEDBACK_LIMIT_*`, `ORDER_STATUS_EVERY_HOURS`.
  - `COMPANY_MANAGEMENT_URL`: the Company Management page's address in customer accounts (open it as a trade buyer and copy the address bar), so "Add your PO number" in order emails opens My orders. Live (1 Dec): set to https://shopify.com/70151110968/account/pages/01a229a5-0c23-7e78-99f0-612a125dae98 (part before the ?), confirmed: the email button opens My orders.
- [x] When the web service is up, check its address at the top of its page. **If it isn't exactly `https://clearchoice-b2b-live.onrender.com`, tell me (Claude)**: the account pages and app config need the real one.
- [x] Check the warehouse: Render → clearchoice-b2b-live → Environment → `UNLEASHED_WAREHOUSE` must match the warehouse name in live Unleashed exactly (now: "Clearchoice Factory").
- [x] **clearchoice-b2b-live-sync** (cron job) → **Trigger Run**. It loads live products, prices and customers (takes a few minutes).
  Done 30 Nov: https://clearchoice-b2b-live.onrender.com; first sync 9,025 products, 2,839 customers, 4,323 customer price lines, 10 quantity prices.

## 4. Deploy and install the live app (15 min)
- [x] On your PC: `npm run shopify app deploy -- --config live` → **Yes** to release.
- [x] Dev Dashboard (dev.shopify.com, logged in as the store owner) → the live app → **Install app** → choose the **clearchoiceproducts** store → approve the access it asks for.
  If you see a **Distribution** step instead: choose **Custom distribution**, enter `clearchoice-products-pty-limited.myshopify.com`, copy the install link and open it while logged in to the live admin.
- [x] Live admin → **Apps → Clearchoice B2B Portal**: the home page should show the sync counts (products, customers, prices). Click **Send test email**.
  Done 30 Nov: live app version 3 active, installed on Clearchoice Products, home page shows the live sync counts.

## 5. Import the trade customers (1–2 hours incl. review)
- [x] Make `.env.live` on your PC: copy `.env`, then change
  - `UNLEASHED_API_ID` / `UNLEASHED_API_KEY` → **live**
  - `SHOPIFY_SHOP=clearchoice-products-pty-limited.myshopify.com`
  - `SHOPIFY_CLIENT_ID` / `SHOPIFY_CLIENT_SECRET` → the **live** app's
  - (the live list file `data/live-trade-customers.csv` is set automatically by `config/live.env`)
- [ ] `npm run trade:candidates:live` → open `data/live-trade-customers.csv` in Excel, set Include **Y/N**, save as CSV.
- [x] `npm run import:companies:live -- --only "ASSETLINKSERVICESPTYLTD"` (dry run) → check the output.
- [x] Same with `--apply` for that one company → check it in the live admin (**Customers → Companies**): sites, payment terms, contacts. **If Shopify refuses to create the company, stop and tell me** (that would be a plan restriction on the live store).
- [x] (first group, 30 Nov) `npm run import:companies:live -- --apply` for everyone. Then `data/skipped-sites.csv` lists sites to fix in Unleashed (re-running adds the fixed ones).
  30 Nov: Assetlink (ASSETLINKSERVICESPTYLTD) imported on live and checked: 153 sites, admin payables@assetlink.com.au, Net 30. Live accepts B2B companies (no plan restriction). The first live list was altered when re-saved in Excel (codes and dates): re-create it with `npm run trade:candidates:live`, change **only** the Include column, save as **CSV UTF-8**. Read-only check of a code: `npm run find:customer:live -- "name"`.

  30 Nov: first group of **14 critical customers** live (13 created + Assetlink): Aster Services, Serco, Assetlink, Landon, Solo Cleaning, Cleanspace Labour, Facility Master, FIT Services Group (CMMD + Grimesquad + FIT Services Syd), Civil Cleaning, Global Hospitality Solutions, ICM, Deluxe Cleaning, Ikon Cleaning, BIC Services. 977 sites skipped for incomplete Unleashed addresses (`data/live-skipped-sites.csv`). Later: mark more rows Y in the same `data/live-trade-customers.csv` and re-run (existing companies are left alone); HealthShare NSW and Ecomist groups not included yet.

## 6. Theme, on the "Trade portal setup" copy (45 min)
Theme editor on the **copy** (not the published theme):
- [x] **App embeds → Trade portal**: on. Check the "Theme price elements" and "Theme cart price elements" boxes hide this theme's prices (compare with the dev theme if unsure).
- [x] **Products → Default product**: add the **Trade price** block under the price.
- [x] **Cart**: add the **Trade order** block; then **Add section → Apps → Shopping lists** (its own section, below the cart).
- [x] Header account popup: same edit as on the dev theme, step by step in **`docs/theme-account-popup.md`** (two menus, one header code change, pick the menus in Header → Customer account).
- [ ] Save. Use **Preview** while logged in as a test trade buyer to check product prices, cart, quote, shopping lists.
  30 Nov: done on Trade Portal Setup (embed, Trade price, Trade order, Shopping lists section, account popup menus "Trade Account Menu" / "Retail Account Menu"). SparkLayer Wholesale (another wholesale app) wasn't used on the live theme and has been uninstalled, so nothing else changes trade prices. Preview as a test trade buyer (contact on Assetlink, private window) passed 30 Nov: trade prices and + Add to list on products and cards, empty cart shows Delivering to + Shopping lists (the Shopping lists block must be inside the separate **Apps** section), cart with a product shows the trade order table and working quote PDF/CSV.

## 7. Customer accounts (live) (15 min)
- [x] Checkout & accounts: a **copy** of the active configuration ("Copy of Clearchoice Products…", Draft) has the **Purchase orders** block on Profile; **publish that copy on go-live day**. Corner radius isn't offered on the live store's plan (Grow), so Shopify's own buttons on Company Management keep standard corners; everything we style stays capsule-shaped.
- [x] **Content → Menus → Customer account main menu** → **Company Management** (link: Site budgets).
- [x] Customer account **Profile**: **Purchase orders** block (on the configuration copy, see above).
  1 Dec: **Company Management needed adding as a page in the configuration**: Settings → Checkout → active configuration → Edit → **Apps** icon (top-left, grid) → Clearchoice B2B Portal → **Site budgets → Add** → Save. A menu link alone shows "There's a problem loading this page" (Shopify doesn't serve the page). The configuration copy (Purchase orders block + Site budgets page) is now the **published** one; it only affects logged-in trade customers.
  1 Dec: Customer account main menu item **Order History renamed "Online Shop Orders"** (Shopify's normal orders, needed by retail; trade orders are under Company Management → My orders). Mention this in the go-live message to trade customers.
  1 Dec: **Dashboard removed** from the Customer account main menu (shared by retail and trade; it now has Profile Settings, Online Shop Orders, Company Management).

## 8. Test before anyone else sees it (1–2 hours)
**Internal test company**, so test orders and emails never reach a real customer:
1. Live Unleashed: create a customer, e.g. code **ZZTEST**, name "Clearchoice Test Co", **Email = one of your own addresses** (this becomes the head-office admin), a sell price tier, payment terms, and 2–3 delivery addresses (complete: street, suburb, state, postcode) on the Delivery tab.
2. `npm run import:companies:live -- --only "ZZTEST"` (dry run) → then with `--apply`.
3. Move the preview test login from Assetlink to the test company (a person can belong to one company only): Assetlink → remove the contact; Clearchoice Test Co → add it, Ordering only, on 1–2 sites.
4. Orders from the test company go to live Unleashed as **Parked** sales orders under ZZTEST: delete them in Unleashed after testing.
Then one friendly customer, once the internal tests pass.
- [ ] Prices match live Unleashed for a few products (tier, quantity break, customer price).
- [ ] Order within budget: with a PO; without a PO ("PO REQUIRED"); company that doesn't use POs.
- [ ] Order over budget → approval email → approve with a change; another → decline.
- [ ] Emails: buyer, admin, staff, daily PO summary.
- [ ] In live Unleashed: customer, delivery site, PO (Customer Reference), prices, GST, warehouse.
- [ ] **A retail order still imports through the Unleashed Shopify app, and no trade order is imported twice.**
- [ ] Company Management: budgets, site managers, request a site, shopping lists, orders (status updates), feedback.
- [ ] POD: a driver phone on `https://clearchoice-b2b-live.onrender.com/pod` (live PIN) → a test delivery → email + "Delivered" in My orders.
- [ ] Phone check of all of the above.
  1 Dec: internal test company **ZZTEST** (Clearchoice Test Co, 10% discount, admin kgs@) imported; test login tim@ (Ordering only) moved from Assetlink. First test order within budget with PO TEST-001: placed and in live Unleashed as Parked under ZZTEST; shopping list created as an Ordering-only user. Request a new site tested (request email, site added in Unleashed, Update sites now, site-ready email).
  1 Dec: no-PO order (PO REQUIRED) ✓; Add PO number later (My orders + email button, staff email, PO summary keeps it until Unleashed has it) ✓; over budget → approval email to kgs@ → approved with a change and PO added ✓.
  1 Dec: decline ✓ (email to buyer). Staff emails go to STAFF_EMAIL = service@clearchoiceproducts.com on live (the sender address): change it in Render if another inbox is the one the team watches.
  1 Dec: "We don't use purchase orders" ✓ (NO PO REQUIRED – name).
  1 Dec: POD on live ✓ (Parked portal order found by Guid, email sent, My orders shows Delivered). Drivers must use **clearchoice-b2b-live.onrender.com/pod** (the dev page now says TEST SYSTEM / POD TEST). Retail order check ✓ (imports via the Unleashed Shopify app as before; no trade order imported twice). Step 8 complete; delete the ZZTEST test orders in Unleashed.

## 9. Go live
Rollback if needed: Themes → publish the previous live theme again (trade buyers then see the old site; trade data stays). The checkout & accounts configuration with the portal is already published (1 Dec) and only shows to logged-in trade customers.
- [x] Publish the **"Trade portal setup"** theme. (1 Dec 2026: published; the portal is live. Go-live checks passed: retail logged out normal, trade buyer sees trade prices / Place order / no Checkout / Company Management, mobile OK.)
- [ ] Budgets: set by staff (app → Site budgets) or by each head-office admin.
- [ ] Tell trade customers: login link, how to order, PO options, Company Management.
- [ ] Drivers: send the POD link and PIN; they add it to their home screen (van icon "POD").
- [ ] Watch the first day: app home page, Render logs (clearchoice-b2b-live), Unleashed orders.
