// Connects the website and dashboard to Supabase.
// The pages call fetch('/api/...') as if there were a server; this file answers
// those calls with Supabase instead, so the site runs as plain files (GitHub Pages).
(() => {
  const cfg = window.AZ_SUPABASE || {};
  if (!cfg.url || !cfg.key) { console.error('AZ: Supabase is not configured'); return; }
  // the dashboard loads the Supabase library (logins, uploads); the shop does not need it
  const sb = window.supabase ? window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'az-dashboard-auth' } }) : null;
  window.AZ_SB = sb;

  const BUCKET = 'az-photos';
  const ROOT = window.AZ_ROOT || '/';
  const realFetch = window.fetch.bind(window);
  const json = (body, status = 200) => new Response(JSON.stringify(body ?? null), { status, headers: { 'Content-Type': 'application/json' } });
  const msgOf = (e) => (e && (e.message || e.error_description || e.msg)) || 'Something went wrong. Please try again.';
  const isLoginErr = (e) => e && (e.code === '42501' || e.code === 'PGRST301' || /log in|JWT/i.test(e.message || ''));
  const fail = (e) => json({ error: isLoginErr(e) ? 'Please log in.' : msgOf(e) }, isLoginErr(e) ? 401 : 400);
  const clean = (v, max = 500) => String(v ?? '').trim().slice(0, max);
  const okImg = (u) => typeof u === 'string' && (/^https:\/\//.test(u) || /^data\/seed\/[\w.-]+$/.test(u));
  const isBot = /bot|crawl|spider|slurp|preview|headless|lighthouse/i.test(navigator.userAgent) || navigator.webdriver;

  // page path without the site folder: /AZ-fashion/product.html -> /product
  const pagePath = () => {
    let p = location.pathname;
    if (p.startsWith(ROOT)) p = '/' + p.slice(ROOT.length);
    p = p.replace(/\.html$/, '').replace(/\/index$/, '/');
    return p || '/';
  };

  async function call(q) {
    const { data, error } = await q;
    if (error) throw error;
    return data;
  }
  const rpc = (fn, args) => call(sb.rpc(fn, args));

  // shop requests: small and direct, no library needed
  const H = { apikey: cfg.key, 'Content-Type': 'application/json' };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // retry: when the database is busy, safe requests are tried again (orders are never sent twice)
  async function rest(pathq, body, keepalive, retry = true) {
    for (let n = 0; ; n++) {
      let r;
      try { r = await realFetch(cfg.url + '/rest/v1/' + pathq, body === undefined ? { headers: H } : { method: 'POST', headers: H, body: JSON.stringify(body), keepalive: !!keepalive }); }
      catch (e) { if (retry && n < 2) { await wait(500 * 3 ** n); continue; } throw { message: 'No connection. Please check your internet and try again.' }; }
      if (retry && n < 2 && (r.status === 429 || r.status >= 500)) { await wait(500 * 3 ** n + Math.random() * 400); continue; }
      const t = await r.text(); let d = null;
      try { d = t ? JSON.parse(t) : null; } catch {}
      if (!r.ok) throw d || { message: 'Something went wrong. Please try again.' };
      return d;
    }
  }
  const pub = (fn, args, keepalive, retry = true) => rest('rpc/' + fn, args || {}, keepalive, retry);

  // shop data is kept for a couple of minutes while a visitor moves between pages, and the last good copy
  // is used if the database can't be reached. Any change in the dashboard makes the shop load fresh data.
  const LS = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const SS = { get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const ver = () => String(LS.get('az-ver') || 0);
  const changed = () => LS.set('az-ver', Date.now());
  async function cached(k, f) {
    const c = SS.get('az-c-' + k);
    if (c && c.v === ver() && Date.now() - c.t < 120000) return c.d;
    try { const d = await f(); SS.set('az-c-' + k, { t: Date.now(), v: ver(), d }); LS.set('az-last-' + k, d); return d; }
    catch (e) { const last = LS.get('az-last-' + k); if (last) return last; throw e; }
  }

  // ---------- shapes ----------
  const num = (v) => Number(v) || 0;
  const fromProduct = (r) => ({
    id: r.id, name: r.name, description: r.description, price: num(r.price), comparePrice: num(r.compare_price), category: r.category,
    sizes: r.sizes || [], colors: r.colors || [], images: r.images || [], colorImages: r.color_images || {},
    inStock: r.in_stock, featured: r.featured, status: r.status, fit: r.fit, sku: r.sku, trackStock: r.track_stock,
    stock: r.stock || {}, order: r.sort_order, createdAt: r.created_at, updatedAt: r.updated_at,
  });
  const toProduct = (b) => {
    const list = (v) => [...new Set((Array.isArray(v) ? v : String(v || '').split(',')).map((s) => clean(s, 40)).filter(Boolean))].slice(0, 30);
    const colors = list(b.colors);
    return {
      name: clean(b.name, 120) || 'Untitled', description: clean(b.description, 3000),
      price: Math.max(0, num(b.price)), compare_price: Math.max(0, num(b.comparePrice)), category: clean(b.category, 40),
      sizes: list(b.sizes), colors, images: (Array.isArray(b.images) ? b.images : []).filter(okImg).slice(0, 10),
      color_images: Object.fromEntries(Object.entries(b.colorImages && typeof b.colorImages === 'object' ? b.colorImages : {}).filter(([c, u]) => colors.includes(c) && okImg(u))),
      in_stock: !!b.inStock, featured: !!b.featured, status: b.status === 'draft' ? 'draft' : 'active',
      fit: ['small', 'large'].includes(b.fit) ? b.fit : 'true', sku: clean(b.sku, 40), track_stock: !!b.trackStock,
      stock: Object.fromEntries(Object.entries(b.stock && typeof b.stock === 'object' ? b.stock : {}).slice(0, 30).map(([k, v]) => [clean(k, 40), Math.max(0, Math.min(99999, parseInt(v, 10) || 0))])),
      updated_at: new Date().toISOString(),
    };
  };
  const fromOrder = (r) => ({
    id: r.id, number: num(r.number), createdAt: r.created_at, day: r.day, customer: r.customer,
    items: (r.items || []).map((i) => ({ ...i, price: num(i.price), qty: num(i.qty) })),
    subtotal: num(r.subtotal), delivery: num(r.delivery), total: num(r.total), payment: r.payment,
    source: r.source && r.source !== 'website' ? r.source : undefined, status: r.status,
  });

  // ---------- photos: shrink before upload (saves space and makes the site faster) ----------
  async function shrink(file, max = 1600) {
    try {
      const bmp = await createImageBitmap(file);
      const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
      return await new Promise((res) => c.toBlob((b) => res(b || file), 'image/jpeg', 0.85));
    } catch { return file; }
  }
  async function upload(files) {
    const urls = [];
    for (const f of files) {
      if (!/^image\//.test(f.type)) continue;
      const blob = await shrink(f);
      const name = `products/${new Date().toISOString().slice(0, 10)}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      await call(sb.storage.from(BUCKET).upload(name, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false }));
      // a small copy for the product grid, so the shop loads fast on phones
      try { await call(sb.storage.from(BUCKET).upload('small/' + name, await shrink(f, 600), { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false })); } catch {}
      urls.push(sb.storage.from(BUCKET).getPublicUrl(name).data.publicUrl);
    }
    return urls;
  }

  // ---------- settings ----------
  const DEFAULTS = { storeName: 'AZ Fashion', whatsapp: '96181785025', phoneDisplay: '+961 81 785 025', currency: 'USD', deliveryFee: 4, freeDeliveryOver: 0, deliveryDays: '2–4 working days', christmasMode: true, content: {} };
  const CONTENT_KEYS = ['heroLabel', 'heroTitle', 'heroText', 'heroButton', 'heroImage', 'aboutLabel', 'aboutTitle', 'aboutText', 'aboutImage', 'helpTitle', 'helpText'];
  async function getSettings() {
    const rows = await rest('az_settings?select=data&id=eq.1');
    return { ...DEFAULTS, ...((rows[0] || {}).data || {}) };
  }
  async function putSettings(b) {
    const s = await getSettings();
    for (const k of ['storeName', 'phoneDisplay', 'instagram', 'email', 'address', 'deliveryDays', 'announcement']) if (k in b) s[k] = clean(b[k], 300);
    if ('whatsapp' in b) s.whatsapp = String(b.whatsapp).replace(/\D/g, '').slice(0, 15);
    if ('deliveryFee' in b) s.deliveryFee = Math.max(0, num(b.deliveryFee));
    if ('freeDeliveryOver' in b) s.freeDeliveryOver = Math.max(0, num(b.freeDeliveryOver));
    if ('christmasMode' in b) s.christmasMode = !!b.christmasMode;
    if (b.content && typeof b.content === 'object') {
      const c = {};
      for (const k of CONTENT_KEYS) {
        const v = clean(b.content[k], k.endsWith('Text') ? 1200 : 200);
        if (k.endsWith('Image') ? okImg(v) : v) c[k] = v;
      }
      s.content = c;
    }
    if ('metaPixelId' in b) { const v = String(b.metaPixelId).trim(); if (v && !/^\d{10,20}$/.test(v)) throw new Error('The Meta Pixel ID should be 10 to 20 digits.'); s.metaPixelId = v; }
    if ('tiktokPixelId' in b) { const v = String(b.tiktokPixelId).trim().toUpperCase(); if (v && !/^[A-Z0-9]{10,30}$/.test(v)) throw new Error('The TikTok Pixel ID should be letters and numbers only.'); s.tiktokPixelId = v; }
    if ('googleTagId' in b) { const v = String(b.googleTagId).trim().toUpperCase(); if (v && !/^(G|AW|GT)-[A-Z0-9]{4,20}$/.test(v)) throw new Error('The Google tag ID should look like G-XXXXXXX or AW-XXXXXXX.'); s.googleTagId = v; }
    if (b.newPassword) {
      if (!/^\d{6,}$/.test(String(b.newPassword))) throw new Error('The PIN must be 6 numbers or more.');
      const { error } = await sb.auth.updateUser({ password: String(b.newPassword) });
      if (error) throw error;
    }
    const rows = await call(sb.from('az_settings').update({ data: s }).eq('id', 1).select('data'));
    if (!rows.length) throw Object.assign(new Error('Please log in.'), { code: '42501' });
    return rows[0].data;
  }

  // ---------- the "server" ----------
  async function handle(u, o) {
    const p = u.pathname.slice(u.pathname.indexOf('/api/'));
    const m = (o.method || 'GET').toUpperCase();
    let b = {};
    if (typeof o.body === 'string') { try { b = JSON.parse(o.body); } catch {} }

    // shop
    if (p === '/api/settings') return json(await once('s', () => cached('s', getSettings)));
    if (p === '/api/products') return json(await once('p', () => cached('p', () => pub('az_public_products'))));
    if (p.startsWith('/api/products/')) {
      const id = decodeURIComponent(p.slice(14));
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'Not found' }, 404);
      const list = SS.get('az-c-p');
      const hit = list && list.v === ver() && Date.now() - list.t < 120000 && list.d.find((q) => q.id === id);
      const x = hit || await pub('az_public_product', { p_id: id });
      return x ? json(x) : json({ error: 'Not found' }, 404);
    }
    if (p === '/api/track' || p === '/api/ping') {
      if (!isBot) await pub('az_track', { p_vid: clean(b.vid, 40), p_path: pagePath(), p_view: p === '/api/track' });
      return json({ ok: true });
    }
    if (p === '/api/orders' && m === 'POST') return json({ ok: true, order: await pub('az_place_order', { p: b }, false, false) });

    // dashboard
    if (p === '/api/admin/login') {
      const { error } = await sb.auth.signInWithPassword({ email: clean((window.AZ_SUPABASE || {}).adminEmail || b.email, 200), password: String(b.password || '') });
      if (error) return json({ error: /invalid/i.test(error.message) ? 'Wrong PIN.' : error.message }, 401);
      if (!(await rpc('az_is_admin'))) { await sb.auth.signOut(); return json({ error: 'This account is not allowed to open the AZ dashboard.' }, 401); }
      return json({ ok: true });
    }
    if (p === '/api/admin/logout') { await sb.auth.signOut(); return json({ ok: true }); }
    if (p.startsWith('/api/admin/')) {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return json({ error: 'Please log in.' }, 401);
    }
    if (p === '/api/admin/me') return (await rpc('az_is_admin')) ? json({ ok: true }) : json({ error: 'Please log in.' }, 401);
    if (p === '/api/admin/stats') return json(await rpc('az_admin_stats', { p_month: u.searchParams.get('month') || '' }));

    if (p === '/api/admin/orders' && m === 'GET') {
      let q = sb.from('az_orders').select('*').order('created_at', { ascending: false }).limit(500);
      if (u.searchParams.get('day')) q = q.eq('day', u.searchParams.get('day'));
      if (u.searchParams.get('status')) q = q.eq('status', u.searchParams.get('status'));
      return json((await call(q)).map(fromOrder));
    }
    if (p === '/api/admin/orders' && m === 'POST') return json(fromOrder(await rpc('az_admin_add_order', { p: b })));
    if (p.startsWith('/api/admin/orders/')) {
      const id = p.slice(18);
      if (m === 'DELETE') { await rpc('az_admin_delete_order', { p_id: id }); return json({ ok: true }); }
      return json(fromOrder(await rpc('az_admin_set_status', { p_id: id, p_status: b.status })));
    }

    if (p === '/api/admin/products' && m === 'GET') {
      const rows = await call(sb.from('az_products').select('*').order('sort_order', { ascending: true, nullsFirst: false }).order('featured', { ascending: false }).order('created_at', { ascending: false }));
      return json(rows.map(fromProduct));
    }
    if (p === '/api/admin/products' && m === 'POST') return json(fromProduct((await call(sb.from('az_products').insert(toProduct(b)).select()))[0]));
    if (p === '/api/admin/products-order') { await rpc('az_admin_reorder', { p_ids: (b.ids || []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)) }); return json({ ok: true }); }
    if (p.startsWith('/api/admin/products/')) {
      const id = p.slice(20);
      if (m === 'DELETE') { await call(sb.from('az_products').delete().eq('id', id)); return json({ ok: true }); }
      const rows = await call(sb.from('az_products').update(toProduct(b)).eq('id', id).select());
      return rows.length ? json(fromProduct(rows[0])) : json({ error: 'Product not found.' }, 404);
    }
    if (p === '/api/admin/upload') return json({ urls: await upload(o.body && o.body.getAll ? o.body.getAll('images') : []) });
    if (p === '/api/admin/settings') return json(m === 'PUT' ? await putSettings(b) : await getSettings());

    return json({ error: 'Not found' }, 404);
  }

  // the shop starts loading its settings and products straight away, both at once
  const early = {};
  const once = (k, f) => { const x = early[k] || f(); delete early[k]; return x; };
  if (!sb) { early.s = cached('s', getSettings); early.p = cached('p', () => pub('az_public_products')); Object.values(early).forEach((x) => x.catch(() => {})); }

  window.fetch = async (input, o = {}) => {
    const href = typeof input === 'string' ? input : input.url;
    const u = new URL(href, location.href);
    if (u.origin !== location.origin || !u.pathname.includes('/api/')) return realFetch(input, o);
    try {
      const res = await handle(u, o);
      // the dashboard changed products, prices, stock or settings: the shop loads fresh data next time
      if (res.ok && /\/api\/admin\/(products|settings|orders)/.test(u.pathname) && (o.method || 'GET').toUpperCase() !== 'GET') changed();
      if (res.ok && u.pathname.endsWith('/api/orders')) changed(); // stock moved
      return res;
    } catch (e) { console.warn('AZ', e); return fail(e); }
  };

  // visitor leaving: best effort
  const realBeacon = navigator.sendBeacon && navigator.sendBeacon.bind(navigator);
  navigator.sendBeacon = (url, data) => {
    if (String(url).includes('/api/leave')) { try { pub('az_leave', { p_vid: JSON.parse(data).vid }, true).then(() => {}, () => {}); } catch {} return true; }
    return realBeacon ? realBeacon(url, data) : false;
  };

  // dashboard live feed (visitors on the site now + new order alerts), checked every few seconds
  window.EventSource = class {
    constructor() {
      this.l = {}; this.last = null;
      const tick = async () => {
        try {
          const d = await rpc('az_admin_live');
          this.emit('live', d);
          const n = d.lastOrder && d.lastOrder.number;
          if (this.last !== null && n && n > this.last) this.emit('order', { ...d.lastOrder, total: num(d.lastOrder.total) });
          if (n) this.last = n; else if (this.last === null) this.last = 0;
        } catch {}
      };
      tick(); this.t = setInterval(() => document.visibilityState === 'visible' && tick(), 5000);
    }
    addEventListener(t, f) { (this.l[t] ||= []).push(f); }
    emit(t, d) { (this.l[t] || []).forEach((f) => f({ data: JSON.stringify(d) })); }
    close() { clearInterval(this.t); }
  };
})();
