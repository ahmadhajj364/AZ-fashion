// AZ Fashion dashboard
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '$' + (Math.round(Number(n) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const TZ = 'Asia/Beirut';
const todayKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const WA_ICON = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.9 9.9 0 1 0 12.04 2Zm4.5 11.96c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.56.12-.16.25-.64.8-.78.97-.15.16-.29.18-.54.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.72-1.33.08-.16.04-.3-.02-.43l-.76-1.83c-.2-.48-.4-.41-.56-.42h-.47a.9.9 0 0 0-.66.31 2.77 2.77 0 0 0-.86 2.06 4.8 4.8 0 0 0 1 2.55 11 11 0 0 0 4.2 3.7c1.57.68 2.18.73 2.96.62.48-.07 1.46-.6 1.67-1.18.2-.58.2-1.08.14-1.18-.06-.1-.22-.17-.47-.29Z"/></svg>';

async function api(url, opts = {}) {
  const r = await fetch(url, { headers: opts.body && !(opts.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}, ...opts, body: opts.body && !(opts.body instanceof FormData) ? JSON.stringify(opts.body) : opts.body });
  if (r.status === 401 && !url.endsWith('/login')) { showLogin(); throw new Error('Please log in.'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}
function toast(html, ms = 4000) { const t = $('#toast'); t.innerHTML = html; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); }

// customer phone → wa.me number (assume Lebanon if no country code)
function waNumber(phone) {
  let d = String(phone).replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('961')) return d;
  if (d.startsWith('0')) d = d.slice(1);
  return d.length <= 8 ? '961' + d : d;
}

// ---------- auth ----------
function showLogin() { $('#app').hidden = true; $('#login').hidden = false; $('#pw').focus(); }
$('#loginForm').onsubmit = async (e) => {
  e.preventDefault();
  try { await api('/api/admin/login', { method: 'POST', body: { password: $('#pw').value } }); $('#pw').value = ''; start(); }
  catch (x) { $('#loginErr').textContent = x.message; }
};
$('#logout').onclick = async () => { await api('/api/admin/logout', { method: 'POST' }).catch(() => {}); location.reload(); };

// ---------- tabs ----------
function go(tab) {
  $$('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $$('[data-view]').forEach((v) => (v.hidden = v.dataset.view !== tab));
  ({ overview: loadStats, orders: loadOrders, products: loadProducts, settings: loadSettings })[tab]();
  history.replaceState(null, '', '#' + tab);
  scrollTo(0, 0);
}
$('#tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) go(b.dataset.tab); };

// ---------- live ----------
let es;
function connectLive() {
  es?.close();
  es = new EventSource('/api/admin/live');
  es.addEventListener('live', (e) => {
    const d = JSON.parse(e.data);
    const el = $('#kLive');
    if (el.textContent !== String(d.live)) { el.textContent = d.live; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
    $('#kToday').textContent = d.today;
    const names = { '/': 'Home', '/product': 'Product page', '/bag': 'Bag / checkout', '/privacy': 'Privacy', '/terms': 'Terms' };
    $('#kPages').innerHTML = Object.entries(d.pages).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([p, n]) => `<li><span>${esc(names[p] || p)}</span><span>${n}</span></li>`).join('');
  });
  es.addEventListener('order', (e) => {
    const o = JSON.parse(e.data);
    toast(`🎉 New order <b>#${o.number}</b> from ${esc(o.name)} — ${money(o.total)}`, 8000);
    try { new Audio('data:audio/wav;base64,UklGRlQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YTAAAACAgICAgICAgP////+AgICAgICAgP////+AgICAgICAgP////+AgICAgICAgP////+AgA==').play(); } catch {}
    loadStats();
    if (!$('[data-view="orders"]').hidden) loadOrders();
  });
}

// ---------- overview / calendar ----------
let month = todayKey().slice(0, 7), selDay = todayKey(), stats;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

async function loadStats() {
  stats = await api('/api/admin/stats?month=' + month);
  const t = stats.days[stats.today] || {};
  if (month === stats.today.slice(0, 7)) { $('#kToday').textContent = t.visitors || 0; }
  $('#kViews').textContent = `${t.views || 0} page views today`;
  $('#kOrders').textContent = stats.totals.orders;
  $('#kRev').textContent = money(stats.totals.revenue);
  $('#kNew').textContent = stats.newOrders ? `${stats.newOrders} waiting for confirmation` : 'All orders handled ✓';
  $('#newPill').textContent = stats.newOrders || '';
  drawCal();
  drawDay();
}

function drawCal() {
  const [y, m] = month.split('-').map(Number);
  $('#calTitle').textContent = `${MONTHS[m - 1]} ${y}`;
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0 = Sunday
  const offset = (first + 6) % 7; // weeks start Monday
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const max = Math.max(1, ...Object.values(stats.days).map((d) => d.visitors));
  let html = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<div class="dow">${d}</div>`).join('');
  html += '<div class="day blank"></div>'.repeat(offset);
  for (let d = 1; d <= days; d++) {
    const key = `${month}-${String(d).padStart(2, '0')}`;
    const s = stats.days[key] || { visitors: 0, orders: 0, revenue: 0 };
    const heat = s.visitors ? 0.12 + 0.55 * (s.visitors / max) : 0;
    const cls = ['day', key === stats.today && 'today', key === selDay && 'sel', key > stats.today && 'future', m === 12 && (d === 24 || d === 25) && 'xmas'].filter(Boolean).join(' ');
    html += `<button class="${cls}" data-d="${key}" style="${heat ? `background:rgba(214,189,136,${heat.toFixed(2)})` : ''}">
      <span class="n">${d}</span>
      ${s.visitors ? `<span class="v">👁 ${s.visitors}<span> visitors</span></span>` : ''}
      ${s.orders ? `<span class="o">● ${s.orders}<span> order${s.orders > 1 ? 's' : ''}</span></span>` : ''}
    </button>`;
  }
  $('#cal').innerHTML = html;
}
$('#cal').onclick = (e) => { const b = e.target.closest('[data-d]'); if (!b) return; selDay = b.dataset.d; drawCal(); drawDay(); };
function shiftMonth(n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  month = d.toISOString().slice(0, 7);
  loadStats();
}
$('#prev').onclick = () => shiftMonth(-1);
$('#next').onclick = () => shiftMonth(1);

async function drawDay() {
  const s = stats.days[selDay] || { visitors: 0, views: 0, orders: 0, revenue: 0 };
  const label = new Date(selDay + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const p = $('#dayPanel');
  p.innerHTML = `<h3>${label}</h3><div class="stats"><div><b>${s.visitors}</b><span>Visitors</span></div><div><b>${s.orders}</b><span>Orders</span></div><div><b>${money(s.revenue)}</b><span>Sales</span></div></div><div id="dayOrders" class="empty" style="padding:12px 0">Loading…</div>`;
  const list = await api('/api/admin/orders?day=' + selDay);
  $('#dayOrders').outerHTML = list.length
    ? `<div style="display:grid;gap:8px">${list.map((o) => `<div style="border:1px solid var(--line);border-radius:8px;padding:10px 12px;font-size:14px"><div style="display:flex;justify-content:space-between"><b style="font-weight:500">#${o.number} · ${esc(o.customer.name)}</b><span class="st-${o.status}">${o.status}</span></div><div style="color:var(--muted);font-size:13px">${o.items.map((i) => esc(i.name) + ' ×' + i.qty).join(', ')} — ${money(o.total)}</div></div>`).join('')}</div><button class="btn ghost block" style="margin-top:12px" onclick="go('orders')">Manage orders</button>`
    : '<p class="empty" style="padding:12px 0">No orders on this day.</p>';
}

// ---------- orders ----------
let oFilter = '';
$('#oTabs').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; oFilter = b.dataset.s; $$('#oTabs button').forEach((x) => x.classList.toggle('active', x === b)); loadOrders(); };
async function loadOrders() {
  const list = await api('/api/admin/orders' + (oFilter ? '?status=' + oFilter : ''));
  const box = $('#orders');
  if (!list.length) { box.innerHTML = '<p class="empty">No orders here yet.</p>'; return; }
  box.innerHTML = list.map((o) => {
    const c = o.customer;
    const when = new Date(o.createdAt).toLocaleString('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const msg = `Hello ${c.name.split(' ')[0]}! This is AZ Fashion 🎄 Thank you for your order #${o.number} (${money(o.total)}, cash on delivery). We're confirming it now and will deliver to ${c.city} soon.`;
    return `<div class="order ${o.status === 'new' ? 'new' : ''}">
      <div>
        <h4>#${o.number} · ${esc(c.name)}</h4>
        <div class="meta">${when}<br><a href="tel:${esc(c.phone)}">${esc(c.phone)}</a><br>${esc(c.address)}, ${esc(c.city)}, ${esc(c.region)}${c.notes ? `<br><i>“${esc(c.notes)}”</i>` : ''}</div>
      </div>
      <div>
        <ul>${o.items.map((i) => `<li>${esc(i.name)}${[i.size, i.color].filter(Boolean).length ? ` <span style="color:var(--muted)">(${[i.size, i.color].filter(Boolean).map(esc).join(', ')})</span>` : ''} × ${i.qty} — ${money(i.price * i.qty)}</li>`).join('')}</ul>
        <div class="tot">Total ${money(o.total)} <span style="color:var(--muted);font-weight:400;font-size:13px">(incl. ${o.delivery ? money(o.delivery) : 'free'} delivery · cash on delivery)</span></div>
      </div>
      <div class="acts">
        <select class="status st-${o.status}" data-id="${o.id}">${['new', 'confirmed', 'delivered', 'cancelled'].map((s) => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select>
        <a class="btn wa sm" href="https://wa.me/${waNumber(c.phone)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${WA_ICON} WhatsApp customer</a>
        <button class="btn danger sm" data-del="${o.id}">Delete</button>
      </div>
    </div>`;
  }).join('');
  $$('.status', box).forEach((s) => (s.onchange = async () => { await api('/api/admin/orders/' + s.dataset.id, { method: 'PATCH', body: { status: s.value } }); toast('Order updated'); loadOrders(); refreshPill(); }));
  $$('[data-del]', box).forEach((b) => (b.onclick = async () => { if (!confirm('Delete this order permanently?')) return; await api('/api/admin/orders/' + b.dataset.del, { method: 'DELETE' }); loadOrders(); refreshPill(); }));
}
async function refreshPill() { const s = await api('/api/admin/stats?month=' + todayKey().slice(0, 7)); $('#newPill').textContent = s.newOrders || ''; }

// ---------- products ----------
let products = [], editing = null, images = [];
async function loadProducts() {
  products = await api('/api/products');
  $('#cats').innerHTML = [...new Set(products.map((p) => p.category).filter(Boolean))].map((c) => `<option value="${esc(c)}">`).join('');
  $('#plist').innerHTML = products.length ? products.map((p) => `
    <div class="pcard">
      <div class="img">${p.images[0] ? `<img src="${esc(p.images[0])}" alt="">` : ''}<div class="tags">${!p.inStock ? '<span class="tag red">Sold out</span>' : ''}${p.featured ? '<span class="tag gold">Featured</span>' : ''}${p.comparePrice > p.price ? '<span class="tag">Sale</span>' : ''}</div></div>
      <div class="body">
        <b>${esc(p.name)}</b>
        <span>${esc(p.category || 'No category')} · ${money(p.price)}${p.comparePrice > p.price ? ` <s>${money(p.comparePrice)}</s>` : ''}</span>
        <span>${p.sizes.length ? 'Sizes ' + p.sizes.map(esc).join(', ') : ''}</span>
        <div class="acts"><button class="btn ghost sm" data-edit="${p.id}">Edit</button><button class="btn ghost sm" data-stock="${p.id}">${p.inStock ? 'Mark sold out' : 'Back in stock'}</button></div>
      </div>
    </div>`).join('') : '<p class="empty">No products yet. Click “Add product” to create the first one.</p>';
  $$('[data-edit]').forEach((b) => (b.onclick = () => openProduct(products.find((p) => p.id === b.dataset.edit))));
  $$('[data-stock]').forEach((b) => (b.onclick = async () => { const p = products.find((x) => x.id === b.dataset.stock); await api('/api/admin/products/' + p.id, { method: 'PUT', body: { ...p, inStock: !p.inStock } }); loadProducts(); }));
}
$('#addProduct').onclick = () => openProduct(null);

function openProduct(p) {
  editing = p;
  const f = $('#pForm');
  f.reset();
  $('#pTitle').textContent = p ? 'Edit product' : 'Add product';
  $('#pDelete').hidden = !p;
  $('#pErr').textContent = '';
  images = p ? [...p.images] : [];
  if (p) {
    for (const k of ['name', 'price', 'comparePrice', 'category', 'description']) f[k].value = p[k] || '';
    f.sizes.value = p.sizes.join(', ');
    f.colors.value = p.colors.join(', ');
    f.inStock.checked = p.inStock;
    f.featured.checked = p.featured;
  }
  drawImgs();
  $('#modal').hidden = false;
  f.name.focus();
}
function drawImgs() {
  $('#pImgs').innerHTML = images.map((u, i) => `<div class="im"><img src="${esc(u)}" alt="">${i === 0 ? '<span class="main">Main</span>' : ''}<div class="b">${i ? `<button type="button" data-first="${i}">Make main</button>` : '<span></span>'}<button type="button" data-rm="${i}">✕</button></div></div>`).join('')
    + `<label class="upload">+ Add photos<input type="file" accept="image/*" multiple id="pFile"></label>`;
  $$('[data-rm]', $('#pImgs')).forEach((b) => (b.onclick = () => { images.splice(+b.dataset.rm, 1); drawImgs(); }));
  $$('[data-first]', $('#pImgs')).forEach((b) => (b.onclick = () => { images.unshift(images.splice(+b.dataset.first, 1)[0]); drawImgs(); }));
  $('#pFile').onchange = async (e) => {
    const fd = new FormData();
    [...e.target.files].forEach((file) => fd.append('images', file));
    $('#pErr').textContent = 'Uploading…';
    try { const { urls } = await api('/api/admin/upload', { method: 'POST', body: fd }); images.push(...urls); $('#pErr').textContent = ''; drawImgs(); }
    catch (x) { $('#pErr').textContent = x.message; }
  };
}
$$('[data-close]').forEach((b) => (b.onclick = () => ($('#modal').hidden = true)));
$('#modal').onclick = (e) => { if (e.target.id === 'modal') $('#modal').hidden = true; };
$('#pForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  const body = { name: f.name.value, price: f.price.value, comparePrice: f.comparePrice.value, category: f.category.value, description: f.description.value, sizes: f.sizes.value, colors: f.colors.value, inStock: f.inStock.checked, featured: f.featured.checked, images };
  if (!body.name.trim()) return ($('#pErr').textContent = 'Please give the product a name.');
  if (!(Number(body.price) > 0)) return ($('#pErr').textContent = 'Please enter a price.');
  try {
    await api('/api/admin/products' + (editing ? '/' + editing.id : ''), { method: editing ? 'PUT' : 'POST', body });
    $('#modal').hidden = true; toast(editing ? 'Product saved' : 'Product added — it is live on the website'); loadProducts();
  } catch (x) { $('#pErr').textContent = x.message; }
};
$('#pDelete').onclick = async () => {
  if (!editing || !confirm(`Delete "${editing.name}" from the shop?`)) return;
  await api('/api/admin/products/' + editing.id, { method: 'DELETE' });
  $('#modal').hidden = true; toast('Product deleted'); loadProducts();
};

// ---------- settings ----------
async function loadSettings() {
  const s = await api('/api/admin/settings');
  const f = $('#setForm');
  for (const [k, v] of Object.entries(s)) if (f[k]) f[k].type === 'checkbox' ? (f[k].checked = !!v) : (f[k].value = v);
  f.newPassword.value = '';
  $('#setErr').textContent = '';
  $('#pixelStatus').innerHTML = [['Meta', s.metaPixelId], ['TikTok', s.tiktokPixelId], ['Google', s.googleTagId]].map(([n, v]) => `<span class="${v ? 'on' : ''}">${n} pixel: ${v ? 'active ✓' : 'off'}</span>`).join('');
}
$('#setForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  const body = Object.fromEntries(new FormData(f));
  body.christmasMode = f.christmasMode.checked;
  try { await api('/api/admin/settings', { method: 'PUT', body }); toast('Settings saved'); loadSettings(); }
  catch (x) { $('#setErr').textContent = x.message; }
};

// ---------- start ----------
async function start() {
  try { await api('/api/admin/me'); } catch { return; }
  $('#login').hidden = true; $('#app').hidden = false;
  const h = +new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: 'numeric', hour12: false }).format(new Date());
  $('#hello').textContent = (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + ' — here is how the shop is doing.';
  connectLive();
  const tab = location.hash.slice(1);
  go(['overview', 'orders', 'products', 'settings'].includes(tab) ? tab : 'overview');
}
start();
