/* =========================================================
   Build the four table QR codes from the current site address
   ========================================================= */
(function () {
  "use strict";

  var TABLES = 4;
  var $ = function (s, r) { return (r || document).querySelector(s); };

  function toast(msg) {
    var el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove("show"); }, 2000);
  }

  // Site root: strip the file name, keep any folder the site lives in
  function siteBase() {
    return location.origin + location.pathname.replace(/[^/]*$/, "");
  }

  function tableUrl(n) {
    return siteBase() + "?table=" + n;
  }

  function buildQr(text) {
    var qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    return qr;
  }

  function downloadPng(qr, name) {
    var count = qr.getModuleCount();
    var cell = 12;
    var pad = 48;
    var size = count * cell + pad * 2;
    var canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#143026";
    for (var r = 0; r < count; r++) {
      for (var c = 0; c < count; c++) {
        if (qr.isDark(r, c)) ctx.fillRect(pad + c * cell, pad + r * cell, cell, cell);
      }
    }
    var link = document.createElement("a");
    link.download = name;
    link.href = canvas.toDataURL("image/png");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast("QR code image downloaded");
  }

  function render() {
    var grid = $("#qrGrid");
    var html = "";
    for (var n = 1; n <= TABLES; n++) {
      var url = tableUrl(n);
      var qr = buildQr(url);
      var svg = qr.createSvgTag({ cellSize: 4, margin: 6, scalable: true });
      html += '<div class="qr-card" data-table="' + n + '">'
        + "<h3>Table " + n + "</h3>"
        + '<p class="qr-sub">Scan to see the menu &amp; order</p>'
        + '<div class="qr-box">' + svg + "</div>"
        + '<p class="qr-url">' + url + "</p>"
        + '<div class="qr-actions no-print">'
        + '<button class="mini-btn" type="button" data-png="' + n + '">Download image</button>'
        + '<button class="mini-btn" type="button" data-open="' + n + '">Test link</button>'
        + "</div></div>";
    }
    grid.innerHTML = html;

    grid.addEventListener("click", function (e) {
      var png = e.target.closest("[data-png]");
      var open = e.target.closest("[data-open]");
      if (png) {
        var n = png.getAttribute("data-png");
        downloadPng(buildQr(tableUrl(n)), "table-" + n + "-qr.png");
      }
      if (open) {
        window.open(tableUrl(open.getAttribute("data-open")), "_blank");
      }
    });
  }

  $("#printBtn").addEventListener("click", function () { window.print(); });

  render();
})();
