# Hotel menu & table ordering site

A small restaurant website where guests scan a QR code on their table, browse the menu and send their order to the owner's WhatsApp. The owner manages everything from a password-protected page.

## Pages

- `site/index.html` - customer menu, table picker, cart and order sending
- `site/admin.html` - owner page: hotel details, tables, products and prices (password protected)
- `site/qr.html` - printable QR codes for Table 1 to Table 4

## How it works

- `worker.js` is a Cloudflare Worker that serves the pages in `site/` and a small JSON API:
  - `GET /api/menu` - the saved menu
  - `POST /api/verify` - check the owner password
  - `POST /api/save` - save the menu (password required)
- The menu is stored in a D1 database (`settings` table) so owner changes appear for every visitor straight away.
- Orders are sent as a WhatsApp message to the number set in the owner page.
- `site/assets/menu.json` is only a fallback used when the API is not reachable (for example when opening the files directly).
- `deploy.manifest.json` describes the Worker and its static assets for deployment.

## Notes

- The owner password is stored in the database. On a brand new database the first password is `1234`, and it should be changed from the owner page.
- `site/qr.html` loads the [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) library from jsDelivr to draw the table QR codes in the browser.
- `site/assets/hero.jpg` is the hero photo on the customer page. The file here is a small preview copy; the live site uses the full size photo.
