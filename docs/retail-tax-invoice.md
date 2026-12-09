# Retail orders: order confirmation email as a tax invoice

Retail orders are paid at Shopify checkout, so Shopify's **Order confirmation** email is the tax invoice
(trade orders don't use checkout and aren't affected). An Australian tax invoice must show: the words
"Tax Invoice", the seller's name and ABN, the date, what was sold, and the GST amount (or "total includes GST").

Shopify admin → **Settings → Notifications → Customer notifications → Order confirmation**.

## 1. Subject

Change the email subject to:

```
Tax Invoice {{ name }} – Clearchoice Products
```

## 2. Tax invoice block (Edit code)

Click **Edit code**. Find this line (near the top of the message body):

```liquid
<h2>{{ email_title }}</h2>
```

and paste the block below directly **after** it. Then **Save** and use **Send test email** to check it.

```liquid
{%- comment -%} Clearchoice: makes this email a valid Australian tax invoice. See docs/retail-tax-invoice.md {%- endcomment -%}
{%- assign cc_gst = 0 -%}
{%- for tax_line in tax_lines -%}{%- assign cc_gst = cc_gst | plus: tax_line.price -%}{%- endfor -%}
<table role="presentation" style="width:100%;border-collapse:collapse;margin:16px 0;border:1px solid #e5e5e5;border-radius:8px">
  <tr>
    <td style="padding:14px 16px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222">
      <div style="font-size:20px;font-weight:bold;color:#e40046;margin-bottom:6px">TAX INVOICE</div>
      <strong>Clearchoice Products Pty Ltd</strong><br>
      ABN 64 086 032 135<br>
      1 Hilton Avenue, Sydenham NSW 2044<br>
      <br>
      <strong>Invoice:</strong> {{ order_name }}<br>
      <strong>Date:</strong> {{ created_at | date: "%-d %B %Y" }}<br>
      {%- if billing_address.company != blank -%}<strong>Bill to:</strong> {{ billing_address.company }}<br>{%- endif -%}
      {%- if billing_address.name != blank -%}<strong>Name:</strong> {{ billing_address.name }}<br>{%- endif -%}
      <br>
      <strong>Total paid:</strong> {{ total_price | money_with_currency }}<br>
      {%- if cc_gst > 0 -%}
        <strong>Total includes GST of {{ cc_gst | money }}</strong>
      {%- else -%}
        <strong>No GST charged on this order</strong>
      {%- endif -%}
    </td>
  </tr>
</table>
```

The products, quantities and prices are already listed further down the email by Shopify's own template.

## Check

- Place a small test order (or **Send test email**): the email starts with **TAX INVOICE**, the ABN, the order
  number and date, and "Total includes GST of $…".
- The GST amount should match the "Taxes" / "Including … in taxes" line in Shopify's summary below it.
- Optional PDF for customers: install Shopify's free **Order Printer** app and use its tax invoice template,
  with the same name, ABN and address.
