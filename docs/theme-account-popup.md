# Theme: account popup menus (header)

The account icon in the header opens Shopify's own customer account popup (`<shopify-account>`). Out of the box it
shows the same menu to everyone, even when logged out. This change gives:

| Who | Popup shows |
|---|---|
| Logged out | just Sign in (no menu) |
| Retail customer | Orders, Profile (built in) + **Log out** |
| Trade buyer (B2B) | Orders, Profile (built in) + **Company Management** + **Log out** |

Done on the dev theme on 28 Nov. Repeat on the live **Trade Portal Setup** theme before publishing it.

## 1. Two menus (admin → Content → Menus → Add menu)
Don't add Orders or Profile: the popup already shows them as buttons when logged in.

- **Trade account menu**
  - Company Management → link: Apps → the Company Management page (Clearchoice B2B Portal)
  - Log out → link typed in: `/account/logout`
- **Retail account menu**
  - Log out → `/account/logout`

Leave **Customer account main menu** alone (it's the left-hand menu inside the account pages).

## 2. Header code (theme → ⋯ → Edit code → `sections/header.liquid`)
Find this one line (about a third of the way down):

```liquid
          <shopify-account menu="{{ section.settings.customer_account_menu }}">
```

Replace that one line with:

```liquid
          {%- comment -%}
            Account popup menu: none when logged out; trade buyers get the trade menu (Company Management),
            retail customers the retail menu. Both menus end with a "Log out" link (/account/logout).
          {%- endcomment -%}
          {%- liquid
            assign account_menu = blank
            if customer
              if customer.b2b?
                assign account_menu = section.settings.customer_account_menu_trade | default: section.settings.customer_account_menu
              else
                assign account_menu = section.settings.customer_account_menu_retail | default: section.settings.customer_account_menu
              endif
            endif
          -%}
          <shopify-account{% if account_menu != blank %} menu="{{ account_menu }}"{% endif %}>
```

Then in the `{% schema %}` part near the bottom, find:

```json
    {
      "visible_if": "{{ section.settings.enable_customer_account_component }}",
      "type": "link_list",
      "id": "customer_account_menu",
      "label": "Customer account menu",
      "default": "customer-account-main-menu"
    },
```

and add these two directly after it (keep the comma at the end of the block above):

```json
    {
      "visible_if": "{{ section.settings.enable_customer_account_component }}",
      "type": "link_list",
      "id": "customer_account_menu_trade",
      "label": "Account menu for trade buyers",
      "info": "Shown in the account popup to B2B customers. Include Company Management and a Log out link (/account/logout)."
    },
    {
      "visible_if": "{{ section.settings.enable_customer_account_component }}",
      "type": "link_list",
      "id": "customer_account_menu_retail",
      "label": "Account menu for retail customers",
      "info": "Shown in the account popup to retail customers. Include a Log out link (/account/logout)."
    },
```

Save.

## 3. Pick the menus (theme editor → Header → Customer account)
- Account menu for trade buyers → **Trade account menu**
- Account menu for retail customers → **Retail account menu**

Save.

## Check
- Logged out: only Sign in.
- Trade buyer: Orders, Profile, Company Management, Log out.
- Retail customer: Orders, Profile, Log out.
