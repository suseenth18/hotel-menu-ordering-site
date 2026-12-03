/* =========================================================
   Customer menu app: browse, cart, send order on WhatsApp
   ========================================================= */
(function () {
  "use strict";

  var TABLE_KEY = "hotel_table_v1";
  var CART_KEY = "hotel_cart_v1";
  var TABLES = 4;

  var MENU = null;
  var TABLE = null;
  var cart = {};          // { itemId: qty }
  var guest = { name: "", note: "", mobile: "" };
  var lastOrder = null;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function money(n) {
    var cur = String((MENU && MENU.hotel && MENU.hotel.currency) || "").replace(/[0-9\s.,]/g, "").slice(0, 4);
    var num = Number(n) || 0;
    var text = num % 1 === 0 ? String(num) : num.toFixed(2);
    return cur + Number(text).toLocaleString("en-IN");
  }

  function toast(msg) {
    var el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove("show"); }, 1900);
  }

  /* ---------------- data ---------------- */
  function fetchJson(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("request failed");
      return r.json();
    });
  }

  function loadMenu() {
    return fetchJson("/api/menu")
      .then(function (menu) { MENU = menu; })
      .catch(function () {
        return fetchJson("assets/menu.json").then(function (menu) { MENU = menu; });
      })
      .catch(function () {
        MENU = { hotel: { name: "Our Restaurant", currency: "₹" }, categories: [] };
      });
  }

  function allItems() {
    var out = [];
    (MENU.categories || []).forEach(function (cat) {
      (cat.items || []).forEach(function (item) {
        out.push({ item: item, cat: cat });
      });
    });
    return out;
  }

  function findItem(id) {
    var found = null;
    allItems().forEach(function (row) { if (row.item.id === id) found = row.item; });
    return found;
  }

  /* ---------------- table ---------------- */
  function detectTable() {
    var fromUrl = new URLSearchParams(location.search).get("table");
    var t = parseInt(fromUrl || localStorage.getItem(TABLE_KEY) || "", 10);
    if (t >= 1 && t <= TABLES) return t;
    return null;
  }

  function applyTable(t) {
    TABLE = t;
    localStorage.setItem(TABLE_KEY, String(t));
    $("#tablePillNum").textContent = String(t);
    $("#sheetTable").textContent = "Table " + t + " · " + (MENU.hotel.name || "");
    loadCart();
  }

  /* ---------------- cart ---------------- */
  function cartKey() { return CART_KEY + "_t" + TABLE; }

  function loadCart() {
    cart = {};
    if (!TABLE) return;
    try { cart = JSON.parse(localStorage.getItem(cartKey()) || "{}") || {}; } catch (e) { cart = {}; }
    renderCartbar();
    renderMenu();
  }

  function saveCart() {
    if (!TABLE) return;
    localStorage.setItem(cartKey(), JSON.stringify(cart));
  }

  function setQty(id, qty) {
    if (qty <= 0) delete cart[id]; else cart[id] = qty;
    saveCart();
    updateCard(id);
    renderCartbar();
    if (sheetOpen) renderCart();
  }

  function cartLines() {
    var lines = [];
    Object.keys(cart).forEach(function (id) {
      var item = findItem(id);
      if (!item) return;
      var qty = cart[id];
      lines.push({ id: id, name: item.name, price: Number(item.price) || 0, qty: qty });
    });
    return lines;
  }

  function cartTotal() {
    return cartLines().reduce(function (sum, l) { return sum + l.price * l.qty; }, 0);
  }

  function cartCount() {
    return cartLines().reduce(function (sum, l) { return sum + l.qty; }, 0);
  }

  function renderCartbar() {
    var bar = $("#cartbar");
    var count = cartCount();
    $("#cartCount").textContent = String(count);
    $("#cartTotal").textContent = money(cartTotal());
    if (count > 0) bar.classList.add("show"); else bar.classList.remove("show");
  }

  /* ---------------- menu render ---------------- */
  function renderBrand() {
    var h = MENU.hotel || {};
    var name = h.name || "Our Restaurant";
    $("#hotelName").textContent = name;
    $("#footName").textContent = name;
    $("#hotelTag").textContent = h.tagline || "Freshly made, served with love";
    var initials = name.split(/\s+/).filter(Boolean).slice(0, 2)
      .map(function (w) { return w[0].toUpperCase(); }).join("") || "GT";
    $("#brandMark").textContent = initials;
    if (h.address) $("#footAddress").textContent = h.address;
    if (h.hours) $("#footHours").textContent = h.hours;
    if (h.phone) {
      $("#footPhone").textContent = "Call " + h.phone;
      $("#footPhone").href = "tel:" + String(h.phone).replace(/[^\d+]/g, "");
    } else {
      $("#footPhone").style.display = "none";
    }
    document.title = (h.name || "Menu") + " · Menu";
  }

  function renderCats() {
    var cats = MENU.categories || [];
    $("#cats").innerHTML = cats.map(function (cat, i) {
      return '<a class="chip' + (i === 0 ? " active" : "") + '" href="#cat-' + esc(cat.id) + '" data-cat="' + esc(cat.id) + '">'
        + (cat.emoji ? esc(cat.emoji) + " " : "") + esc(cat.name) + "</a>";
    }).join("");
  }

  function actionsHtml(item) {
    var qty = cart[item.id] || 0;
    if (qty > 0) {
      return '<div class="stepper">'
        + '<button type="button" data-dec="' + esc(item.id) + '" aria-label="Remove one">−</button>'
        + "<span>" + qty + "</span>"
        + '<button type="button" data-inc="' + esc(item.id) + '" aria-label="Add one">+</button>'
        + "</div>";
    }
    return '<button class="add" type="button" data-add="' + esc(item.id) + '">Add</button>';
  }

  function renderMenu() {
    var menu = $("#menu");
    var cats = (MENU && MENU.categories) || [];
    var html = "";

    cats.forEach(function (cat) {
      var items = (cat.items || []).filter(function (i) { return i.available !== false; });
      html += '<section class="cat" id="cat-' + esc(cat.id) + '">';
      html += '<h2 class="cat-title"><span>' + (cat.emoji || "•") + "</span>" + esc(cat.name) + "</h2>";
      if (!items.length) {
        html += '<div class="empty-note">Nothing here just yet.</div>';
      } else {
        html += '<div class="grid">';
        items.forEach(function (item) {
          var inCart = cart[item.id] > 0;
          html += '<article class="item' + (inCart ? " in-cart" : "") + '" data-id="' + esc(item.id) + '">'
            + '<div class="item-main">'
            + '<div class="item-title"><span class="dot ' + (item.veg === false ? "nonveg" : "veg") + '"></span>'
            + "<h3>" + esc(item.name) + "</h3></div>"
            + (item.desc ? "<p>" + esc(item.desc) + "</p>" : "")
            + '<div class="item-price">' + money(item.price) + "</div>"
            + "</div>"
            + '<div class="item-actions">' + actionsHtml(item) + "</div>"
            + "</article>";
        });
        html += "</div>";
      }
      html += "</section>";
    });

    menu.innerHTML = html || '<div class="empty-note">The menu is being updated. Please ask our staff.</div>';
  }

  function updateCard(id) {
    var card = document.querySelector('.item[data-id="' + id + '"]');
    if (!card) return;
    var item = findItem(id);
    if (!item) return;
    var qty = cart[id] || 0;
    card.classList.toggle("in-cart", qty > 0);
    card.querySelector(".item-actions").innerHTML = actionsHtml(item);
  }

  /* ---------------- sheet ---------------- */
  var sheetOpen = false;

  function openSheet() {
    sheetOpen = true;
    var sheet = $("#sheet");
    var back = $("#backdrop");
    back.hidden = false;
    requestAnimationFrame(function () { back.classList.add("show"); sheet.classList.add("show"); });
    renderCart();
  }

  function closeSheet() {
    sheetOpen = false;
    var sheet = $("#sheet");
    var back = $("#backdrop");
    sheet.classList.remove("show");
    back.classList.remove("show");
    setTimeout(function () { back.hidden = true; }, 260);
  }

  function renderCart() {
    var lines = cartLines();
    var body = $("#sheetBody");
    var foot = $("#sheetFoot");

    if (!lines.length) {
      body.innerHTML = '<div class="empty-note">Your order is empty. Tap <b>Add</b> next to any dish to begin.</div>';
      foot.innerHTML = '<button class="btn btn-soft btn-block" type="button" id="keepBrowsing">Back to the menu</button>';
      $("#keepBrowsing").onclick = closeSheet;
      return;
    }

    body.innerHTML = lines.map(function (l) {
      return '<div class="line">'
        + '<div class="line-main"><h4>' + esc(l.name) + "</h4><small>" + money(l.price) + " each</small></div>"
        + '<div class="stepper">'
        + '<button type="button" data-dec="' + esc(l.id) + '" aria-label="Remove one">−</button>'
        + "<span>" + l.qty + "</span>"
        + '<button type="button" data-inc="' + esc(l.id) + '" aria-label="Add one">+</button>'
        + "</div>"
        + '<div class="line-total">' + money(l.price * l.qty) + "</div>"
        + "</div>";
    }).join("")
      + '<div class="field"><label for="guestName">Your name (optional)</label>'
      + '<input id="guestName" class="input" maxlength="40" placeholder="So we know who ordered" value="' + esc(guest.name) + '"></div>'
      + '<div class="field"><label for="guestMobile">Mobile number (optional)</label>'
      + '<input id="guestMobile" class="input" inputmode="tel" maxlength="20" placeholder="So we can call you" value="' + esc(guest.mobile) + '"></div>'
      + '<div class="field"><label for="guestNote">Anything special?</label>'
      + '<textarea id="guestNote" maxlength="240" placeholder="Less spicy, no onion, extra chutney...">' + esc(guest.note) + "</textarea></div>"
      + '<div class="summary">'
      + '<div class="summary-row"><span>Items</span><span>' + cartCount() + "</span></div>"
      + '<div class="summary-row total"><span>Total</span><span>' + money(cartTotal()) + "</span></div>"
      + "</div>";

    var wa = String((MENU.hotel && MENU.hotel.whatsapp) || "").replace(/\D/g, "");
    var tel = String((MENU.hotel && MENU.hotel.phone) || "").replace(/\D/g, "");
    var label = wa ? "Send order on WhatsApp" : (tel ? "Send order by SMS" : "Copy my order");
    foot.innerHTML = '<button class="btn btn-wa btn-block" type="button" id="sendOrder">' + label + "</button>"
      + '<p class="hint">Table ' + TABLE + " · " + esc(MENU.hotel.name || "our kitchen") + "</p>";

    $("#guestName").addEventListener("input", function () { guest.name = this.value; });
    $("#guestMobile").addEventListener("input", function () { guest.mobile = this.value; });
    $("#guestNote").addEventListener("input", function () { guest.note = this.value; });
    $("#sendOrder").addEventListener("click", function () { sendOrder(wa); });
  }

  /* ---------------- order ---------------- */
  function buildMessage() {
    var h = MENU.hotel || {};
    var lines = cartLines();
    var rows = ["*New Order*", h.name || "", "Table " + TABLE, "————————————"];
    lines.forEach(function (l, i) {
      rows.push((i + 1) + ". " + l.name + " x" + l.qty + " — " + money(l.price * l.qty));
    });
    rows.push("————————————");
    rows.push("Total: " + money(cartTotal()));
    if (guest.name.trim()) rows.push("Name: " + guest.name.trim());
    if (guest.mobile.trim()) rows.push("Mobile: " + guest.mobile.trim());
    if (guest.note.trim()) rows.push("Note: " + guest.note.trim());
    var time = new Date().toLocaleString("en-IN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "short" });
    rows.push("Time: " + time);
    return rows.join("\n");
  }

  function sendOrder(waNumber) {
    var msg = buildMessage();
    lastOrder = msg;
    var url = "";
    if (waNumber) {
      url = "https://wa.me/" + waNumber + "?text=" + encodeURIComponent(msg);
    } else if (MENU.hotel && MENU.hotel.phone) {
      url = "sms:" + String(MENU.hotel.phone).replace(/[^\d+]/g, "") + "?&body=" + encodeURIComponent(msg);
    }
    if (url) window.open(url, "_blank");
    else copyText(msg);
    showSuccess(msg, url);
  }

  function copyText(text, done) {
    var after = done || function () {};
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(after).catch(fallback);
    } else { fallback(); }
    function fallback() {
      var area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      try { document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(area);
      after();
    }
  }

  function showSuccess(msg, url) {
    $("#sheetTitle").textContent = "Order ready";
    $("#sheetBody").innerHTML = '<div class="success">'
      + '<div class="tick">✓</div>'
      + (url ? "<h3>Your order is on its way</h3>" : "<h3>Your order is ready</h3>")
      + "<p>" + (url
        ? "WhatsApp has opened with your order for Table " + TABLE + ". Press <b>send</b> there and our kitchen will start cooking."
        : "Please show this order to our staff and they will take it from here.")
      + "</p>"
      + '<div class="order-copy" id="orderCopy">' + esc(msg) + "</div>"
      + "</div>";
    $("#sheetFoot").innerHTML =
      (url ? '<button class="btn btn-wa btn-block" type="button" id="reopen">Open WhatsApp again</button>' : "")
      + '<button class="btn btn-soft btn-block" type="button" id="copyOrder">Copy order text</button>'
      + '<button class="btn btn-primary btn-block" type="button" id="newOrder">Start a new order</button>';

    if (url) $("#reopen").onclick = function () { window.open(url, "_blank"); };
    $("#copyOrder").onclick = function () {
      copyText(msg, function () { toast("Order copied. You can paste it anywhere."); });
    };
    $("#newOrder").onclick = function () {
      cart = {};
      guest = { name: "", note: "", mobile: "" };
      saveCart();
      renderMenu();
      renderCartbar();
      $("#sheetTitle").textContent = "Your order";
      $("#sheetTable").textContent = "Table " + TABLE + " · " + (MENU.hotel.name || "");
      closeSheet();
      toast("Ready for your next order");
    };
  }

  /* ---------------- table picker ---------------- */
  function askTable() {
    var modal = $("#tableModal");
    modal.hidden = false;
    Array.prototype.forEach.call(modal.querySelectorAll("[data-table]"), function (btn) {
      btn.addEventListener("click", function () {
        applyTable(parseInt(btn.getAttribute("data-table"), 10));
        modal.hidden = true;
      });
    });
  }

  /* ---------------- events ---------------- */
  function bind() {
    $("#menu").addEventListener("click", function (e) {
      var add = e.target.closest("[data-add]");
      var inc = e.target.closest("[data-inc]");
      var dec = e.target.closest("[data-dec]");
      if (add) setQty(add.getAttribute("data-add"), 1);
      else if (inc) { var i = inc.getAttribute("data-inc"); setQty(i, (cart[i] || 0) + 1); }
      else if (dec) { var d = dec.getAttribute("data-dec"); setQty(d, (cart[d] || 0) - 1); }
    });

    $("#sheetBody").addEventListener("click", function (e) {
      var inc = e.target.closest("[data-inc]");
      var dec = e.target.closest("[data-dec]");
      if (inc) { var i = inc.getAttribute("data-inc"); setQty(i, (cart[i] || 0) + 1); }
      else if (dec) { var d = dec.getAttribute("data-dec"); setQty(d, (cart[d] || 0) - 1); }
    });

    $("#cartbar").addEventListener("click", openSheet);
    $("#sheetClose").addEventListener("click", closeSheet);
    $("#backdrop").addEventListener("click", closeSheet);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && sheetOpen) closeSheet(); });

    $("#tablePill").addEventListener("click", function () {
      $("#tableModal").hidden = false;
    });

    var cats = $("#cats");
    cats.addEventListener("click", function (e) {
      var chip = e.target.closest(".chip");
      if (!chip) return;
      Array.prototype.forEach.call(cats.querySelectorAll(".chip"), function (c) { c.classList.remove("active"); });
      chip.classList.add("active");
    });

    // keep the active chip in sync while scrolling
    var sections = [];
    window.addEventListener("scroll", function () {
      if (!sections.length) sections = Array.prototype.slice.call(document.querySelectorAll(".cat"));
      var y = window.scrollY + 160;
      var currentId = null;
      sections.forEach(function (s) { if (s.offsetTop <= y) currentId = s.id; });
      if (currentId) {
        Array.prototype.forEach.call(cats.querySelectorAll(".chip"), function (c) {
          c.classList.toggle("active", c.getAttribute("href") === "#" + currentId);
        });
      }
    }, { passive: true });
  }

  /* ---------------- boot ---------------- */
  loadMenu().then(function () {
    renderBrand();
    renderCats();
    bind();
    var t = detectTable();
    if (t) { applyTable(t); }
    else {
      renderMenu();
      $("#sheetTable").textContent = "Choose your table";
      askTable();
    }
  });
})();
