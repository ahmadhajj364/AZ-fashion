// AZ Fashion — store + admin dashboard server
// Storage is a single JSON file (data/db.json); product photos live in data/uploads.

const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const SEED_DIR = path.join(__dirname, 'data', 'seed');
const TZ = 'Asia/Beirut';

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---------- storage ----------
const DEFAULT_SETTINGS = {
  storeName: 'AZ Fashion',
  whatsapp: '96181785025',
  phoneDisplay: '+961 81 785 025',
  instagram: '',
  email: '',
  address: 'Lebanon',
  currency: 'USD',
  deliveryFee: 4,
  freeDeliveryOver: 0,
  deliveryDays: '2–4 working days',
  announcement: 'Holiday Edit now online · Cash on delivery all over Lebanon',
  christmasMode: true,
  metaPixelId: '',
  tiktokPixelId: '',
  googleTagId: '',
  content: { heroImage: '/uploads/check-jacket-cream.jpg', aboutImage: '/uploads/dot-set-beige.jpg' },
};
const CONTENT_KEYS = ['heroLabel', 'heroTitle', 'heroText', 'heroButton', 'heroImage', 'aboutLabel', 'aboutTitle', 'aboutText', 'aboutImage', 'helpTitle', 'helpText'];

function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
}
function checkPassword(pw, stored) {
  if (!stored) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(pw, salt, 64);
  const real = Buffer.from(hash, 'hex');
  return real.length === test.length && crypto.timingSafeEqual(real, test);
}

function seedProducts() {
  let list = [];
  try { list = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'products.json'), 'utf8')); } catch { return []; }
  const url = (f) => '/uploads/' + f;
  return list.map((p, i) => ({
    id: 'p_' + crypto.randomBytes(4).toString('hex'),
    description: '', comparePrice: 0, sizes: ['S', 'M', 'L'], inStock: true, featured: false,
    status: 'active', sku: '', trackStock: false, stock: {}, order: i,
    ...p,
    images: p.images.map(url),
    colorImages: Object.fromEntries(Object.entries(p.colorImages || {}).map(([c, f]) => [c, url(f)])),
    createdAt: new Date(Date.now() - i * 1000).toISOString(),
  }));
}

function load() {
  if (fs.existsSync(DB_FILE)) {
    const db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    db.settings = { ...DEFAULT_SETTINGS, ...db.settings };
    db.settings.content ||= {};
    for (const p of db.products) { p.status ||= 'active'; p.stock ||= {}; p.trackStock ??= false; p.sku ??= ''; p.colorImages ||= {}; }
    return db;
  }
  // first run: copy the starter photos and products from data/seed
  for (const f of fs.existsSync(SEED_DIR) ? fs.readdirSync(SEED_DIR) : []) {
    if (f.endsWith('.jpg')) fs.copyFileSync(path.join(SEED_DIR, f), path.join(UPLOAD_DIR, f));
  }
  return {
    settings: { ...DEFAULT_SETTINGS },
    adminHash: null,
    products: seedProducts(),
    orders: [],
    visits: {},
    orderSeq: 1000,
  };
}

let db = load();
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, DB_FILE);
  }, 200);
}

if (process.env.ADMIN_PASSWORD) {
  if (!checkPassword(process.env.ADMIN_PASSWORD, db.adminHash)) db.adminHash = hashPassword(process.env.ADMIN_PASSWORD);
} else if (!db.adminHash) {
  const pw = crypto.randomBytes(6).toString('base64url');
  db.adminHash = hashPassword(pw);
  console.log('\n  First run: dashboard password is  ' + pw + '\n  (change it in Dashboard → Settings, or set ADMIN_PASSWORD)\n');
}
save();

// ---------- helpers ----------
const dayKey = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD
const clean = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const isBot = (ua = '') => /bot|crawl|spider|slurp|preview|headless|lighthouse/i.test(ua);

function publicSettings() {
  const { storeName, whatsapp, phoneDisplay, instagram, email, address, currency, deliveryFee, freeDeliveryOver, deliveryDays, announcement, christmasMode, metaPixelId, tiktokPixelId, googleTagId } = db.settings;
  return { storeName, whatsapp, phoneDisplay, instagram, email, address, currency, deliveryFee, freeDeliveryOver, deliveryDays, announcement, christmasMode, metaPixelId, tiktokPixelId, googleTagId, content: db.settings.content || {} };
}

// simple per-IP rate limiter
const hits = new Map();
function limit(key, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(key, arr);
  return arr.length > max;
}

// ---------- live visitors ----------
const live = new Map(); // visitorId -> { seen, path }
const LIVE_WINDOW = 40_000;
function liveSnapshot() {
  const now = Date.now();
  const pages = {};
  for (const [id, v] of live) {
    if (now - v.seen > LIVE_WINDOW) { live.delete(id); continue; }
    pages[v.path] = (pages[v.path] || 0) + 1;
  }
  return { live: live.size, pages, today: (db.visits[dayKey()] || {}).v || 0 };
}
const sseClients = new Set();
function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) res.write(msg);
}
setInterval(() => sseClients.size && broadcast('live', liveSnapshot()), 3000);

// ---------- app ----------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '200kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// --- public API ---
app.get('/api/settings', (req, res) => res.json(publicSettings()));

// ---------- stock ----------
// trackStock off = unlimited. With sizes, stock is counted per size; without, under the key '_'.
const stockKey = (p, size) => (p.sizes.length ? size : '_');
const stockLeft = (p, size) => (p.trackStock ? Math.max(0, parseInt(p.stock[stockKey(p, size)], 10) || 0) : Infinity);
function moveStock(order, dir) {
  for (const it of order.items) {
    const p = db.products.find((x) => x.id === it.productId);
    if (!p || !p.trackStock) continue;
    const k = stockKey(p, it.size);
    p.stock[k] = Math.max(0, (parseInt(p.stock[k], 10) || 0) + dir * it.qty);
  }
}
const sortProducts = (list) => list.slice().sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (b.featured - a.featured) || b.createdAt.localeCompare(a.createdAt));
function publicProduct(p) {
  const soldOut = p.trackStock ? p.sizes.filter((s) => stockLeft(p, s) <= 0) : [];
  const anyLeft = !p.trackStock || (p.sizes.length ? soldOut.length < p.sizes.length : stockLeft(p, '') > 0);
  const { id, name, description, price, comparePrice, category, sizes, colors, images, featured, createdAt, fit = 'true' } = p;
  const colorImages = Object.fromEntries(Object.entries(p.colorImages || {}).filter(([c]) => colors.includes(c)));
  return { id, name, description, price, comparePrice, category, sizes, colors, images, colorImages, featured, fit, createdAt, inStock: p.inStock && anyLeft, soldOut };
}
const isLive = (p) => p.status !== 'draft';

app.get('/api/products', (req, res) => {
  res.json(sortProducts(db.products.filter(isLive)).map(publicProduct));
});
app.get('/api/products/:id', (req, res) => {
  const p = db.products.find((x) => x.id === req.params.id && isLive(x));
  p ? res.json(publicProduct(p)) : res.status(404).json({ error: 'Not found' });
});

app.post('/api/track', (req, res) => {
  const vid = clean(req.body.vid, 40);
  if (!vid || isBot(req.get('user-agent'))) return res.json({ ok: true });
  const k = dayKey();
  const day = (db.visits[k] ||= { v: 0, pv: 0, ids: {} });
  day.pv++;
  if (!day.ids[vid]) { day.ids[vid] = 1; day.v++; }
  live.set(vid, { seen: Date.now(), path: clean(req.body.path, 120) || '/' });
  // keep visitor id lists for today and yesterday only (counts are kept forever)
  for (const key of Object.keys(db.visits)) if (key < dayKey(new Date(Date.now() - 2 * 864e5))) delete db.visits[key].ids;
  save();
  res.json({ ok: true });
});
app.post('/api/ping', (req, res) => {
  const vid = clean(req.body.vid, 40);
  if (vid && !isBot(req.get('user-agent'))) live.set(vid, { seen: Date.now(), path: clean(req.body.path, 120) || '/' });
  res.json({ ok: true });
});
app.post('/api/leave', express.text({ type: '*/*' }), (req, res) => {
  try { live.delete(clean(JSON.parse(req.body).vid, 40)); } catch {}
  res.end();
});

app.post('/api/orders', (req, res) => {
  if (limit('order:' + req.ip, 8, 10 * 60_000)) return res.status(429).json({ error: 'Too many orders, please try again later.' });
  const b = req.body || {};
  const customer = {
    name: clean(b.name, 80),
    phone: clean(b.phone, 30),
    region: clean(b.region, 40),
    city: clean(b.city, 80),
    address: clean(b.address, 300),
    notes: clean(b.notes, 500),
  };
  if (!customer.name || !customer.phone || !customer.region || !customer.city || !customer.address)
    return res.status(400).json({ error: 'Please fill in your name, phone, region, city and address.' });
  if (!/^[+\d][\d\s-]{6,}$/.test(customer.phone)) return res.status(400).json({ error: 'Please enter a valid phone number.' });
  if (!b.acceptTerms) return res.status(400).json({ error: 'Please accept the Terms of Use and Privacy Policy.' });

  const items = [];
  for (const it of Array.isArray(b.items) ? b.items.slice(0, 50) : []) {
    const p = db.products.find((x) => x.id === it.productId);
    const qty = Math.min(20, Math.max(1, parseInt(it.qty, 10) || 1));
    if (!p || !isLive(p)) return res.status(400).json({ error: 'A product in your bag is no longer available.' });
    if (!p.inStock) return res.status(400).json({ error: `"${p.name}" is out of stock.` });
    const size = clean(it.size, 20);
    if (p.sizes.length && !p.sizes.includes(size)) return res.status(400).json({ error: `Please choose a size for "${p.name}".` });
    items.push({ productId: p.id, name: p.name, price: p.price, qty, size, color: clean(it.color, 40), image: (p.colorImages || {})[clean(it.color, 40)] || p.images[0] || '' });
  }
  if (!items.length) return res.status(400).json({ error: 'Your bag is empty.' });
  // check stock for each product + size, counting repeated lines together
  const want = {};
  for (const i of items) want[i.productId + '|' + i.size] = (want[i.productId + '|' + i.size] || 0) + i.qty;
  for (const [k, n] of Object.entries(want)) {
    const [pid, size] = k.split('|');
    const p = db.products.find((x) => x.id === pid);
    const left = stockLeft(p, size);
    if (n > left) return res.status(400).json({ error: left ? `Only ${left} left of "${p.name}"${size ? ' in size ' + size : ''}. Please reduce the quantity.` : `"${p.name}"${size ? ' in size ' + size : ''} just sold out.` });
  }

  const s = db.settings;
  const subtotal = items.reduce((t, i) => t + i.price * i.qty, 0);
  const delivery = s.freeDeliveryOver > 0 && subtotal >= s.freeDeliveryOver ? 0 : Number(s.deliveryFee) || 0;
  const order = {
    id: 'o_' + crypto.randomBytes(5).toString('hex'),
    number: ++db.orderSeq,
    createdAt: new Date().toISOString(),
    day: dayKey(),
    customer,
    items,
    subtotal,
    delivery,
    total: subtotal + delivery,
    payment: 'Cash on delivery',
    status: 'new',
    stockTaken: true,
  };
  moveStock(order, -1);
  db.orders.unshift(order);
  save();
  broadcast('order', { number: order.number, name: customer.name, total: order.total });
  res.json({ ok: true, order: { number: order.number, items, subtotal, delivery, total: order.total, customer } });
});

// --- admin auth ---
const sessions = new Map(); // token -> expiry
const SESSION_MS = 7 * 864e5;
function getCookie(req, name) {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|; )' + name + '=([^;]+)'));
  return m && decodeURIComponent(m[1]);
}
function requireAdmin(req, res, next) {
  const t = getCookie(req, 'az_admin');
  const exp = t && sessions.get(t);
  if (exp && exp > Date.now()) return next();
  res.status(401).json({ error: 'Please log in.' });
}
app.post('/api/admin/login', (req, res) => {
  if (limit('login:' + req.ip, 10, 15 * 60_000)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  if (!checkPassword(String(req.body.password || ''), db.adminHash)) return res.status(401).json({ error: 'Wrong password.' });
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + SESSION_MS);
  const secure = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `az_admin=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${secure}`);
  res.json({ ok: true });
});
app.post('/api/admin/logout', (req, res) => {
  sessions.delete(getCookie(req, 'az_admin'));
  res.setHeader('Set-Cookie', 'az_admin=; Path=/; Max-Age=0');
  res.json({ ok: true });
});
app.use('/api/admin', requireAdmin);
app.get('/api/admin/me', (req, res) => res.json({ ok: true }));

// live visitors stream
app.get('/api/admin/live', (req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.write(`event: live\ndata: ${JSON.stringify(liveSnapshot())}\n\n`);
  sseClients.add(res);
  req.on('close', () => sseClients.delete(res));
});

// calendar stats for a month
app.get('/api/admin/stats', (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : dayKey().slice(0, 7);
  const days = {};
  for (const [k, v] of Object.entries(db.visits)) if (k.startsWith(month)) days[k] = { visitors: v.v, views: v.pv, orders: 0, revenue: 0 };
  for (const o of db.orders) {
    if (!o.day.startsWith(month) || o.status === 'cancelled') continue;
    const d = (days[o.day] ||= { visitors: 0, views: 0, orders: 0, revenue: 0 });
    d.orders++;
    d.revenue += o.total;
  }
  const totals = Object.values(days).reduce((t, d) => ({ visitors: t.visitors + d.visitors, views: t.views + d.views, orders: t.orders + d.orders, revenue: t.revenue + d.revenue }), { visitors: 0, views: 0, orders: 0, revenue: 0 });
  res.json({ month, today: dayKey(), days, totals, newOrders: db.orders.filter((o) => o.status === 'new').length });
});

// orders
app.get('/api/admin/orders', (req, res) => {
  let list = db.orders;
  if (req.query.day) list = list.filter((o) => o.day === req.query.day);
  if (req.query.status) list = list.filter((o) => o.status === req.query.status);
  res.json(list.slice(0, 500));
});
// manual order (phone, WhatsApp, Instagram or in the shop)
app.post('/api/admin/orders', (req, res) => {
  const b = req.body || {};
  const customer = { name: clean(b.name, 80), phone: clean(b.phone, 30), region: clean(b.region, 40), city: clean(b.city, 80), address: clean(b.address, 300), notes: clean(b.notes, 500) };
  if (!customer.name) return res.status(400).json({ error: 'Please write the customer name.' });
  const items = [];
  for (const it of Array.isArray(b.items) ? b.items.slice(0, 50) : []) {
    const p = db.products.find((x) => x.id === it.productId);
    if (!p) continue;
    const size = clean(it.size, 20), color = clean(it.color, 40);
    const price = it.price === '' || it.price == null ? p.price : Math.max(0, Number(it.price) || 0);
    items.push({ productId: p.id, name: p.name, price, qty: Math.min(99, Math.max(1, parseInt(it.qty, 10) || 1)), size, color, image: (p.colorImages || {})[color] || p.images[0] || '' });
  }
  if (!items.length) return res.status(400).json({ error: 'Please add at least one product.' });
  const want = {};
  for (const i of items) want[i.productId + '|' + i.size] = (want[i.productId + '|' + i.size] || 0) + i.qty;
  for (const [k, n] of Object.entries(want)) {
    const [pid, size] = k.split('|');
    const p = db.products.find((x) => x.id === pid);
    if (p.trackStock && n > stockLeft(p, size)) { const left = stockLeft(p, size); return res.status(400).json({ error: left ? `Only ${left} left of "${p.name}"${size ? ' in size ' + size : ''}.` : `"${p.name}"${size ? ' size ' + size : ''} is out of stock. Add stock in Products first.` }); }
  }
  const day = /^\d{4}-\d{2}-\d{2}$/.test(b.day || '') && b.day <= dayKey() ? b.day : dayKey();
  const subtotal = items.reduce((t, i) => t + i.price * i.qty, 0);
  const delivery = Math.max(0, Number(b.delivery) || 0);
  const order = {
    id: 'o_' + crypto.randomBytes(5).toString('hex'),
    number: ++db.orderSeq,
    createdAt: day === dayKey() ? new Date().toISOString() : new Date(day + 'T12:00:00+02:00').toISOString(),
    day, customer, items, subtotal, delivery, total: subtotal + delivery,
    payment: 'Cash on delivery',
    source: ['whatsapp', 'instagram', 'phone', 'shop'].includes(b.source) ? b.source : 'whatsapp',
    status: ['new', 'confirmed', 'delivered'].includes(b.status) ? b.status : 'confirmed',
    stockTaken: true,
  };
  moveStock(order, -1);
  db.orders.unshift(order);
  db.orders.sort((a, c) => c.createdAt.localeCompare(a.createdAt));
  save();
  res.json(order);
});
app.patch('/api/admin/orders/:id', (req, res) => {
  const o = db.orders.find((x) => x.id === req.params.id);
  if (!o) return res.status(404).json({ error: 'Not found' });
  const next = req.body.status;
  if (['new', 'confirmed', 'delivered', 'cancelled'].includes(next) && next !== o.status) {
    if (o.stockTaken && next === 'cancelled') moveStock(o, +1);          // cancelled: put stock back
    if (o.stockTaken && o.status === 'cancelled') moveStock(o, -1);      // un-cancelled: take it again
    o.status = next;
  }
  save();
  res.json(o);
});
app.delete('/api/admin/orders/:id', (req, res) => {
  const o = db.orders.find((x) => x.id === req.params.id);
  if (o && o.stockTaken && o.status !== 'cancelled') moveStock(o, +1);
  db.orders = db.orders.filter((x) => x.id !== req.params.id);
  save();
  res.json({ ok: true });
});

// products (CMS)
function productFromBody(b, base = {}) {
  const list = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map((s) => clean(s, 40)).filter(Boolean);
  return {
    ...base,
    name: clean(b.name, 120) || base.name || 'Untitled',
    description: clean(b.description, 3000),
    price: Math.max(0, Number(b.price) || 0),
    comparePrice: Math.max(0, Number(b.comparePrice) || 0),
    category: clean(b.category, 40),
    sizes: list(b.sizes),
    colors: list(b.colors),
    images: (Array.isArray(b.images) ? b.images : []).filter((u) => typeof u === 'string' && u.startsWith('/uploads/')).slice(0, 10),
    inStock: !!b.inStock,
    featured: !!b.featured,
    status: b.status === 'draft' ? 'draft' : 'active',
    fit: ['small', 'large'].includes(b.fit) ? b.fit : 'true',
    sku: clean(b.sku, 40),
    trackStock: !!b.trackStock,
    colorImages: Object.fromEntries(Object.entries(b.colorImages && typeof b.colorImages === 'object' ? b.colorImages : {}).filter(([c, u]) => typeof u === 'string' && u.startsWith('/uploads/')).slice(0, 30).map(([c, u]) => [clean(c, 40), u])),
    stock: Object.fromEntries(Object.entries(b.stock && typeof b.stock === 'object' ? b.stock : {}).slice(0, 30).map(([k, v]) => [clean(k, 40), Math.max(0, Math.min(99999, parseInt(v, 10) || 0))])),
    updatedAt: new Date().toISOString(),
  };
}
app.get('/api/admin/products', (req, res) => res.json(sortProducts(db.products)));
// save the order products appear in the shop
app.put('/api/admin/products-order', (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
  for (const p of db.products) { const i = ids.indexOf(p.id); p.order = i < 0 ? undefined : i; }
  save();
  res.json({ ok: true });
});
app.post('/api/admin/products', (req, res) => {
  const p = productFromBody(req.body, { id: 'p_' + crypto.randomBytes(4).toString('hex'), createdAt: new Date().toISOString() });
  db.products.push(p);
  save();
  res.json(p);
});
app.put('/api/admin/products/:id', (req, res) => {
  const i = db.products.findIndex((x) => x.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'Not found' });
  db.products[i] = productFromBody(req.body, db.products[i]);
  save();
  res.json(db.products[i]);
});
app.delete('/api/admin/products/:id', (req, res) => {
  db.products = db.products.filter((x) => x.id !== req.params.id);
  save();
  res.json({ ok: true });
});

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, Date.now() + '-' + crypto.randomBytes(4).toString('hex') + (path.extname(file.originalname).toLowerCase().match(/^\.(jpe?g|png|webp|gif|avif)$/) ? path.extname(file.originalname).toLowerCase() : '.jpg')),
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) => cb(null, /^image\/(jpeg|png|webp|gif|avif)$/.test(file.mimetype)),
});
app.post('/api/admin/upload', upload.array('images', 10), (req, res) => {
  res.json({ urls: (req.files || []).map((f) => '/uploads/' + f.filename) });
});

// settings
app.get('/api/admin/settings', (req, res) => res.json(db.settings));
app.put('/api/admin/settings', (req, res) => {
  const b = req.body || {};
  const s = db.settings;
  for (const k of ['storeName', 'phoneDisplay', 'instagram', 'email', 'address', 'deliveryDays', 'announcement']) if (k in b) s[k] = clean(b[k], 300);
  if ('whatsapp' in b) s.whatsapp = String(b.whatsapp).replace(/\D/g, '').slice(0, 15);
  if ('deliveryFee' in b) s.deliveryFee = Math.max(0, Number(b.deliveryFee) || 0);
  if ('freeDeliveryOver' in b) s.freeDeliveryOver = Math.max(0, Number(b.freeDeliveryOver) || 0);
  if ('christmasMode' in b) s.christmasMode = !!b.christmasMode;
  if (b.content && typeof b.content === 'object') {
    const c = {};
    for (const k of CONTENT_KEYS) {
      const v = clean(b.content[k], k.endsWith('Text') ? 1200 : 200);
      if (k.endsWith('Image') ? v.startsWith('/uploads/') : v) c[k] = v;
    }
    s.content = c;
  }
  // pixel ids are injected into pages, so only allow their real formats
  if ('metaPixelId' in b) { const v = String(b.metaPixelId).trim(); if (v && !/^\d{10,20}$/.test(v)) return res.status(400).json({ error: 'The Meta Pixel ID should be 10 to 20 digits.' }); s.metaPixelId = v; }
  if ('tiktokPixelId' in b) { const v = String(b.tiktokPixelId).trim().toUpperCase(); if (v && !/^[A-Z0-9]{10,30}$/.test(v)) return res.status(400).json({ error: 'The TikTok Pixel ID should be letters and numbers only.' }); s.tiktokPixelId = v; }
  if ('googleTagId' in b) { const v = String(b.googleTagId).trim().toUpperCase(); if (v && !/^(G|AW|GT)-[A-Z0-9]{4,20}$/.test(v)) return res.status(400).json({ error: 'The Google tag ID should look like G-XXXXXXX or AW-XXXXXXX.' }); s.googleTagId = v; }
  if (b.newPassword) {
    if (String(b.newPassword).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    db.adminHash = hashPassword(String(b.newPassword));
  }
  save();
  res.json(s);
});

// --- static ---
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html')));
app.use((req, res) => res.status(404).sendFile(path.join(__dirname, 'public', '404.html')));

app.listen(PORT, () => console.log(`AZ Fashion running on http://localhost:${PORT}  (dashboard: /admin)`));
