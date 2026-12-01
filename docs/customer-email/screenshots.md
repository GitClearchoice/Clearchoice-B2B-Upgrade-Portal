# Screenshots for the customer launch email

Take them on the **live store** with the internal test company (**Clearchoice Test Co / ZZTEST**), not a real
customer, so no customer's names, prices or sites appear. Use **Chrome**, browser zoom **100%**, window about
1200 px wide. Crop to the part described; Windows **Snipping Tool** (Win + Shift + S) is easiest.

Until go-live, open the **Trade Portal Setup** preview first (Themes → Trade Portal Setup → ⋯ → Preview).

| # | Log in as | Page | What to show |
|---|---|---|---|
| 1 | tim@ (Ordering only) | A popular product page | "Your trade price", the ex/inc GST line and the quantity breaks, with the product photo |
| 2 | tim@ | Cart with 2–3 products | "Delivering to", the budget box, the trade lines and totals, PO field and the red **Place order** |
| 3 | tim@ | Cart → **Download quote (PDF)** | The top half of the quote PDF (header, customer, first lines) |
| 4 | tim@ | Cart → **Shopping lists** opened | One or two lists with **Add to cart**; ideally one opened to show its products |
| 5 | tim@ | Company Management → **My orders** | 2–3 orders with different statuses (e.g. Received, Dispatched, Delivered) and a "Proof of delivery" link |
| 6 | kgs@ (head-office admin) | Company Management → **Site budgets** | The Budgets section with a couple of sites, "Edit budgets" and the top buttons (Site budgets, Site managers, Orders…) |

Before taking them:
- Rename the test company and sites to something neutral if you like (e.g. "Head Office", "Warehouse").
- Clear test-only names such as "Test Ikon Test Ikon" from what's on screen, or use crops that leave them out.
- Make sure nothing shows a real customer.

## Putting them in the email

**Outlook:** open `launch-email.html` in Chrome, Ctrl+A, Ctrl+C, paste into a new Outlook email. Click each grey
"SCREENSHOT" box, delete it, and use Insert → Pictures to place the matching screenshot. Resize to the email's width
(about 580 px).

**Email marketing tool (e.g. Klaviyo, Mailchimp, Shopify Email):** upload the 6 screenshots to the tool's image
library and replace each grey placeholder with an image block; paste the text sections in order.

Also replace: `[LOGO URL]` (or insert your logo image), `[First name]`, `[the email we have for you]`,
`[admin name]`, `[Your name]`. For a mass send, use the tool's merge fields for first name and email, and drop the
admin-name line or say "your head-office admin".

## The PDF guide (portal-guide.html)

The same six screenshots also go into the customer guide. Save them in a folder **`screenshots`** next to
`portal-guide.html`, named **1.png** to **6.png** (numbers as in the table above). Then:

1. Open `portal-guide.html` in **Chrome** (the screenshots appear in place of the grey boxes).
2. **Ctrl+P** → Destination **Save as PDF**, Paper **A4**, Margins **Default**, tick **Background graphics** → **Save**.
3. Name it e.g. `Clearchoice-trade-portal-guide.pdf`. Attach it to the launch email, or put it on the website.

`Clearchoice-trade-portal-guide.pdf` in this folder is the current version without screenshots (grey boxes).
