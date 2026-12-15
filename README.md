# AZ Fashion

Online store for AZ Fashion (women's clothing, Lebanon) with a built-in admin dashboard.

## What's included
- **Storefront**: Christmas-themed home page (snow, countdown, festive colours), collection, product pages, bag and checkout.
- **Checkout**: cash on delivery, USD, delivery all over Lebanon. Orders are saved to the dashboard, and the customer can then send the order to WhatsApp (+961 81 785 025) in one tap.
- **Dashboard** (`/admin`):
  - Live visitors on the site right now (updates every few seconds), plus visitors today
  - Calendar of visitors, orders and sales for each day
  - Orders: change status (new, confirmed, delivered, cancelled) and message the customer on WhatsApp
  - Products (CMS): add or edit photos, prices, sale price, sizes, colours, stock and featured items
  - Settings: contact details, delivery fee, announcement bar, **Christmas mode on/off**, password
- **Privacy Policy** (`/privacy`) and **Terms of Use** (`/terms`), linked in the footer and at checkout.

## Run it
```bash
npm install
ADMIN_PASSWORD='choose-a-strong-password' npm start
```
Open http://localhost:3000 for the store and http://localhost:3000/admin for the dashboard.
If you start without `ADMIN_PASSWORD`, a random password is printed in the console on first run.

## Data
Everything is stored in `data/db.json`, and uploaded photos go in `data/uploads/`. Both are created on first run and are not in git, so **back up the `data/` folder**.
Set `DATA_DIR` to keep data somewhere else, for example on a host's persistent disk.

## Hosting
This needs a host that runs Node.js and has a persistent disk (Render, Railway, a small VPS, etc.). The domain can be connected at the end.
