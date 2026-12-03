/* =========================================================
   Worker: serves the menu site + a small API that stores
   the menu the owner creates in the manager page.
   ========================================================= */

const DEFAULT_MENU = {
  hotel: {
    name: "",
    tagline: "",
    phone: "",
    whatsapp: "",
    currency: "\u20b9",
    address: "",
    hours: ""
  },
  categories: [],
  tables: []
};

function defaultTables() {
  return [1, 2, 3, 4].map(function (n) {
    return { n: n, status: "available", guest: "", mobile: "" };
  });
}

let schemaReady = false;

async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)"
  ).run();
  schemaReady = true;
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

async function readSetting(env, key) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first();
  return row ? row.value : null;
}

async function writeSetting(env, key, value) {
  await env.DB.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) " +
    "ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).bind(key, value).run();
}

function text(value, max) {
  return String(value == null ? "" : value).slice(0, max);
}

function cleanMenu(input) {
  const h = (input && input.hotel) || {};
  const hotel = {
    name: text(h.name, 80),
    tagline: text(h.tagline, 120),
    phone: text(h.phone, 30),
    whatsapp: text(h.whatsapp, 20).replace(/\D/g, ""),
    // Currency must be a symbol only: a stray number here would be
    // glued in front of every price ("\u20b9100" + "50" = "\u20b910050").
    currency: (text(h.currency, 12).replace(/[0-9\s.,]/g, "").slice(0, 4)) || "\u20b9",
    address: text(h.address, 160),
    hours: text(h.hours, 80)
  };

  const cats = Array.isArray(input && input.categories) ? input.categories : [];
  const categories = cats.slice(0, 30).map(function (cat, ci) {
    const items = Array.isArray(cat.items) ? cat.items : [];
    return {
      id: text(cat.id, 40) || "cat" + ci,
      name: text(cat.name, 60) || "Menu",
      emoji: Array.from(text(cat.emoji, 8) || "\ud83c\udf7d").slice(0, 2).join(""),
      items: items.slice(0, 200).map(function (item, ii) {
        return {
          id: text(item.id, 40) || "item" + ci + "_" + ii,
          name: text(item.name, 90),
          desc: text(item.desc, 240),
          price: Math.max(0, Number(item.price) || 0),
          veg: item.veg !== false,
          available: item.available !== false
        };
      }).filter(function (item) { return item.name; })
    };
  });

  const rawTables = Array.isArray(input && input.tables) ? input.tables : [];
  const tables = [1, 2, 3, 4].map(function (n) {
    let found = {};
    rawTables.forEach(function (t) {
      if (t && Number(t.n) === n) found = t;
    });
    return {
      n: n,
      status: found.status === "reserved" ? "reserved" : "available",
      guest: text(found.guest, 60),
      mobile: text(found.mobile, 20).replace(/\D/g, "")
    };
  });

  return { hotel: hotel, categories: categories, tables: tables };
}

async function handleApi(request, env, url) {
  await ensureSchema(env);
  const path = url.pathname;

  if (path === "/api/menu" && request.method === "GET") {
    const raw = await readSetting(env, "menu");
    let menu = DEFAULT_MENU;
    if (raw) {
      try { menu = JSON.parse(raw); } catch (e) { menu = DEFAULT_MENU; }
    }
    return json(cleanMenu(menu));
  }

  if (request.method === "POST" && (path === "/api/verify" || path === "/api/save")) {
    const raw = await request.text();
    if (raw.length > 400000) return json({ error: "too large" }, 413);

    let payload = null;
    try { payload = JSON.parse(raw); } catch (e) { return json({ error: "bad request" }, 400); }
    if (!payload || typeof payload !== "object") return json({ error: "bad request" }, 400);

    const storedPin = (await readSetting(env, "pin")) || "1234";
    if (String(payload.pin || "") !== storedPin) {
      return json({ ok: false, error: "wrong code" }, 401);
    }

    if (path === "/api/verify") return json({ ok: true });

    const menu = cleanMenu(payload.menu || {});
    let newPin = storedPin;
    const wanted = String(
      (payload.menu && payload.menu.hotel && payload.menu.hotel.adminPin) || ""
    ).trim().slice(0, 24);

    if (wanted.length >= 4 && wanted !== storedPin) {
      await writeSetting(env, "pin", wanted);
      newPin = wanted;
    }

    await writeSetting(env, "menu", JSON.stringify(menu));
    return json({ ok: true, pin: newPin });
  }

  return json({ error: "not found" }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.indexOf("/api/") === 0) {
      try {
        return await handleApi(request, env, url);
      } catch (e) {
        return json({ error: "server" }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  }
};
