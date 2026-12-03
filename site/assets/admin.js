/* =========================================================
   Menu manager: the owner adds products, prices and details.
   Changes are saved to the website itself, so every customer
   sees them immediately after saving.
   ========================================================= */
(function () {
  "use strict";

  var LOCAL_KEY = "hotel_menu_offline_v1";
  var PIN_KEY = "hotel_admin_pin";
  var MENU = null;
  var PIN = "";
  var OFFLINE = false;
  var editing = null; // { catId, itemId }

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function toast(msg) {
    var el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove("show"); }, 2400);
  }
  function uid(prefix) {
    return (prefix || "i") + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  }

  /* ---------------- talking to the site ---------------- */
  function api(path, body) {
    var opts = body
      ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
      : { cache: "no-store" };
    return fetch("/api/" + path, opts).then(function (res) {
      var type = res.headers.get("content-type") || "";
      if (type.indexOf("application/json") === -1) return null;
      return res.json().then(function (data) {
        data._status = res.status;
        return data;
      });
    }).catch(function () { return null; });
  }

  function loadLocal() {
    return fetch("assets/menu.json", { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (base) {
        var saved = null;
        try { saved = JSON.parse(localStorage.getItem(LOCAL_KEY) || "null"); } catch (e) { saved = null; }
        return saved && saved.categories ? saved : base;
      });
  }

  /* ---------------- hotel details ---------------- */
  function emptyMenu() {
    return { hotel: { name: "", tagline: "", phone: "", whatsapp: "", currency: "₹", address: "", hours: "" }, categories: [] };
  }

  function fillHotel() {
    var h = MENU.hotel || (MENU.hotel = {});
    $("#fName").value = h.name || "";
    $("#fTag").value = h.tagline || "";
    $("#fWa").value = h.whatsapp || "";
    $("#fPhone").value = h.phone || "";
    $("#fCurrency").value = h.currency || "₹";
    $("#fAddress").value = h.address || "";
    $("#fHours").value = h.hours || "";
    $("#fPin").value = PIN;
    $("#modeNote").textContent = OFFLINE
      ? "Preview mode: changes stay on this device. They go live once the site is published with its database."
      : "Saved straight to your website. Every customer sees your menu right after you save.";
  }

  function readHotel() {
    var h = MENU.hotel || (MENU.hotel = {});
    h.name = $("#fName").value.trim();
    h.tagline = $("#fTag").value.trim();
    h.whatsapp = $("#fWa").value.replace(/\D/g, "");
    h.phone = $("#fPhone").value.trim();
    h.currency = $("#fCurrency").value.replace(/[0-9\s.,]/g, "").slice(0, 4) || "₹";
    h.address = $("#fAddress").value.trim();
    h.hours = $("#fHours").value.trim();
    MENU.hotel.adminPin = $("#fPin").value.trim().slice(0, 24) || PIN;
  }

  /* ---------------- tables ---------------- */
  function ensureTables() {
    var list = Array.isArray(MENU.tables) ? MENU.tables : [];
    MENU.tables = [1, 2, 3, 4].map(function (n) {
      var found = null;
      list.forEach(function (t) { if (t && Number(t.n) === n) found = t; });
      return {
        n: n,
        status: found && found.status === "reserved" ? "reserved" : "available",
        guest: (found && found.guest) || "",
        mobile: (found && found.mobile) || ""
      };
    });
  }

  function renderTables() {
    ensureTables();
    $("#tables").innerHTML = MENU.tables.map(function (t) {
      return '<div class="table-row' + (t.status === "reserved" ? " is-reserved" : "") + '" data-n="' + t.n + '">'
        + '<div class="table-row-head"><strong>Table ' + t.n + "</strong>"
        + '<div class="seg">'
        + '<button type="button" data-status="available" class="' + (t.status !== "reserved" ? "active" : "") + '">Available</button>'
        + '<button type="button" data-status="reserved" class="' + (t.status === "reserved" ? "active" : "") + '">Reserved</button>'
        + "</div></div>"
        + '<div class="row">'
        + '<input class="input" data-field="guest" maxlength="60" placeholder="Reserved for (name)" value="' + esc(t.guest) + '">'
        + '<input class="input" data-field="mobile" inputmode="tel" maxlength="20" placeholder="Mobile number" value="' + esc(t.mobile) + '">'
        + "</div></div>";
    }).join("");
  }

  function tableByRow(row) {
    var n = Number(row.getAttribute("data-n"));
    var found = null;
    (MENU.tables || []).forEach(function (t) { if (t.n === n) found = t; });
    return found;
  }

  function bindTables() {
    $("#tables").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-status]");
      if (!btn) return;
      var row = btn.closest(".table-row");
      var table = tableByRow(row);
      if (!table) return;
      table.status = btn.getAttribute("data-status");
      row.classList.toggle("is-reserved", table.status === "reserved");
      Array.prototype.forEach.call(row.querySelectorAll("[data-status]"), function (b) {
        b.classList.toggle("active", b === btn);
      });
      persist(table.status === "reserved"
        ? "Table " + table.n + " is reserved"
        : "Table " + table.n + " is available");
    });

    $("#tables").addEventListener("change", function (e) {
      var field = e.target.closest("[data-field]");
      if (!field) return;
      var table = tableByRow(field.closest(".table-row"));
      if (!table) return;
      if (field.getAttribute("data-field") === "guest") {
        table.guest = field.value.slice(0, 60);
      } else {
        table.mobile = field.value.replace(/\D/g, "").slice(0, 20);
      }
      persist("Table details saved");
    });
  }

  /* ---------------- products ---------------- */
  function fillCatSelect(selected) {
    var sel = $("#pCat");
    var cats = MENU.categories || [];
    if (!cats.length) {
      sel.innerHTML = '<option value="">No category yet - name one below</option>';
      return;
    }
    sel.innerHTML = cats.map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.name) + "</option>";
    }).join("");
    if (selected) sel.value = selected;
  }

  function renderList() {
    var total = 0;
    var html = "";
    (MENU.categories || []).forEach(function (cat) {
      if (!cat.items || !cat.items.length) return;
      html += '<h3 style="font-size:13px;margin:18px 0 4px;font-family:var(--sans);letter-spacing:.06em;color:var(--muted);text-transform:uppercase">'
        + (cat.emoji || "") + " " + esc(cat.name) + "</h3>";
      cat.items.forEach(function (item) {
        total++;
        html += '<div class="admin-item">'
          + '<div class="ai-main"><h4>' + esc(item.name)
          + (item.available === false ? ' <span class="pill-off">hidden</span>' : "")
          + "</h4><small>" + (MENU.hotel.currency || "₹") + " " + esc(item.price) + " · "
          + (item.veg === false ? "non-veg" : "veg") + (item.desc ? " · " + esc(item.desc) : "") + "</small></div>"
          + '<button class="mini-btn" type="button" data-edit="' + esc(item.id) + '" data-cat="' + esc(cat.id) + '">Edit</button>'
          + '<button class="mini-btn" type="button" data-toggle="' + esc(item.id) + '" data-cat="' + esc(cat.id) + '">'
          + (item.available === false ? "Show" : "Hide") + "</button>"
          + '<button class="mini-btn danger" type="button" data-del="' + esc(item.id) + '" data-cat="' + esc(cat.id) + '">Delete</button>'
          + "</div>";
      });
    });
    $("#productList").innerHTML = html || '<div class="notice">Your menu is empty. Add your first product above — it will show on the customer menu right away.</div>';
    $("#countLine").textContent = total + " product" + (total === 1 ? "" : "s") + " in your menu";
  }

  function renderAll() {
    fillHotel();
    renderTables();
    fillCatSelect();
    renderList();
  }

  function findCat(id) {
    var found = null;
    (MENU.categories || []).forEach(function (c) { if (c.id === id) found = c; });
    return found;
  }

  function resetForm() {
    editing = null;
    $("#pName").value = "";
    $("#pPrice").value = "";
    $("#pDesc").value = "";
    $("#pNewCat").value = "";
    $("#pVeg").checked = true;
    $(    "#formTitle").textContent = "3. Add a product";
    $("#saveProduct").textContent = "Add product";
    $("#cancelEdit").hidden = true;
    fillCatSelect();
  }

  function saveProduct() {
    var name = $("#pName").value.trim();
    var price = parseFloat(String($("#pPrice").value).replace(/[^0-9.]/g, ""));
    if (!name) { toast("Please write the product name"); $("#pName").focus(); return; }
    if (isNaN(price) || price < 0) { toast("Please enter a valid price"); $("#pPrice").focus(); return; }

    if (!MENU.categories) MENU.categories = [];
    var newCatName = $("#pNewCat").value.trim();
    var catId = $("#pCat").value;

    if (newCatName) {
      catId = "cat_" + newCatName.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 24);
      if (!findCat(catId)) {
        MENU.categories.push({ id: catId, name: newCatName, emoji: "🍽", items: [] });
      }
    }
    if (!catId) {
      toast("Please name a category first");
      $("#pNewCat").focus();
      return;
    }
    var cat = findCat(catId);
    if (!cat) { toast("Please choose a category"); return; }
    if (!cat.items) cat.items = [];

    var payload = {
      name: name,
      price: price,
      desc: $("#pDesc").value.trim(),
      veg: $("#pVeg").checked,
      available: true
    };
    var wasEditing = !!editing;

    if (editing) {
      var oldCat = findCat(editing.catId);
      var idx = -1;
      if (oldCat) idx = oldCat.items.findIndex(function (i) { return i.id === editing.itemId; });
      if (idx >= 0) {
        var previous = oldCat.items[idx];
        payload.id = previous.id;
        payload.available = previous.available !== false;
        oldCat.items.splice(idx, 1);
        cat.items.push(payload);
      }
    } else {
      payload.id = uid("p");
      cat.items.push(payload);
    }

    resetForm();
    renderList();
    persist(wasEditing ? "Product updated" : "Product added");
  }

  /* ---------------- saving ---------------- */
  function persist(message) {
    readHotel();
    if (OFFLINE) {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(MENU));
      if (message) toast(message + " (this device only)");
      return;
    }
    return api("save", { pin: PIN, menu: MENU }).then(function (res) {
      if (res && res.ok) {
        if (res.pin) {
          PIN = res.pin;
          sessionStorage.setItem(PIN_KEY, PIN);
          $("#fPin").value = PIN;
        }
        toast(message || "Saved to your website");
      } else if (res && res._status === 401) {
        toast("Your menu code changed. Please reload this page.");
      } else {
        toast("Could not save. Check your connection and try again.");
      }
    });
  }

  function bindList() {
    $("#productList").addEventListener("click", function (e) {
      var edit = e.target.closest("[data-edit]");
      var del = e.target.closest("[data-del]");
      var toggle = e.target.closest("[data-toggle]");

      if (edit) {
        var cat = findCat(edit.getAttribute("data-cat"));
        if (!cat) return;
        var item = cat.items.find(function (i) { return i.id === edit.getAttribute("data-edit"); });
        if (!item) return;
        editing = { catId: cat.id, itemId: item.id };
        $("#pName").value = item.name;
        $("#pPrice").value = item.price;
        $("#pDesc").value = item.desc || "";
        $("#pVeg").checked = item.veg !== false;
        $("#pNewCat").value = "";
        fillCatSelect(cat.id);
        $("#formTitle").textContent = "3. Edit product";
        $("#saveProduct").textContent = "Save product";
        $("#cancelEdit").hidden = false;
        $("#formCard").scrollIntoView({ behavior: "smooth", block: "start" });
      }

      if (del) {
        var c2 = findCat(del.getAttribute("data-cat"));
        if (!c2) return;
        var id2 = del.getAttribute("data-del");
        var it = c2.items.find(function (i) { return i.id === id2; });
        if (!it) return;
        if (!confirm('Delete "' + it.name + '" from the menu?')) return;
        c2.items = c2.items.filter(function (i) { return i.id !== id2; });
        renderList();
        persist("Product deleted");
      }

      if (toggle) {
        var c3 = findCat(toggle.getAttribute("data-cat"));
        if (!c3) return;
        var id3 = toggle.getAttribute("data-toggle");
        var it3 = c3.items.find(function (i) { return i.id === id3; });
        if (!it3) return;
        it3.available = it3.available === false;
        renderList();
        persist(it3.available === false ? "Hidden from customers" : "Showing again");
      }
    });
  }

  function bind() {
    // Typing over an old amount should replace it, not add to it.
    $("#pPrice").addEventListener("focus", function () { this.select(); });
    $("#fCurrency").addEventListener("input", function () {
      var clean = this.value.replace(/[0-9\s.,]/g, "").slice(0, 4);
      if (clean !== this.value) this.value = clean;
    });
    $("#saveProduct").addEventListener("click", saveProduct);
    $("#cancelEdit").addEventListener("click", resetForm);
    $("#saveAll").addEventListener("click", function () { persist("Hotel details saved"); });

    $("#exportBtn").addEventListener("click", function () {
      readHotel();
      var blob = new Blob([JSON.stringify(MENU, null, 2)], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "menu-backup.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      toast("Backup file downloaded");
    });

    bindTables();
    bindList();
  }

  /* ---------------- gate ---------------- */
  function openApp() {
    $("#gate").hidden = true;
    $("#adminApp").hidden = false;
    renderAll();
    bind();
  }

  function tryGate() {
    var pin = $("#pin").value.trim();
    if (!pin) { toast("Please enter your menu code"); return; }

    if (OFFLINE) {
      var expected = String((MENU.hotel && MENU.hotel.adminPin) || "1234");
      if (pin !== expected) { toast("Wrong code, please try again"); return; }
      return enter(pin);
    }

    api("verify", { pin: pin }).then(function (res) {
      if (res && res.ok) enter(pin);
      else if (res) toast("Wrong code, please try again");
      else toast("Could not reach the site. Check your internet.");
    });
  }

  function enter(pin) {
    PIN = pin;
    sessionStorage.setItem(PIN_KEY, PIN);
    sessionStorage.setItem("hotel_admin_ok", "1");
    openApp();
  }

  /* ---------------- boot ---------------- */
  api("menu").then(function (serverMenu) {
    if (serverMenu) {
      OFFLINE = false;
      MENU = serverMenu;
      if (!MENU.hotel) MENU.hotel = {};
    } else {
      OFFLINE = true;
      return loadLocal().then(function (localMenu) {
        MENU = localMenu || emptyMenu();
        if (!MENU.hotel) MENU.hotel = {};
      });
    }
  }).then(function () {
    var remembered = sessionStorage.getItem("hotel_admin_ok") === "1"
      ? sessionStorage.getItem("PIN_KEY") : null;
    if (remembered) {
      PIN = remembered;
      openApp();
      return;
    }
    $("#gateBtn").addEventListener("click", tryGate);
    $("#pin").addEventListener("keydown", function (e) { if (e.key === "Enter") tryGate(); });
    $("#pin").focus();
  }).catch(function () {
    $("#pin").placeholder = "Could not load";
  });
})();
