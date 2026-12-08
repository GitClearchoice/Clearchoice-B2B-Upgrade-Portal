# Theme: big labelled header icons (Sign in · Lists · Cart)

Like Bunnings: larger icons with bold words under them, and a new **Lists** icon.

| Who | Account icon | Lists icon | Cart icon |
|---|---|---|---|
| Logged out | **Sign in** (opens sign-in) | **Lists** → sign-in page | **Cart** |
| Retail customer | **Account** | **Lists** → their own lists on the cart page | **Cart** |
| Trade buyer | **Account** | **Lists** → Company Management → Shopping lists | **Cart** |

Theme: Enterprise (Clean Canvas), file `sections/header.liquid`. Done 7 Dec on a copy of the live theme (final version below; logged-out Sign in is a plain link like Lists, because Shopify's account component adds spacing that can't be styled). First make a backup: Online Store → Themes →
⋯ on the live theme → **Duplicate**.

## 1. Replace the icons (theme → ⋯ → Edit code → `sections/header.liquid`)

Find the line

```liquid
      {%- if shop.customer_accounts_enabled -%}
```

Select from that line **down to and including** the cart's closing `</a>` (the `</a>` straight after the
`cart-icon-bubble` part, just before `    </div>` and `{%- if section.settings.menu != blank -%}`), and replace
it all with the block below. (Everything else in the file stays.)

```liquid
      {%- comment -%}
        Clearchoice: big labelled icons (Sign in / Account, Lists, Cart). See docs/theme-header-icons.md.
      {%- endcomment -%}
      {%- style -%}
        .header__icons .cc-hicon { display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 4px; width: auto; height: auto; min-width: 66px; padding: 6px 8px; margin: 0 2px; border-radius: 12px; color: inherit; text-decoration: none; position: relative; }
        .header__icons .cc-hicon:hover { background: rgba(255, 255, 255, 0.14); }
        .header__icons .cc-hicon .header__icon { padding: 0; margin: 0; width: auto; height: auto; }
        .header__icons .cc-hicon svg { width: 30px; height: 30px; }
        .header__icons .cc-hicon__label { display: block; font-size: 14px; font-weight: 700; line-height: 1.1; color: inherit; white-space: nowrap; text-decoration: none; }
        .header__icons .cc-hicon .header__cart-count { background: #e40046 !important; color: #fff !important; top: 0; right: 8px; font-weight: 700; }
        @media (max-width: 767px) {
          .header__icons .cc-hicon { min-width: 46px; padding: 4px; margin: 0; }
          .header__icons .cc-hicon svg { width: 26px; height: 26px; }
          .header__icons .cc-hicon__label { font-size: 11px; }
        }
        /* Same box for all three, so icons and words line up exactly (the theme adds its own spacing) */
        .header__icons { align-items: center !important; }
        .header__icons .cc-hicon { box-sizing: border-box; height: 66px !important; justify-content: flex-start !important; padding: 6px 8px !important; margin: 0 2px !important; top: auto !important; vertical-align: top; }
        .header__icons .cc-hicon > :first-child { flex: 0 0 30px; height: 30px !important; min-height: 30px; margin: 0 !important; padding: 0 !important; position: static !important; top: auto !important; transform: none !important; }
        .header__icons .cc-hicon svg { display: block; width: 30px !important; height: 30px !important; margin: 0 !important; }
        .header__icons .cc-hicon__label { margin: 3px 0 0 !important; padding: 0 !important; position: static !important; line-height: 1.1 !important; }
        .header__icons .cc-hicon #cart-icon-bubble { display: contents; }
        @media (max-width: 767px) {
          .header__icons .cc-hicon { height: 54px !important; padding: 4px !important; margin: 0 !important; }
          .header__icons .cc-hicon > :first-child { flex-basis: 26px; height: 26px !important; min-height: 26px; }
          .header__icons .cc-hicon svg { width: 26px !important; height: 26px !important; }
        }
        /* Account (logged in): Shopify's account button (round initial) is taller than our icons and can't be
           styled inside, so pin it and the word to the same lines as Lists and Cart */
        .header__icons .cc-hicon.cc-hicon--account { position: relative !important; width: 66px; min-width: 66px; }
        .header__icons .cc-hicon.cc-hicon--account > shopify-account { position: absolute !important; top: 21px !important; left: 50% !important; transform: translate(-50%, -50%) !important; width: auto !important; height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; line-height: 0; }
        .header__icons .cc-hicon.cc-hicon--account > .cc-hicon__label { position: absolute !important; top: 42px !important; left: 0; right: 0; text-align: center; margin: 0 !important; }
        .header__icons .cc-hicon.cc-hicon--account .account-button__fallback { display: none !important; }
        @media (max-width: 767px) {
          .header__icons .cc-hicon.cc-hicon--account { width: 46px; min-width: 46px; }
          .header__icons .cc-hicon.cc-hicon--account > shopify-account { top: 17px !important; }
          .header__icons .cc-hicon.cc-hicon--account > .cc-hicon__label { top: 36px !important; }
        }
      {%- endstyle -%}

      {%- if shop.customer_accounts_enabled -%}
        {%- if customer and section.settings.enable_customer_account_component -%}
          {%- liquid
            if customer.b2b?
              assign account_menu = section.settings.customer_account_menu_trade | default: section.settings.customer_account_menu
            else
              assign account_menu = section.settings.customer_account_menu_retail | default: section.settings.customer_account_menu
            endif
          -%}
          <div class="cc-hicon cc-hicon--account">
            <shopify-account{% if account_menu != blank %} menu="{{ account_menu }}"{% endif %}>
              <div class="account-button__fallback"></div>
            </shopify-account>
            <a class="cc-hicon__label" href="{% if customer.b2b? and section.settings.lists_url != blank %}{{ section.settings.lists_url | split: '?' | first }}{% else %}{{ routes.account_url }}{% endif %}">Account</a>
          </div>
        {%- else -%}
          <a class="cc-hicon" href="{% if customer %}{{ routes.account_url }}{% else %}{{ routes.account_login_url }}{% endif %}">
            {% render 'icon-customer' %}
            <span class="cc-hicon__label">{% if customer %}Account{% else %}Sign in{% endif %}</span>
          </a>
        {%- endif -%}
      {%- endif -%}

      {%- liquid
        assign cc_lists_url = blank
        if customer
          if customer.b2b?
            assign cc_lists_url = section.settings.lists_url | default: routes.account_url
          else
            assign cc_lists_url = routes.cart_url | append: '#cc-lists'
          endif
        else
          assign cc_lists_url = routes.account_login_url
        endif
      -%}
      {%- if cc_lists_url != blank -%}
        <a class="cc-hicon" href="{{ cc_lists_url }}">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2.5" width="6" height="3" rx="1"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4.5"/></svg>
          <span class="cc-hicon__label">Lists</span>
        </a>
      {%- endif -%}

      <a class="header__icon cc-hicon{% if settings.cart_shaking and cart != empty %} header__icon--cart-shake has-motion{% endif %} relative" id="cart-icon" href="{{ routes.cart_url }}"{% if settings.cart_shaking and cart != empty %} data-shake-frequency="{{ settings.cart_shaking_frequency }}"{% endif %}{% if settings.preload_links %} data-no-instant{% endif %}>
        {%- if settings.cart_icon == 'bag' -%}
          {%- render 'icon-bag' -%}
          <span class="visually-hidden">{{ 'sections.header.bag' | t }}</span>
        {%- elsif settings.cart_icon == 'basket' -%}
          {%- render 'icon-basket' -%}
          <span class="visually-hidden">{{ 'sections.header.basket' | t }}</span>
        {%- else -%}
          {%- render 'icon-cart' -%}
          <span class="visually-hidden">{{ 'sections.header.cart' | t }}</span>
        {%- endif -%}

        <div id="cart-icon-bubble">
          {%- if cart != empty -%}
            <div class="header__cart-count absolute bg-theme-text text-theme-bg text-center">
              {%- if cart.item_count < 10000 -%}
                <span aria-hidden="true" class="header__cart-count-number">{{ cart.item_count }}</span>
              {%- endif -%}
              <span class="visually-hidden">{{ 'sections.header.cart_count' | t: count: cart.item_count }}</span>
            </div>
          {%- endif -%}
        </div>
        <span class="cc-hicon__label" aria-hidden="true">Cart</span>
      </a>
```

## 2. Add the Lists link setting (same file, `{% schema %}` near the bottom)

Find the `customer_account_menu_retail` block:

```json
    {
      "visible_if": "{{ section.settings.enable_customer_account_component }}",
      "type": "link_list",
      "id": "customer_account_menu_retail",
      "label": "Account menu for retail customers",
      "info": "Shown in the account popup to retail customers. Include a Log out link (/account/logout)."
    },
```

and add this directly after it:

```json
    {
      "type": "url",
      "id": "lists_url",
      "label": "Lists icon link for trade buyers",
      "info": "The Company Management page address with ?view=lists on the end. Logged-out visitors go to sign in; retail customers go to their own lists on the cart page."
    },
```

**Save.**

## 3. Set the link (theme editor → Header)

Customize → click the **Header** → **Lists icon link for trade buyers** →

```
https://shopify.com/70151110968/account/pages/01a229a5-0c23-7e78-99f0-612a125dae98?view=lists
```

**Save.**

## Check
- Logged out: Sign in · Lists · Cart, larger, with the words under them; Lists goes to sign in.
- Trade buyer: Account · Lists · Cart; Lists opens Company Management on Shopping lists; the word Account opens
  Company Management (Shopify always opens the account on Orders, and that can't be changed, so this is the way round
  it); cart count in red.
- Retail customer: Account · Lists · Cart; Lists opens their own lists on the cart page.
- Phone: all fit on one line (smaller words).
- If it looks wrong: Themes → your backup copy → Publish, or undo the file (Edit code → header.liquid → "Older versions").
