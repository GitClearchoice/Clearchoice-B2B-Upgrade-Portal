# Instructions for Claude

Read HANDOVER.md first; continue from "Next steps".

## Git workflow
- Commit and push to GitHub whenever a piece of work is working and the tests pass.
- Always commit and push before we stop for the day.

## Design conventions
- Buttons are capsule-shaped (fully rounded ends, like Shopify's site selector pill): `border-radius: 999px` in our CSS, emails and the approval page. Customer account pages use Shopify's `s-button`, whose shape comes from the store's checkout & accounts branding (Settings → Checkout → Customize → corner radius), so set that to fully rounded rather than restyling buttons there.
- Brand red is Pantone 192 C, `#e40046`.
