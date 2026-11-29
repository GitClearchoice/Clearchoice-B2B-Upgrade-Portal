// Clearchoice trade portal: trade prices on product and cart pages, and "Place order".
// Prices always come from the app (/apps/b2b/prices); the order is priced again on the server.
(function () {
  if (window.__ccTradePortal) return;
  window.__ccTradePortal = true;

  var GST = 0.1;
  var money = function (n) {
    return "$" + Number(n).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var newKey = function () {
    return window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  };

  // Read a JSON response; if the app or Shopify sent back a page instead (error, 404), say so plainly.
  function readJson(r) {
    return r.text().then(function (text) {
      try {
        return JSON.parse(text);
      } catch (e) {
        console.error("Clearchoice trade portal: expected JSON from " + r.url + " (HTTP " + r.status + "), got:", text.slice(0, 500));
        throw new Error("Prices unavailable (HTTP " + r.status + "). Please try again shortly.");
      }
    });
  }

  function fetchPrices(proxy, location, lines, withBreaks) {
    var q = lines.map(function (l) { return encodeURIComponent(l.sku) + ":" + l.quantity; }).join(",");
    var url = proxy + "/prices?lines=" + q + (location ? "&location=" + encodeURIComponent(location) : "") + (withBreaks ? "&breaks=1" : "");
    return fetch(url, { headers: { Accept: "application/json" }, credentials: "same-origin" }).then(function (r) {
      return readJson(r).then(function (body) {
        if (!r.ok) throw new Error(body.error || "Prices unavailable");
        return body;
      });
    });
  }

  // "Buy 10+  $32.50 ea" lines for a product's quantity breaks; the one that applies is highlighted.
  function breaksHtml(breaks, qty) {
    if (!breaks || !breaks.length) return "";
    var active = null;
    breaks.forEach(function (b) { if (qty >= b.minQty) active = b; });
    return "<ul class='cc-qty-breaks'>" + breaks.map(function (b) {
      return "<li" + (b === active ? " class='is-active'" : "") + ">Buy " + b.minQty + "+ <span>" + money(b.unitExGst) + " ea</span></li>";
    }).join("") + "</ul>";
  }

  // ---------- Cart change detection ----------
  // Themes update the cart with AJAX (/cart/change, /cart/update, /cart/add…) and many don't fire
  // any event. Watch those requests and tell the Trade order block to re-price.
  var CART_WRITE = /\/cart\/(add|change|update|clear)(\.js)?(\?|$)/;
  function cartChanged() {
    document.dispatchEvent(new CustomEvent("cc:cart-changed"));
  }
  function isCartWrite(url) {
    try { return CART_WRITE.test(new URL(url, window.location.href).pathname); } catch (e) { return false; }
  }
  if (window.fetch) {
    var origFetch = window.fetch;
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : (input && input.url) || "";
      var p = origFetch.apply(this, arguments);
      if (isCartWrite(url)) p.then(function () { setTimeout(cartChanged, 0); }, function () {});
      return p;
    };
  }
  if (window.XMLHttpRequest) {
    var origOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      if (isCartWrite(url)) this.addEventListener("loadend", function () { setTimeout(cartChanged, 0); });
      return origOpen.apply(this, arguments);
    };
  }

  // ---------- Product page ----------
  function initProductPrice(el) {
    var variants = [];
    try { variants = JSON.parse(el.querySelector("[data-cc-variants]").textContent); } catch (e) {}
    var out = el.querySelector("[data-cc-value]");
    var proxy = el.dataset.proxy;
    var location = el.dataset.location;
    var cache = {};
    var timer;

    function form() {
      return document.querySelector('form[action*="/cart/add"]');
    }
    function currentVariantId() {
      var f = form();
      var input = f && f.querySelector('[name="id"]');
      var fromUrl = new URLSearchParams(location_search()).get("variant");
      return String((input && input.value) || fromUrl || el.dataset.defaultVariant);
    }
    function location_search() { return window.location.search; }
    function currentQty() {
      var f = form();
      var input = (f && f.querySelector('[name="quantity"]')) || document.querySelector('input[name="quantity"]');
      var n = parseInt(input && input.value, 10);
      return n > 0 ? n : 1;
    }

    function render() {
      var id = currentVariantId();
      var v = variants.find(function (x) { return String(x.id) === id; }) || variants[0];
      if (!v || !v.sku) { out.textContent = "Contact us for pricing"; return; }
      var qty = currentQty();
      var key = v.sku + ":" + qty;
      var show = function (body) {
        var line = body.lines && body.lines[0];
        if (!line) {
          out.textContent = (body.errors && body.errors[0] && body.errors[0].error) || "Contact us for pricing";
          return;
        }
        out.innerHTML = money(line.unitExGst) + " <small>" + esc("ex GST") + " (" + money(line.unitIncGst) + " inc GST)" +
          (qty > 1 ? " each" : "") + "</small>" + breaksHtml(line.breaks, qty);
      };
      if (cache[key]) return show(cache[key]);
      out.textContent = "…";
      fetchPrices(proxy, location, [{ sku: v.sku, quantity: qty }], true)
        .then(function (body) { cache[key] = body; if (key === v.sku + ":" + currentQty()) show(body); })
        .catch(function (e) { out.textContent = e.message; });
    }
    var schedule = function () { clearTimeout(timer); timer = setTimeout(render, 250); };
    document.addEventListener("change", schedule);
    document.addEventListener("input", function (e) { if (e.target && e.target.name === "quantity") schedule(); });
    document.addEventListener("click", function (e) { if (e.target.closest && e.target.closest(".quantity__button, [name='plus'], [name='minus']")) schedule(); });
    window.addEventListener("popstate", schedule);
    render();

    var listBtn = el.querySelector("[data-cc-list-add]");
    if (listBtn) {
      listBtn.addEventListener("click", function (e) {
        e.preventDefault();
        openListPicker({
          proxy: proxy,
          location: location,
          choices: variants.map(function (v) { return { variantId: String(v.id), sku: v.sku, title: variantName(el.dataset.productTitle || "", v.title) }; }),
          selected: currentVariantId(),
          quantity: currentQty(),
        });
      });
    }
  }

  // ---------- Cart page: trade order ----------
  function initTradeOrder(el) {
    var proxy = el.dataset.proxy;
    var location = el.dataset.location;
    var poRequired = el.dataset.poRequired === "true";
    var linesEl = el.querySelector("[data-cc-lines]");
    var formEl = el.querySelector("[data-cc-form]");
    var errEl = el.querySelector("[data-cc-error]");
    var submitEl = el.querySelector("[data-cc-submit]");
    var poEl = el.querySelector("[data-cc-po]");
    var noPoEl = el.querySelector("[data-cc-no-po]");
    var poLabelEl = el.querySelector("[data-cc-po-label]");
    var poHelpEl = el.querySelector("[data-cc-po-help]");
    var poRequiredMark = poRequired ? " *" : "";
    // No PO yet: the buyer enters their first and last name instead, and the order goes to Clearchoice
    // with Customer Reference "PO REQUIRED - <name>" so staff know to request the PO.
    if (noPoEl) {
      noPoEl.addEventListener("change", function () {
        var on = noPoEl.checked;
        poLabelEl.textContent = (on ? "Your first and last name" : "PO number") + poRequiredMark;
        if (poHelpEl) poHelpEl.hidden = !on;
        poEl.value = on ? (el.dataset.buyerName || "") : "";
        poEl.placeholder = on ? "First and last name" : "";
        poEl.focus();
      });
    }
    // "We don't use purchase orders": saved on the company (all buyers, all orders) until unticked.
    var companyNoPoEl = el.querySelector("[data-cc-company-no-po]");
    if (companyNoPoEl) {
      companyNoPoEl.addEventListener("change", function () {
        var on = companyNoPoEl.checked;
        companyNoPoEl.disabled = true;
        showError("");
        fetch(proxy + "/settings/po", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ notRequired: on }),
        })
          .then(function (r) { return readJson(r).then(function (b) { if (!r.ok || !b.ok) throw new Error(b.error || "The setting couldn't be saved."); }); })
          .then(function () { window.location.reload(); })
          .catch(function (e) { companyNoPoEl.checked = !on; companyNoPoEl.disabled = false; showError(e.message); });
      });
    }

    function poValue() {
      var v = poEl.value.trim();
      if (noPoEl && noPoEl.checked) return v ? ("PO REQUIRED - " + v).slice(0, 100) : "";
      return v;
    }
    var budgetEl = el.querySelector("[data-cc-budget]");
    var buttonLabel = "Place order";
    var budget = null; // this month's site budget from the app, or null
    var noteEl = el.querySelector("[data-cc-note]");
    var doneEl = el.querySelector("[data-cc-done]");
    var requestKey = newKey();
    var cartItems = [];
    var cartSig = "";
    var sigOf = function (items) {
      return items.map(function (i) { return i.variant_id + "x" + i.quantity; }).join(",");
    };
    var priced = false;
    var busy = false;

    function showError(msg) {
      errEl.textContent = msg || "";
      errEl.hidden = !msg;
    }

    function load() {
      priced = false;
      submitEl.disabled = true;
      return fetch("/cart.js", { headers: { Accept: "application/json" }, credentials: "same-origin" })
        .then(function (r) { return r.json(); })
        .then(function (cart) {
          cartItems = cart.items || [];
          cartSig = sigOf(cartItems);
          if (!cartItems.length) {
            linesEl.innerHTML = "<p>Your cart is empty.</p>";
            return;
          }
          var noSku = cartItems.filter(function (i) { return !i.sku; });
          var bySku = {};
          cartItems.forEach(function (i) { if (i.sku) bySku[i.sku] = (bySku[i.sku] || 0) + i.quantity; });
          var req = Object.keys(bySku).map(function (s) { return { sku: s, quantity: bySku[s] }; });
          return Promise.all([
            req.length ? fetchPrices(proxy, location, req, true) : Promise.resolve({ lines: [], errors: [] }),
            fetchBudget(),
          ]).then(function (res) {
            var body = res[0];
            var shownInTheme = showThemeBreaks(body);
            renderLines(body, noSku, shownInTheme);
            renderBudget(goodsOf(body));
            priced = !noSku.length && !(body.errors && body.errors.length) && body.lines.length > 0;
            submitEl.disabled = !priced;
          });
        })
        .catch(function (e) {
          linesEl.innerHTML = "<p class='cc-trade-order__line-error'>" + esc(e.message) + "</p>";
        });
    }

    function fetchBudget() {
      if (!budgetEl) return Promise.resolve(null);
      return fetch(proxy + "/budget" + (location ? "?location=" + encodeURIComponent(location) : ""), { headers: { Accept: "application/json" }, credentials: "same-origin" })
        .then(readJson)
        .then(function (b) {
          // The head-office admin gets the "We don't use purchase orders" tick box.
          if (b && b.isAdmin) {
            var wrap = el.querySelector("[data-cc-company-no-po-wrap]");
            var note = el.querySelector("[data-cc-company-no-po-note]");
            if (wrap) wrap.hidden = false;
            if (note) note.hidden = true;
          }
          budget = b && b.trade && b.budget != null ? b : null;
          return budget;
        })
        .catch(function () { budget = null; return null; }); // the server checks the budget anyway
    }

    function goodsOf(body) {
      var price = {};
      (body.lines || []).forEach(function (l) { price[l.sku] = l; });
      var sub = 0;
      cartItems.forEach(function (i) { var p = price[i.sku]; if (p) sub += Math.round(p.unitExGst * i.quantity * 100) / 100; });
      return Math.round(sub * 100) / 100;
    }

    // Budget tracker under the delivery site: budget, ordered so far, this order, remaining.
    function renderBudget(orderExGst) {
      buttonLabel = "Place order";
      if (!budgetEl) return;
      if (!budget) { budgetEl.hidden = true; budgetEl.innerHTML = ""; submitEl.textContent = buttonLabel; return; }
      var after = Math.round((budget.committed + orderExGst) * 100) / 100;
      var left = Math.round((budget.budget - after) * 100) / 100;
      var over = left < 0;
      var pct = budget.budget > 0 ? Math.min(100, Math.round(after / budget.budget * 100)) : 100;
      budgetEl.hidden = false;
      budgetEl.classList.toggle("is-over", over);
      budgetEl.innerHTML =
        "<div class='cc-budget__title'>" + esc(budget.monthLabel) + " budget for this site</div>" +
        "<div class='cc-budget__bar'><span style='width:" + pct + "%'></span></div>" +
        "<dl class='cc-budget__rows'>" +
        "<dt>Monthly budget</dt><dd>" + money(budget.budget) + "</dd>" +
        "<dt>Already ordered this month</dt><dd>" + money(budget.committed) + "</dd>" +
        "<dt>This order</dt><dd>" + money(orderExGst) + "</dd>" +
        "<dt>" + (over ? "Over budget by" : "Remaining after this order") + "</dt><dd><strong>" + money(Math.abs(left)) + "</strong></dd>" +
        "</dl>" +
        (budget.awaitingApproval > 0 ? "<p class='cc-budget__note'>Also waiting for approval this month: " + money(budget.awaitingApproval) + "</p>" : "") +
        (over ? "<p class='cc-budget__warn'>This order would take the site over its budget, so it will be sent to your head-office admin for approval before it goes to Clearchoice.</p>" : "") +
        "<p class='cc-budget__note'>Goods only, ex GST and freight.</p>";
      buttonLabel = over ? "Send for approval" : "Place order";
      if (!busy) submitEl.textContent = buttonLabel;
    }

    // Put the breaks on their own line under the quantity box. Themes often put the quantity box in a
    // row with other things (remove button, price); inserting into that row would squeeze the list
    // into a narrow column, so step out of horizontal flex rows (up to 3 levels) and span grid rows.
    function placeBelow(anchor, list) {
      var target = anchor;
      for (var i = 0; i < 3 && target.parentElement; i++) {
        var cs = window.getComputedStyle(target.parentElement);
        var rowFlex = /flex/.test(cs.display) && !/column/.test(cs.flexDirection);
        if (!rowFlex) break;
        target = target.parentElement;
      }
      target.insertAdjacentElement("afterend", list);
      var ps = list.parentElement && window.getComputedStyle(list.parentElement);
      if (ps && /grid/.test(ps.display)) list.style.gridColumn = "1 / -1";
      if (ps && /flex/.test(ps.display) && !/column/.test(ps.flexDirection)) { list.style.flexBasis = "100%"; list.style.width = "100%"; }
    }

    // Quantity breaks under each quantity box in the theme's cart. Returns false if the theme's
    // quantity boxes can't be matched to cart lines (then they're shown in the trade table instead).
    function showThemeBreaks(body) {
      document.querySelectorAll(".cc-qty-breaks--theme").forEach(function (n) { n.remove(); });
      var price = {};
      (body.lines || []).forEach(function (l) { price[l.sku] = l; });
      if (!(body.lines || []).some(function (l) { return l.breaks && l.breaks.length; })) return true;
      var inputs = Array.prototype.filter.call(
        document.querySelectorAll('input[name="updates[]"], input[name^="updates["], input[data-quantity-variant-id], cart-items input[name="quantity"], cart-drawer-items input[name="quantity"]'),
        function (i) { return !el.contains(i); }
      );
      var matched = 0;
      inputs.forEach(function (input, idx) {
        var name = input.getAttribute("name") || "";
        var m = name.match(/^updates\[(.+)\]$/);
        var vid = input.getAttribute("data-quantity-variant-id");
        var item = vid ? cartItems.filter(function (i) { return String(i.variant_id) === vid; })[0]
          : m ? cartItems.filter(function (i) { return i.key === m[1] || String(i.variant_id) === m[1]; })[0]
          : inputs.length === cartItems.length ? cartItems[idx] : null;
        if (!item) return;
        matched++;
        var p = price[item.sku];
        var html = p && breaksHtml(p.breaks, item.quantity);
        if (!html) return;
        var box = document.createElement("div");
        box.innerHTML = html;
        var list = box.firstChild;
        list.classList.add("cc-qty-breaks--theme");
        var anchor = input.closest("quantity-input, .quantity, .qty, .quantity-selector, .cart-item__quantity-wrapper") || input;
        placeBelow(anchor, list);
      });
      return matched > 0;
    }

    function renderLines(body, noSku, breaksShownInTheme) {
      var price = {};
      (body.lines || []).forEach(function (l) { price[l.sku] = l; });
      var lineErr = {};
      (body.errors || []).forEach(function (e) { lineErr[e.sku] = e.error; });
      var sub = 0, gst = 0;
      var rows = cartItems.map(function (i) {
        var p = price[i.sku];
        var err = !i.sku ? "Can't be ordered online (no product code)" : lineErr[i.sku];
        var lineEx = p ? Math.round(p.unitExGst * i.quantity * 100) / 100 : 0;
        if (p) {
          sub += lineEx;
          if (p.unitIncGst > p.unitExGst) gst += Math.round(lineEx * GST * 100) / 100;
        }
        return "<tr><td>" + esc(i.product_title) + (i.variant_title ? " – " + esc(i.variant_title) : "") +
          "<br><small>" + esc(i.sku || "") + "</small>" +
          (!breaksShownInTheme && p ? breaksHtml(p.breaks, i.quantity) : "") +
          (err ? "<div class='cc-trade-order__line-error'>" + esc(err) + "</div>" : "") +
          "</td><td class='num' data-label='Qty'>" + i.quantity + "</td><td class='num' data-label='Each'>" + (p ? money(p.unitExGst) : "–") +
          "</td><td class='num' data-label='Total'>" + (p ? money(lineEx) : "–") + "</td></tr>";
      }).join("");
      sub = Math.round(sub * 100) / 100;
      gst = Math.round(gst * 100) / 100;
      linesEl.innerHTML =
        "<table class='cc-lines-table'><thead><tr><th>Product</th><th class='num'>Qty</th><th class='num'>Unit ex GST</th><th class='num'>Total ex GST</th></tr></thead>" +
        "<tbody>" + rows + "</tbody><tfoot>" +
        "<tr><td colspan='3' class='num'>Subtotal ex GST</td><td class='num'>" + money(sub) + "</td></tr>" +
        "<tr><td colspan='3' class='num'>GST</td><td class='num'>" + money(gst) + "</td></tr>" +
        "<tr><td colspan='3' class='num'>Total inc GST</td><td class='num'>" + money(sub + gst) + "</td></tr>" +
        "</tfoot></table>" +
        (noSku.length || (body.errors && body.errors.length) ? "<p class='cc-trade-order__line-error'>Remove the items marked above to place your order.</p>" : "");
    }

    // "Download quote": the app prices the cart for this site and sends back a PDF or CSV (valid 30 days).
    el.querySelectorAll("[data-cc-quote-format]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        if (!cartItems.length) return showError("Your cart is empty.");
        var format = btn.getAttribute("data-cc-quote-format");
        var label = btn.textContent;
        btn.disabled = true;
        btn.textContent = "Preparing…";
        showError("");
        fetch(proxy + "/quote", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", Accept: format === "csv" ? "text/csv" : "application/pdf" },
          body: JSON.stringify({
            location: location,
            format: format,
            lines: cartItems.map(function (i) { return { variantId: String(i.variant_id), quantity: i.quantity }; }),
          }),
        })
          .then(function (r) {
            var type = r.headers.get("content-type") || "";
            if (!r.ok || type.indexOf("json") !== -1) {
              return r.json().catch(function () { return {}; }).then(function (b) { throw new Error(b.error || "The quote couldn't be made."); });
            }
            var name = ((r.headers.get("content-disposition") || "").match(/filename="([^"]+)"/) || [])[1] || ("Clearchoice-quote." + format);
            return r.blob().then(function (blob) {
              var a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = name;
              document.body.appendChild(a);
              a.click();
              setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
            });
          })
          .catch(function (err) { showError(err.message); })
          .finally(function () { btn.disabled = false; btn.textContent = label; });
      });
    });

    // Enter in the PO field places the order (and must not submit the theme's cart form).
    poEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); submit(); }
    });
    submitEl.addEventListener("click", function (e) {
      e.preventDefault();
      submit();
    });

    function submit() {
      if (busy || !priced) return;
      var po = poValue();
      if (noPoEl && noPoEl.checked && !poEl.value.trim()) { showError("Please enter your first and last name so we can request the PO."); poEl.focus(); return; }
      if (poRequired && !po) { showError("Please enter a PO number, or tick \"I don't have a PO number yet\"."); poEl.focus(); return; }
      showError("");
      busy = true;
      submitEl.disabled = true;
      submitEl.textContent = "Placing order…";
      // The cart may have changed since it was priced (edited in another tab or by the theme).
      fetch("/cart.js", { headers: { Accept: "application/json" }, credentials: "same-origin" })
        .then(function (r) { return r.json(); })
        .then(function (cart) {
          if (sigOf(cart.items || []) !== cartSig) {
            var err = new Error("Your cart changed. Please check the updated prices and place your order again.");
            err.cartChanged = true;
            throw err;
          }
          return fetch(proxy + "/orders", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              requestKey: requestKey,
              location: location,
              poNumber: po,
              note: noteEl.value.trim(),
              lines: cartItems.map(function (i) { return { variantId: String(i.variant_id), quantity: i.quantity }; }),
            }),
          });
        })
        .then(function (r) { return readJson(r).then(function (b) { return { ok: r.ok, body: b }; }); })
        .then(function (res) {
          if (!res.ok || !res.body.ok) throw new Error(res.body.error || "Your order couldn't be placed.");
          formEl.hidden = true;
          linesEl.hidden = true;
          doneEl.hidden = false;
          if (budgetEl) budgetEl.hidden = true;
          var ref = "Reference " + esc(res.body.reference || "") + (po ? ", PO " + esc(po) : "") +
            ", delivering to " + esc(res.body.site) + ". Goods total " + money(res.body.goodsExGst) + " ex GST.";
          doneEl.innerHTML = res.body.status === "awaiting-approval"
            ? "<h3>Your order has been sent for approval.</h3><p>It's over the site's monthly budget, so it has gone to " +
              esc(res.body.approverName || "your head-office admin") + " to approve. We'll email you when it's approved or declined.</p><p>" + ref + "</p>"
            : "<h3>Thank you, your order has been received.</h3><p>" + ref + " A confirmation has been emailed to you.</p>";
          requestKey = newKey();
          return fetch("/cart/clear.js", { method: "POST", credentials: "same-origin", headers: { Accept: "application/json" } });
        })
        .catch(function (err) {
          // Keep the same requestKey: a retry of this submission can't create a second order.
          showError(err.message);
          if (err.cartChanged) { requestKey = newKey(); load(); } else submitEl.disabled = false;
        })
        .finally(function () {
          busy = false;
          submitEl.textContent = buttonLabel;
        });
    }

    // Themes update the cart with AJAX; re-price when the cart changes (once the order is placed, stop).
    var reloadTimer;
    var reload = function () {
      if (!doneEl.hidden || busy) return;
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(load, 300);
    };
    document.addEventListener("cc:cart-changed", reload);
    document.addEventListener("cart:updated", reload);
    document.addEventListener("cart:refresh", reload);
    // Cart edited in another tab.
    document.addEventListener("visibilitychange", function () { if (!document.hidden) reload(); });
    // Safety net for themes that change the cart some other way: after any click or change on the
    // page, and every few seconds while the tab is visible, compare the cart with what was priced.
    var checking = false;
    function checkCart() {
      if (checking || busy || !doneEl.hidden || document.hidden) return;
      checking = true;
      fetch("/cart.js", { headers: { Accept: "application/json" }, credentials: "same-origin" })
        .then(function (r) { return r.json(); })
        .then(function (cart) { if (sigOf(cart.items || []) !== cartSig) reload(); })
        .catch(function () {})
        .finally(function () { checking = false; });
    }
    var nudgeTimer;
    var nudge = function () { clearTimeout(nudgeTimer); nudgeTimer = setTimeout(checkCart, 1200); };
    document.addEventListener("click", nudge, true);
    document.addEventListener("change", nudge, true);
    setInterval(checkCart, 4000);
    load();
  }

  // ---------- Product cards (recently viewed, collections, search, recommendations) ----------
  // The embed hides the theme's retail prices for trade buyers; this puts the trade price
  // (qty 1, ex GST) next to each hidden card price. Cards are found by their /products/ link.
  function initCardPrices(cfg) {
    var proxy = cfg.dataset.proxy;
    var location = cfg.dataset.location;
    var selector = cfg.dataset.selector;
    if (!selector) return;
    var root = (window.Shopify && Shopify.routes && Shopify.routes.root) || "/";
    var productCache = {}; // handle -> Promise<variants>
    var priceCache = {}; // sku -> line | null
    var timer;

    function handleOf(card) {
      var a = card.querySelector('a[href*="/products/"]');
      var m = a && a.getAttribute("href").match(/\/products\/([^/?#]+)/);
      if (!m) return null;
      var v = a.getAttribute("href").match(/[?&]variant=(\d+)/);
      return { handle: decodeURIComponent(m[1]), variant: v && v[1] };
    }
    function cardOf(el) {
      // Nearest ancestor holding a product link (a card), at most 8 levels up.
      var n = el.parentElement;
      for (var i = 0; n && i < 8; i++, n = n.parentElement) {
        if (n.querySelector('a[href*="/products/"]')) return n;
      }
      return null;
    }
    function skip(el) {
      if (el.hasAttribute("data-cc-card-done")) return true;
      if (el.parentElement && el.parentElement.closest(selector)) return true; // nested price element
      // Main product (has the Trade price block) and the cart (Trade order block prices it).
      var section = el.closest(".shopify-section");
      if (section && section.querySelector("[data-cc-trade-price]")) return true;
      if (el.closest('form[action$="/cart"], cart-drawer, cart-items, cart-drawer-items, [data-cc-trade-order]')) return true;
      return false;
    }
    function variantsOf(handle) {
      if (!productCache[handle]) {
        productCache[handle] = fetch(root + "products/" + encodeURIComponent(handle) + ".js", { headers: { Accept: "application/json" } })
          .then(function (r) { return r.ok ? r.json() : { variants: [] }; })
          .then(function (p) {
            return (p.variants || []).filter(function (v) { return v.sku; }).slice(0, 10).map(function (v) {
              return { id: v.id, sku: v.sku, title: variantName(p.title || "", v.title) };
            });
          })
          .catch(function () { return []; });
      }
      return productCache[handle];
    }
    function priceSkus(skus) {
      var todo = skus.filter(function (k, i) { return !(k in priceCache) && skus.indexOf(k) === i; });
      var chunks = [];
      for (var i = 0; i < todo.length; i += 40) chunks.push(todo.slice(i, i + 40));
      return Promise.all(chunks.map(function (chunk) {
        return fetchPrices(proxy, location, chunk.map(function (k) { return { sku: k, quantity: 1 }; }), true)
          .then(function (body) {
            chunk.forEach(function (k) { priceCache[k] = null; });
            (body.lines || []).forEach(function (l) { priceCache[l.sku] = l; });
          })
          .catch(function () {});
      }));
    }
    function label(variants, preferred) {
      var chosen = preferred && variants.filter(function (v) { return String(v.id) === preferred; });
      var list = chosen && chosen.length ? chosen : variants;
      var prices = list.map(function (v) { return priceCache[v.sku]; }).filter(Boolean).map(function (l) { return l.unitExGst; });
      if (!prices.length) return null;
      var min = Math.min.apply(null, prices);
      var from = prices.some(function (p) { return p !== min; });
      // Quantity breaks under the price (single-price products; for mixed variants see the product page).
      var one = list.length === 1 ? priceCache[list[0].sku] : null;
      return (from ? "From " : "") + money(min) + " <small>ex GST</small>" + (one ? breaksHtml(one.breaks, 0) : "");
    }

    function scan() {
      var jobs = [];
      document.querySelectorAll(selector).forEach(function (el) {
        if (skip(el)) return;
        var card = cardOf(el);
        var h = card && handleOf(card);
        el.setAttribute("data-cc-card-done", "");
        if (!h) return;
        var out = document.createElement("div");
        out.className = "cc-card-price";
        out.textContent = "…";
        el.insertAdjacentElement("afterend", out);
        jobs.push(variantsOf(h.handle).then(function (variants) { return { out: out, variants: variants, preferred: h.variant }; }));
      });
      if (!jobs.length) return;
      Promise.all(jobs).then(function (items) {
        var skus = [];
        items.forEach(function (it) { it.variants.forEach(function (v) { skus.push(v.sku); }); });
        return priceSkus(skus).then(function () {
          items.forEach(function (it) {
            var html = label(it.variants, it.preferred);
            if (!html) { it.out.remove(); return; }
            it.out.innerHTML = html;
            if (cfg.dataset.lists === "true") it.out.appendChild(listButton(it));
          });
        });
      });
    }

    // "+ Add to list" under the card price. Cards are often one big link, so the click stays here.
    function listButton(it) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "cc-card-list-btn";
      b.textContent = "+ Add to list";
      b.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openListPicker({
          proxy: proxy,
          location: location,
          choices: it.variants.map(function (v) { return { variantId: String(v.id), sku: v.sku, title: v.title }; }),
          selected: it.preferred || (it.variants[0] && it.variants[0].id),
          quantity: 1,
        });
      });
      return b;
    }

    scan();
    // Recently viewed, recommendations and infinite scroll are added after the page loads.
    new MutationObserver(function () { clearTimeout(timer); timer = setTimeout(scan, 200); })
      .observe(document.body, { childList: true, subtree: true });
  }

  // ---------- Shopping lists ----------
  // Lists belong to the delivery site and are shared by everyone who orders for it (app: /apps/b2b/lists).
  function listsApi(proxy, location) {
    function check(r) {
      return readJson(r).then(function (body) {
        if (!r.ok) throw new Error(body.error || "Shopping lists aren't available right now");
        return body;
      });
    }
    return {
      get: function () {
        return fetch(proxy + "/lists" + (location ? "?location=" + encodeURIComponent(location) : ""), { headers: { Accept: "application/json" }, credentials: "same-origin" }).then(check);
      },
      post: function (body) {
        return fetch(proxy + "/lists", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(Object.assign({ location: location }, body)),
        }).then(check);
      },
    };
  }
  var LAST_LIST = "cc-last-list";
  var variantName = function (productTitle, variantTitle) {
    return variantTitle && variantTitle !== "Default Title" ? productTitle + " – " + variantTitle : productTitle;
  };

  // "Add to shopping list" pop-up (product page and product cards).
  // opts: { proxy, location, choices: [{ variantId, sku, title }], selected, quantity }
  function openListPicker(opts) {
    var old = document.querySelector(".cc-list-modal");
    if (old) old.remove();
    var api = listsApi(opts.proxy, opts.location);
    var lastFocus = document.activeElement;
    var modal = document.createElement("div");
    modal.className = "cc-list-modal";
    modal.innerHTML =
      "<div class='cc-list-modal__box' role='dialog' aria-modal='true' aria-labelledby='cc-list-modal-title'>" +
      "<button type='button' class='cc-list-modal__close' aria-label='Close' data-close>&times;</button>" +
      "<h3 id='cc-list-modal-title'>Add to a shopping list</h3>" +
      "<div data-body><p>Loading your lists…</p></div></div>";
    document.body.appendChild(modal);
    var body = modal.querySelector("[data-body]");
    function close() {
      modal.remove();
      document.removeEventListener("keydown", onKey);
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    function onKey(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    modal.addEventListener("click", function (e) {
      if (e.target === modal || (e.target.closest && e.target.closest("[data-close]"))) close();
    });
    modal.querySelector("[data-close]").focus();

    api.get().then(function (data) {
      var lists = data.lists || [];
      var last = null;
      try { last = localStorage.getItem(LAST_LIST); } catch (e) {}
      var chosen = lists.some(function (l) { return l.id === last; }) ? last : lists.length ? lists[0].id : "new";
      var product = opts.choices.length > 1
        ? "<label class='cc-list-field'><span>Product</span><select data-variant>" + opts.choices.map(function (c) {
            return "<option value='" + esc(c.variantId) + "'" + (String(c.variantId) === String(opts.selected) ? " selected" : "") + ">" + esc(c.title) + "</option>";
          }).join("") + "</select></label>"
        : "<p class='cc-list-modal__product'><strong>" + esc(opts.choices[0].title) + "</strong></p>";
      body.innerHTML =
        "<p class='cc-list-modal__site'>Lists for <strong>" + esc(data.site.name) + "</strong>, shared with everyone who orders for this site.</p>" +
        product +
        "<label class='cc-list-field cc-list-field--qty'><span>Usual quantity</span><input type='number' min='1' step='1' inputmode='numeric' value='" + (opts.quantity > 0 ? opts.quantity : 1) + "' data-qty></label>" +
        "<fieldset class='cc-list-choices'><legend>Add to</legend>" +
        lists.map(function (l) {
          return "<label><input type='radio' name='cc-list' value='" + esc(l.id) + "'" + (l.id === chosen ? " checked" : "") + "> " + esc(l.name) +
            " <small>(" + l.items.length + " product" + (l.items.length === 1 ? "" : "s") + ")</small></label>";
        }).join("") +
        "<label><input type='radio' name='cc-list' value='new'" + (chosen === "new" ? " checked" : "") + "> New list</label>" +
        "<input type='text' class='cc-list-new-name' maxlength='80' placeholder='List name, e.g. Weekly order' aria-label='New list name' data-new-name" + (chosen === "new" ? "" : " hidden") + ">" +
        "</fieldset>" +
        "<p class='cc-trade-order__error' role='alert' data-error hidden></p>" +
        "<div class='cc-list-actions'><button type='button' class='cc-btn cc-btn--primary' data-save>Add to list</button>" +
        "<button type='button' class='cc-btn' data-close>Cancel</button></div>";
      var nameInput = body.querySelector("[data-new-name]");
      body.querySelectorAll("input[name='cc-list']").forEach(function (r) {
        r.addEventListener("change", function () {
          nameInput.hidden = r.value !== "new" || !r.checked;
          if (!nameInput.hidden) nameInput.focus();
        });
      });
      var err = body.querySelector("[data-error]");
      var save = body.querySelector("[data-save]");
      function fail(msg) { err.textContent = msg; err.hidden = false; save.disabled = false; }
      save.addEventListener("click", function () {
        err.hidden = true;
        var sel = body.querySelector("[data-variant]");
        var vid = sel ? sel.value : String(opts.choices[0].variantId);
        var choice = opts.choices.find(function (c) { return String(c.variantId) === vid; }) || opts.choices[0];
        var qty = parseInt(body.querySelector("[data-qty]").value, 10);
        if (!(qty > 0)) return fail("Enter a quantity of 1 or more");
        var picked = body.querySelector("input[name='cc-list']:checked");
        var item = { variantId: choice.variantId, sku: choice.sku, title: choice.title, quantity: qty };
        var req;
        if (!picked || picked.value === "new") {
          if (!nameInput.value.trim()) { nameInput.hidden = false; nameInput.focus(); return fail("Enter a name for the new list"); }
          req = api.post({ action: "create", name: nameInput.value, items: [item] });
        } else {
          req = api.post({ action: "add", listId: picked.value, items: [item] });
        }
        save.disabled = true;
        save.textContent = "Saving…";
        req.then(function (res) {
          try { localStorage.setItem(LAST_LIST, res.list.id); } catch (e) {}
          var root = (window.Shopify && Shopify.routes && Shopify.routes.root) || "/";
          body.innerHTML = "<p class='cc-list-modal__done'>Added " + qty + " × <strong>" + esc(choice.title) + "</strong> to <strong>" + esc(res.list.name) + "</strong>.</p>" +
            "<div class='cc-list-actions'><a class='cc-btn cc-btn--primary' href='" + root + "cart#cc-lists'>View lists in cart</a>" +
            "<button type='button' class='cc-btn' data-close>Keep shopping</button></div>";
          body.querySelector("[data-close]").focus();
        }).catch(function (e) { save.textContent = "Add to list"; fail(e.message); });
      });
    }).catch(function (e) {
      body.innerHTML = "<p class='cc-trade-order__error'>" + esc(e.message) + "</p>";
    });
  }

  // Adds items to the theme's cart. If one product can't be added (removed from the store, say),
  // the rest still go in; returns the titles that couldn't be added.
  function addItemsToCart(items) {
    var root = (window.Shopify && Shopify.routes && Shopify.routes.root) || "/";
    var post = function (list) {
      return fetch(root + "cart/add.js", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ items: list.map(function (i) { return { id: Number(i.variantId), quantity: i.quantity }; }) }),
      });
    };
    return post(items).then(function (r) {
      if (r.ok) return [];
      var skipped = [];
      return items.reduce(function (p, i) {
        return p.then(function () {
          return post([i]).then(function (r1) { if (!r1.ok) skipped.push(i.title); }, function () { skipped.push(i.title); });
        });
      }, Promise.resolve()).then(function () { return skipped; });
    });
  }

  // Cart page: the site's lists: add a list to the cart, edit quantities, rename, delete, save the cart as a list.
  function initCartLists(el) {
    var api = listsApi(el.dataset.proxy, el.dataset.location);
    // Collapsed to one line by default (buyers with many sites and lists); open/closed is remembered.
    var OPEN_KEY = "cc-lists-open";
    var LIST_PAGE = 10;
    var expanded = false;
    try { expanded = localStorage.getItem(OPEN_KEY) === "1"; } catch (x) {}
    if (window.location.hash === "#cc-lists") expanded = true;
    var startOpen = el.dataset.startOpen === "true"; // standalone block: open when the cart is empty
    var state = { lists: [], site: "", open: null, msg: "", tone: "", search: "", shown: LIST_PAGE };
    var root = (window.Shopify && Shopify.routes && Shopify.routes.root) || "/";

    function say(msg, tone) { state.msg = msg; state.tone = tone || ""; }
    function load() {
      return api.get().then(function (d) {
        state.lists = d.lists || [];
        state.site = d.site.name;
        if (state.open && !state.lists.some(function (l) { return l.id === state.open; })) state.open = null;
        render();
      }).catch(function (e) { el.hidden = false; el.innerHTML = "<p class='cc-trade-order__error'>" + esc(e.message) + "</p>"; });
    }
    function listHtml(l) {
      var open = state.open === l.id;
      var h = "<div class='cc-list" + (open ? " is-open" : "") + "' data-list='" + esc(l.id) + "'>" +
        "<div class='cc-list__head'><button type='button' class='cc-list__name' data-toggle aria-expanded='" + open + "'>" +
        "<span>" + esc(l.name) + "</span> <small>" + l.items.length + " product" + (l.items.length === 1 ? "" : "s") + " · " + (open ? "Hide" : "View / edit") + "</small></button>" +
        "<button type='button' class='cc-btn cc-btn--primary' data-to-cart" + (l.items.length ? "" : " disabled") + ">Add to cart</button></div>";
      if (open) {
        h += l.items.length
          ? "<ul class='cc-list__items'>" + l.items.map(function (i) {
              return "<li data-item='" + esc(i.variantId) + "'><span class='cc-list__title'>" + esc(i.title) + (i.sku ? " <small>" + esc(i.sku) + "</small>" : "") + "</span>" +
                "<input type='number' min='1' step='1' inputmode='numeric' value='" + i.quantity + "' aria-label='Quantity of " + esc(i.title) + "' data-qty>" +
                "<button type='button' class='cc-link' data-remove aria-label='Remove " + esc(i.title) + "'>Remove</button></li>";
            }).join("") + "</ul>"
          : "<p class='cc-list__empty'>No products yet. Use “Add to shopping list” on a product page.</p>";
        h += "<div class='cc-list__tools'>" +
          (l.items.length ? "<button type='button' class='cc-btn' data-save>Save changes</button>" : "") +
          "<button type='button' class='cc-link' data-replace>Replace with this cart</button>" +
          "<button type='button' class='cc-link' data-rename>Rename</button>" +
          "<button type='button' class='cc-link cc-link--danger' data-delete>Delete list</button></div>" +
          "<p class='cc-list__note'>Updated by " + esc(String(l.updatedBy).replace(/\s*<.*$/, "")) + ", " + new Date(l.updatedAt).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) + "</p>";
      }
      return h + "</div>";
    }
    function matching() {
      var words = state.search.toLowerCase().split(/\s+/).filter(Boolean);
      return state.lists.filter(function (l) {
        var text = (l.name + " " + l.items.map(function (i) { return i.title + " " + (i.sku || ""); }).join(" ")).toLowerCase();
        return words.every(function (w) { return text.indexOf(w) !== -1; });
      });
    }
    // Just the lists (re-drawn while typing in the search box, so it keeps focus).
    function listsHtml() {
      if (!state.lists.length) return "<p class='cc-list__empty'>No lists yet. Save this cart as a list, or use “Add to shopping list” on any product.</p>";
      var hits = matching();
      if (!hits.length) return "<p class='cc-list__empty'>No lists match your search.</p>";
      var shown = hits.slice(0, state.shown);
      if (state.open && !shown.some(function (l) { return l.id === state.open; })) {
        var o = hits.find(function (l) { return l.id === state.open; });
        if (o) shown.push(o);
      }
      return shown.map(listHtml).join("") +
        (hits.length > shown.length
          ? "<p class='cc-lists__more'><span>Showing " + shown.length + " of " + hits.length + " lists.</span> <button type='button' class='cc-link' data-more>Show " + Math.min(LIST_PAGE, hits.length - shown.length) + " more</button></p>"
          : "");
    }
    function drawLists() {
      var box = el.querySelector("[data-cc-list-items]");
      if (box) box.innerHTML = listsHtml();
    }
    function render() {
      el.hidden = false;
      var n = state.lists.length;
      var summary = n ? n + " list" + (n === 1 ? "" : "s") : "none yet";
      var html =
        "<button type='button' class='cc-lists__toggle' data-expand aria-expanded='" + expanded + "' aria-controls='cc-lists-body'>" +
        "<span class='cc-lists__heading'>Shopping lists <small>(" + esc(summary) + ")</small></span>" +
        "<span class='cc-lists__toggle-label'>" + (expanded ? "Hide" : "Show") + "</span>" +
        "<span class='cc-lists__chevron' aria-hidden='true'></span></button>" +
        (state.msg ? "<p class='cc-lists__msg" + (state.tone === "error" ? " cc-trade-order__error" : "") + "' role='status'>" + esc(state.msg) + "</p>" : "");
      if (expanded) {
        html += "<div id='cc-lists-body'>" +
          "<p class='cc-lists__intro'>Saved for <strong>" + esc(state.site) + "</strong> and shared with everyone who orders for this site.</p>" +
          (n > 5 ? "<input type='search' class='cc-lists__search' placeholder='Search lists or products' aria-label='Search shopping lists' value='" + esc(state.search) + "' data-search>" : "") +
          "<div data-cc-list-items>" + listsHtml() + "</div>" +
          (cartEmpty ? "" :
          "<div class='cc-lists__new'><label for='cc-new-list'>Save this cart as a new list</label>" +
          "<div class='cc-lists__new-row'><input id='cc-new-list' type='text' maxlength='80' placeholder='List name, e.g. Weekly order' data-new-name>" +
          "<button type='button' class='cc-btn' data-save-cart>Save list</button></div></div>") + "</div>";
      }
      el.classList.toggle("is-expanded", expanded);
      el.innerHTML = html;
    }
    function listOf(node) {
      var box = node.closest("[data-list]");
      return box && state.lists.find(function (l) { return l.id === box.getAttribute("data-list"); });
    }
    // Items as shown (edited quantities, removed lines) for the open list.
    function editedItems(l, box) {
      var out = [];
      box.querySelectorAll("[data-item]").forEach(function (li) {
        var i = l.items.find(function (x) { return x.variantId === li.getAttribute("data-item"); });
        var q = parseInt(li.querySelector("[data-qty]").value, 10);
        if (i && q > 0) out.push({ variantId: i.variantId, sku: i.sku, title: i.title, quantity: q });
      });
      return out;
    }
    function cartItems() {
      return fetch(root + "cart.js", { headers: { Accept: "application/json" }, credentials: "same-origin" })
        .then(function (r) { return r.json(); })
        .then(function (c) {
          return (c.items || []).map(function (i) {
            return { variantId: String(i.variant_id), sku: i.sku || null, title: variantName(i.product_title, i.variant_title), quantity: i.quantity };
          });
        });
    }
    function run(btn, p, okMsg) {
      if (btn) btn.disabled = true;
      return p.then(function (res) { say(okMsg || res.message || "Saved"); return load(); })
        .catch(function (e) { say(e.message, "error"); render(); });
    }

    el.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("button");
      if (!t || !el.contains(t)) return;
      e.preventDefault();
      if (t.hasAttribute("data-expand")) {
        expanded = !expanded;
        try { localStorage.setItem(OPEN_KEY, expanded ? "1" : "0"); } catch (x) {}
        if (!expanded) say("");
        render();
        return;
      }
      if (t.hasAttribute("data-more")) { state.shown += LIST_PAGE; drawLists(); return; }
      var l = listOf(t);
      var box = t.closest("[data-list]");
      if (t.hasAttribute("data-toggle")) { state.open = state.open === l.id ? null : l.id; say(""); render(); return; }
      if (t.hasAttribute("data-remove")) { t.closest("li").remove(); return; }
      if (t.hasAttribute("data-to-cart")) {
        var items = state.open === l.id ? editedItems(l, box) : l.items;
        if (!items.length) return;
        t.disabled = true;
        t.textContent = "Adding…";
        addItemsToCart(items).then(function (skipped) {
          try { sessionStorage.setItem("cc-lists-msg", skipped.length
            ? "Added “" + l.name + "” to the cart, except: " + skipped.join(", ") + " (no longer available)."
            : "Added “" + l.name + "” to the cart."); } catch (x) {}
          window.location.reload(); // so the theme's cart shows the new lines
        }).catch(function () { t.disabled = false; t.textContent = "Add to cart"; say("The list couldn't be added to the cart. Please try again.", "error"); render(); });
        return;
      }
      if (t.hasAttribute("data-save")) { run(t, api.post({ action: "set", listId: l.id, items: editedItems(l, box) })); return; }
      if (t.hasAttribute("data-replace")) {
        if (!window.confirm("Replace the products in “" + l.name + "” with what's in your cart now?")) return;
        run(t, cartItems().then(function (items) {
          if (!items.length) throw new Error("Your cart is empty");
          return api.post({ action: "set", listId: l.id, items: items });
        }));
        return;
      }
      if (t.hasAttribute("data-rename")) {
        var name = window.prompt("New name for “" + l.name + "”", l.name);
        if (name && name.trim() && name.trim() !== l.name) run(t, api.post({ action: "rename", listId: l.id, name: name }));
        return;
      }
      if (t.hasAttribute("data-delete")) {
        if (window.confirm("Delete the list “" + l.name + "” for everyone at " + state.site + "?")) run(t, api.post({ action: "delete", listId: l.id }));
        return;
      }
      if (t.hasAttribute("data-save-cart")) {
        var input = el.querySelector("[data-new-name]");
        if (!input.value.trim()) { say("Enter a name for the list", "error"); render(); el.querySelector("[data-new-name]").focus(); return; }
        var nm = input.value;
        run(t, cartItems().then(function (items) {
          if (!items.length) throw new Error("Your cart is empty");
          return api.post({ action: "create", name: nm, items: items });
        }));
      }
    });
    el.addEventListener("input", function (e) {
      if (!e.target.matches || !e.target.matches("[data-search]")) return;
      state.search = e.target.value;
      state.shown = LIST_PAGE;
      drawLists();
    });
    el.addEventListener("keydown", function (e) {
      // Enter in the list name or a quantity box mustn't submit the theme's cart form.
      if (e.key !== "Enter" || !e.target.matches || !e.target.matches("input")) return;
      e.preventDefault();
      if (e.target.matches("[data-search]")) return;
      var btn = e.target.matches("[data-new-name]") ? el.querySelector("[data-save-cart]") : e.target.closest("[data-list]") && e.target.closest("[data-list]").querySelector("[data-save]");
      if (btn) btn.click();
    });

    try {
      var m = sessionStorage.getItem("cc-lists-msg");
      if (m) { say(m); sessionStorage.removeItem("cc-lists-msg"); }
    } catch (x) {}
    var cartEmpty = false;
    var ready = fetch(root + "cart.js", { headers: { Accept: "application/json" }, credentials: "same-origin" })
      .then(function (r) { return r.json(); })
      .then(function (c) {
        cartEmpty = !c.item_count;
        if (cartEmpty && startOpen) expanded = true;
      }, function () {});
    ready.then(load).then(function () {
      if (window.location.hash === "#cc-lists" && el.scrollIntoView) el.scrollIntoView({ block: "start" });
    });
  }

  // ---------- Feedback button (every page, trade buyers) ----------
  // Problems and suggestions go to the app (/apps/b2b/feedback): saved, and emailed to Clearchoice staff.
  function initFeedback(cfg) {
    var proxy = cfg.dataset.proxy;
    var location = cfg.dataset.location;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cc-feedback-btn cc-feedback-btn--" + (cfg.dataset.position === "right" ? "right" : "left");
    btn.textContent = cfg.dataset.label || "Feedback";
    btn.setAttribute("aria-haspopup", "dialog");
    document.body.appendChild(btn);

    var draft = { kind: "", message: "" };
    btn.addEventListener("click", function () {
      var lastFocus = document.activeElement;
      var modal = document.createElement("div");
      modal.className = "cc-list-modal cc-feedback";
      var kinds = [["problem", "Something's not right"], ["suggestion", "Suggestion"], ["other", "Other"]];
      modal.innerHTML =
        "<div class='cc-list-modal__box' role='dialog' aria-modal='true' aria-labelledby='cc-feedback-title'>" +
        "<button type='button' class='cc-list-modal__close' aria-label='Close' data-close>&times;</button>" +
        "<h3 id='cc-feedback-title'>Send us feedback</h3>" +
        "<div data-body>" +
        "<p class='cc-list-modal__site'>Found something wrong, or have an idea to make ordering easier? Tell us and our team will look at it.</p>" +
        "<fieldset class='cc-list-choices'><legend>What's it about?</legend>" +
        kinds.map(function (k) {
          return "<label><input type='radio' name='cc-feedback-kind' value='" + k[0] + "'" + (draft.kind === k[0] ? " checked" : "") + "> " + esc(k[1]) + "</label>";
        }).join("") +
        "</fieldset>" +
        "<label class='cc-list-field'><span>Your feedback</span><textarea rows='5' maxlength='4000' data-message placeholder='What happened, or what would you like us to change?'>" + esc(draft.message) + "</textarea></label>" +
        "<p class='cc-feedback__page'>We'll include the page you're on: <span>" + esc(window.location.pathname) + "</span></p>" +
        "<p class='cc-trade-order__error' role='alert' data-error hidden></p>" +
        "<div class='cc-list-actions'><button type='button' class='cc-btn cc-btn--primary' data-send>Send feedback</button>" +
        "<button type='button' class='cc-btn' data-close>Cancel</button></div></div></div>";
      document.body.appendChild(modal);
      var body = modal.querySelector("[data-body]");
      var text = modal.querySelector("[data-message]");
      function close() {
        if (text && document.body.contains(text)) {
          draft.message = text.value;
          var k = modal.querySelector("input[name='cc-feedback-kind']:checked");
          draft.kind = k ? k.value : draft.kind;
        }
        modal.remove();
        document.removeEventListener("keydown", onKey);
        if (lastFocus && lastFocus.focus) lastFocus.focus();
      }
      function onKey(e) { if (e.key === "Escape") close(); }
      document.addEventListener("keydown", onKey);
      modal.addEventListener("click", function (e) {
        if (e.target === modal || (e.target.closest && e.target.closest("[data-close]"))) close();
      });
      (modal.querySelector("input[name='cc-feedback-kind']:checked") ? text : modal.querySelector("input[name='cc-feedback-kind']")).focus();

      var send = modal.querySelector("[data-send]");
      var err = modal.querySelector("[data-error]");
      function fail(msg) { err.textContent = msg; err.hidden = false; send.disabled = false; send.textContent = "Send feedback"; }
      send.addEventListener("click", function () {
        err.hidden = true;
        var k = modal.querySelector("input[name='cc-feedback-kind']:checked");
        if (!k) return fail("Choose what your feedback is about");
        if (text.value.replace(/\s+/g, "").length < 5) { text.focus(); return fail("Please tell us a little more"); }
        send.disabled = true;
        send.textContent = "Sending…";
        fetch(proxy + "/feedback", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ kind: k.value, message: text.value, pageUrl: window.location.href, location: location }),
        })
          .then(function (r) {
            return readJson(r).then(function (b) {
              if (!r.ok) throw new Error(b.error || "Your feedback couldn't be sent. Please try again.");
              return b;
            });
          })
          .then(function (b) {
            draft = { kind: "", message: "" };
            text = null;
            body.innerHTML = "<p class='cc-list-modal__done'>" + esc(b.message) + "</p><div class='cc-list-actions'><button type='button' class='cc-btn cc-btn--primary' data-close>Close</button></div>";
            body.querySelector("[data-close]").focus();
          })
          .catch(function (e) { fail(/^Prices unavailable/.test(e.message) ? "Your feedback couldn't be sent. Please try again." : e.message); });
      });
    });
  }

  // ---------- Site picker (cart page, buyers with several sites) ----------
  function initSitePicker(el) {
    var toggle = el.querySelector("[data-cc-site-toggle]");
    var panel = el.querySelector("[data-cc-site-panel]");
    var search = el.querySelector("[data-cc-site-search]");
    var items = Array.prototype.slice.call(el.querySelectorAll("[data-cc-site-item]"));
    var empty = el.querySelector("[data-cc-site-empty]");

    function open(on) {
      panel.hidden = !on;
      toggle.setAttribute("aria-expanded", on ? "true" : "false");
      if (on && search) search.focus();
    }
    function filter() {
      var terms = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      var shown = 0;
      items.forEach(function (li) {
        var text = li.getAttribute("data-search") || "";
        var match = terms.every(function (t) { return text.indexOf(t) !== -1; });
        li.hidden = !match;
        if (match) shown++;
      });
      empty.hidden = shown > 0;
    }

    toggle.addEventListener("click", function () { open(panel.hidden); });
    if (search) {
      search.addEventListener("input", filter);
      search.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          // Enter picks the first matching site.
          e.preventDefault();
          var first = items.filter(function (li) { return !li.hidden; })[0];
          var link = first && first.querySelector("a");
          if (link) window.location.href = link.href;
        }
      });
    }
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) { open(false); toggle.focus(); } });
    document.addEventListener("click", function (e) { if (!panel.hidden && !el.contains(e.target)) open(false); });
  }

  // One broken block (or a theme quirk) mustn't stop the others from working.
  function each(selector, fn) {
    document.querySelectorAll(selector).forEach(function (el) {
      if (el.__ccInit) return;
      el.__ccInit = true;
      try { fn(el); } catch (e) { console.error("Clearchoice trade portal:", e); }
    });
  }
  function init() {
    each("[data-cc-site-picker]", initSitePicker);
    each("[data-cc-feedback]", initFeedback);
    each("[data-cc-card-prices]", initCardPrices);
    each("[data-cc-trade-price]", initProductPrice);
    each("[data-cc-trade-order]", initTradeOrder);
    each("[data-cc-lists]", initCartLists);
    // The Shopping lists block (with its own "Delivering to") is for the empty cart, when the theme hides the
    // cart and the Trade order block. While the Trade order block is showing, its own lists panel and site
    // picker are used and the separate block steps aside. Themes show/hide the cart without reloading.
    var listsBlocks = document.querySelectorAll("[data-cc-lists-block]");
    if (listsBlocks.length) {
      var syncBlocks = function () {
        var order = document.querySelector("[data-cc-trade-order]");
        var orderShowing = !!(order && order.getClientRects().length);
        listsBlocks.forEach(function (b) { b.hidden = orderShowing; });
      };
      syncBlocks();
      document.addEventListener("cc:cart-changed", function () { setTimeout(syncBlocks, 300); });
      window.addEventListener("load", syncBlocks);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
