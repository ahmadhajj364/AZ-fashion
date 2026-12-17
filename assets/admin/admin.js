// AZ Fashion dashboard
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '$' + (Math.round(Number(n) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const TZ = 'Asia/Beirut';
const todayKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const WA_ICON = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.9 9.9 0 1 0 12.04 2Zm4.5 11.96c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.56.12-.16.25-.64.8-.78.97-.15.16-.29.18-.54.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.72-1.33.08-.16.04-.3-.02-.43l-.76-1.83c-.2-.48-.4-.41-.56-.42h-.47a.9.9 0 0 0-.66.31 2.77 2.77 0 0 0-.86 2.06 4.8 4.8 0 0 0 1 2.55 11 11 0 0 0 4.2 3.7c1.57.68 2.18.73 2.96.62.48-.07 1.46-.6 1.67-1.18.2-.58.2-1.08.14-1.18-.06-.1-.22-.17-.47-.29Z"/></svg>';
const IMG_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg>';

async function api(url, opts = {}) {
  const json = opts.body && !(opts.body instanceof FormData);
  const r = await fetch(url, { ...opts, headers: json ? { 'Content-Type': 'application/json' } : {}, body: json ? JSON.stringify(opts.body) : opts.body });
  if (r.status === 401 && !url.endsWith('/login')) { showLogin(); throw new Error('Please log in.'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}
function toast(html, ms = 3500) { const t = $('#toast'); t.innerHTML = html; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); }
async function uploadFiles(files) {
  const list = [...files].filter((f) => f.type.startsWith('image/'));
  if (!list.length) return [];
  const fd = new FormData();
  list.slice(0, 10).forEach((f) => fd.append('images', f));
  toast('Uploading ' + list.length + ' photo' + (list.length > 1 ? 's' : '') + '…', 20000);
  const { urls } = await api('/api/admin/upload', { method: 'POST', body: fd });
  toast('Uploaded');
  return urls;
}

// customer phone → wa.me number (assume Lebanon if no country code)
function waNumber(phone) {
  let d = String(phone).replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('961')) return d;
  if (d.startsWith('0')) d = d.slice(1);
  return d.length <= 8 ? '961' + d : d;
}

// ---------- auth ----------
function showLogin() { $('#app').hidden = true; $('#login').hidden = false; ($('#em').value ? $('#pw') : $('#em')).focus(); }
$('#loginForm').onsubmit = async (e) => {
  e.preventDefault();
  try { await api('/api/admin/login', { method: 'POST', body: { email: $('#em').value, password: $('#pw').value } }); $('#pw').value = ''; start(); }
  catch (x) { $('#loginErr').textContent = x.message; }
};
$('#logout').onclick = async () => { await api('/api/admin/logout', { method: 'POST' }).catch(() => {}); location.reload(); };

// ---------- navigation ----------
const TABS = ['overview', 'orders', 'products', 'content', 'settings'];
let view = '';
function show(name) {
  view = name;
  const tab = name === 'product' ? 'products' : name;
  $$('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $$('[data-view]').forEach((v) => (v.hidden = v.dataset.view !== name));
  scrollTo(0, 0);
}
function go(tab) {
  if (!leaveEditor()) return;
  show(tab);
  ({ overview: loadStats, orders: loadOrders, products: loadProducts, content: loadContent, settings: loadSettings })[tab]().catch((x) => toast(esc(x.message)));
  history.replaceState(null, '', location.pathname + location.search + '#' + tab);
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
    const names = { '/': 'Homepage', '/product': 'Product page', '/bag': 'Checkout', '/privacy': 'Privacy', '/terms': 'Terms' };
    $('#kPages').innerHTML = Object.entries(d.pages).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([p, n]) => `<li><span>${esc(names[p] || p)}</span><span>${n}</span></li>`).join('');
  });
  es.addEventListener('order', (e) => {
    const o = JSON.parse(e.data);
    toast(`New order <b>#${o.number}</b> from ${esc(o.name)} — ${money(o.total)}`, 8000);
    try { new Audio('data:audio/wav;base64,UklGRlQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YTAAAACAgICAgICAgP////+AgICAgICAgP////+AgICAgICAgP////+AgICAgICAgP////+AgA==').play(); } catch {}
    refreshPill();
    if (view === 'overview') loadStats();
    if (view === 'orders') loadOrders();
  });
}

// ---------- overview / calendar ----------
let month = todayKey().slice(0, 7), selDay = todayKey(), stats;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

async function loadStats() {
  stats = await api('/api/admin/stats?month=' + month);
  const t = stats.days[stats.today] || {};
  $('#kToday').textContent = t.visitors || 0;
  $('#kViews').textContent = `${t.views || 0} page views today`;
  $('#kOrders').textContent = stats.totals.orders;
  $('#kRev').textContent = money(stats.totals.revenue);
  $('#kNew').textContent = stats.newOrders ? `${stats.newOrders} waiting for confirmation` : 'All orders handled';
  $('#newPill').textContent = stats.newOrders || '';
  drawCal();
  drawDay();
}

function drawCal() {
  const [y, m] = month.split('-').map(Number);
  $('#calTitle').textContent = `${MONTHS[m - 1].slice(0, 3)} ${y}`;
  $('#mcTitle').textContent = `${MONTHS[m - 1]} ${y}`;
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const offset = (first + 6) % 7; // weeks start Monday
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  // small pop-up calendar
  let html = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<div class="dow">${d}</div>`).join('');
  html += '<span></span>'.repeat(offset);
  for (let d = 1; d <= days; d++) {
    const key = `${month}-${String(d).padStart(2, '0')}`;
    const s = stats.days[key] || {};
    const cls = ['day', key === stats.today && 'today', key === selDay && 'sel', key > stats.today && 'future', s.orders && 'has'].filter(Boolean).join(' ');
    html += `<button type="button" class="${cls}" data-d="${key}" ${key > stats.today ? 'disabled' : ''}>${d}</button>`;
  }
  $('#cal').innerHTML = html;
  // bar chart of visitors per day
  const max = Math.max(5, ...Object.values(stats.days).map((d) => d.visitors || 0));
  let bars = '';
  for (let d = 1; d <= days; d++) {
    const key = `${month}-${String(d).padStart(2, '0')}`;
    const s = stats.days[key] || { visitors: 0, orders: 0 };
    const h = s.visitors ? Math.max(3, Math.round((s.visitors / max) * 100)) : 0;
    const cls = ['bar', key === selDay && 'sel', key === stats.today && 'today', key > stats.today && 'future', s.orders && 'has'].filter(Boolean).join(' ');
    const lbl = d === 1 || d % 5 === 0 || key === stats.today ? d : '';
    bars += `<button type="button" class="${cls}" data-d="${key}" title="${d} ${MONTHS[m - 1]}: ${s.visitors || 0} visitors${s.orders ? ', ' + s.orders + ' order' + (s.orders > 1 ? 's' : '') : ''}" ${key > stats.today ? 'disabled' : ''}>
      <span class="col"><span class="num">${s.visitors || ''}</span><span class="fill" style="height:${h}%"></span></span><span class="x">${lbl}</span></button>`;
  }
  $('#chart').innerHTML = bars;
  const tot = stats.totals.visitors || 0;
  $('#chartSub').textContent = `${tot} visitors in ${MONTHS[m - 1]} · tap a day to see it`;
}
const pickDay = (e) => { const b = e.target.closest('[data-d]'); if (!b || b.disabled) return; selDay = b.dataset.d; $('#minical').hidden = true; drawCal(); drawDay(); };
$('#cal').onclick = pickDay;
$('#chart').onclick = pickDay;
$('#calBtn').onclick = (e) => { e.stopPropagation(); $('#minical').hidden = !$('#minical').hidden; };
$('#minical').onclick = (e) => e.stopPropagation();
document.addEventListener('click', () => { $('#minical').hidden = true; });
function shiftMonth(n) {
  const [y, m] = month.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
  if (next > todayKey().slice(0, 7)) return;
  month = next;
  selDay = month === todayKey().slice(0, 7) ? todayKey() : month + '-01';
  loadStats();
}
$('#prev').onclick = () => shiftMonth(-1);
$('#next').onclick = () => shiftMonth(1);
$('#mcPrev').onclick = () => shiftMonth(-1);
$('#mcNext').onclick = () => shiftMonth(1);

async function drawDay() {
  const s = stats.days[selDay] || { visitors: 0, views: 0, orders: 0, revenue: 0 };
  const label = new Date(selDay + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const p = $('#dayPanel');
  p.innerHTML = `<h3>${label}</h3><div class="stats"><div><b>${s.visitors}</b><span>Visitors</span></div><div><b>${s.orders}</b><span>Orders</span></div><div><b>${money(s.revenue)}</b><span>Sales</span></div></div><div id="dayOrders" class="empty" style="padding:12px 0">Loading…</div>`;
  const list = await api('/api/admin/orders?day=' + selDay);
  $('#dayOrders').outerHTML = list.length
    ? `<div style="display:grid;gap:8px">${list.map((o) => `<div class="dayorder"><div><span>#${o.number} · ${esc(o.customer.name)}</span><span class="st-${o.status}">${o.status[0].toUpperCase() + o.status.slice(1)}</span></div><div>${o.items.map((i) => esc(i.name) + ' × ' + i.qty).join(', ')} — ${money(o.total)}</div></div>`).join('')}</div><button class="btn ghost block" style="margin-top:12px" onclick="go('orders')">Manage orders</button>`
    : '<p class="empty" style="padding:12px 0">No orders on this day.</p>';
}

// ---------- orders ----------
let oFilter = '';
$('#oTabs').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; oFilter = b.dataset.s; $$('#oTabs button').forEach((x) => x.classList.toggle('on', x === b)); loadOrders(); };
async function loadOrders() {
  const list = await api('/api/admin/orders' + (oFilter ? '?status=' + oFilter : ''));
  const box = $('#orders');
  if (!list.length) { box.innerHTML = '<div class="card empty">No orders here yet.</div>'; return; }
  box.innerHTML = list.map((o) => {
    const c = o.customer;
    const when = new Date(o.createdAt).toLocaleString('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const msg = `Hello ${c.name.split(' ')[0]}! This is AZ Fashion. Thank you for your order #${o.number} (${money(o.total)}, cash on delivery). We're confirming it now and will deliver to ${c.city} soon.`;
    return `<div class="order ${o.status === 'new' ? 'new' : ''}">
      <div>
        <h4>#${o.number} · ${esc(c.name)}${o.source ? ` <span class="badge">${SOURCES[o.source] || ''}</span>` : ''}</h4>
        <div class="meta">${when}${c.phone ? `<br><a href="tel:${esc(c.phone)}">${esc(c.phone)}</a>` : ''}${[c.address, c.city, c.region].filter(Boolean).length ? '<br>' + [c.address, c.city, c.region].filter(Boolean).map(esc).join(', ') : ''}${c.notes ? `<br><i>“${esc(c.notes)}”</i>` : ''}</div>
      </div>
      <div>
        <ul>${o.items.map((i) => `<li>${esc(i.name)}${[i.size, i.color].filter(Boolean).length ? ` <span class="muted">(${[i.size, i.color].filter(Boolean).map(esc).join(', ')})</span>` : ''} × ${i.qty} — ${money(i.price * i.qty)}</li>`).join('')}</ul>
        <div class="tot">Total ${money(o.total)} <span class="muted" style="font-size:13px">(incl. ${o.delivery ? money(o.delivery) : 'free'} delivery · cash on delivery)</span></div>
      </div>
      <div class="acts">
        <select class="in status st-${o.status}" data-id="${o.id}" aria-label="Order status">${['new', 'confirmed', 'delivered', 'cancelled'].map((s) => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select>
        ${c.phone ? `<a class="btn wa sm" href="https://wa.me/${waNumber(c.phone)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${WA_ICON} WhatsApp customer</a>` : ''}
        <button class="btn danger sm" data-del="${o.id}">Delete</button>
      </div>
    </div>`;
  }).join('');
  $$('.status', box).forEach((s) => (s.onchange = async () => {
    await api('/api/admin/orders/' + s.dataset.id, { method: 'PATCH', body: { status: s.value } });
    toast(s.value === 'cancelled' ? 'Order cancelled — stock put back' : 'Order updated'); loadOrders(); refreshPill();
  }));
  $$('[data-del]', box).forEach((b) => (b.onclick = async () => { if (!confirm('Delete this order permanently?')) return; await api('/api/admin/orders/' + b.dataset.del, { method: 'DELETE' }); loadOrders(); refreshPill(); }));
}
// ---------- add order by hand ----------
let oProducts = [], oLines = [];
const SOURCES = { whatsapp: 'WhatsApp', instagram: 'Instagram', phone: 'Phone call', shop: 'In the shop' };
async function openAddOrder() {
  const [list, st] = await Promise.all([api('/api/admin/products'), api('/api/admin/settings')]);
  oProducts = list;
  if (!oProducts.length) { toast('Add a product first, then you can add orders.'); return; }
  $('#oForm').reset();
  $('#oDay').value = todayKey(); $('#oDay').max = todayKey();
  $('#oDelivery').value = st.deliveryFee || 0;
  oLines = [{ productId: '', size: '', color: '', qty: 1 }];
  drawLines();
  $('#oModal').hidden = false;
}
function drawLines() {
  $('#oItems').innerHTML = oLines.map((l, i) => {
    const p = oProducts.find((x) => x.id === l.productId);
    const left = (k) => (p && p.trackStock ? parseInt(p.stock?.[k], 10) || 0 : null);
    return `<div class="oline" data-i="${i}">
      <select class="in" data-k="productId"><option value="">Choose a product…</option>${oProducts.map((x) => `<option value="${x.id}" ${x.id === l.productId ? 'selected' : ''}>${esc(x.name)} — ${money(x.price)}</option>`).join('')}</select>
      ${p && p.sizes.length ? `<div class="pills" data-k="size"><span>Size</span>${p.sizes.map((s) => { const n = left(s); return `<button type="button" class="${s === l.size ? 'on' : ''}" data-v="${esc(s)}" ${n === 0 ? 'disabled title="Out of stock"' : ''}>${esc(s)}${n !== null ? `<small>${n} left</small>` : ''}</button>`; }).join('')}</div>` : ''}
      ${p && p.colors.length ? `<div class="pills" data-k="color"><span>Colour</span>${p.colors.map((c) => `<button type="button" class="${c === l.color ? 'on' : ''}" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      ${p ? `<div class="qrow"><span>Quantity</span><div class="qty"><button type="button" data-q="-1" aria-label="Less">−</button><b>${l.qty}</b><button type="button" data-q="1" aria-label="More">+</button></div><span class="lt">${money(p.price * l.qty)}</span>${oLines.length > 1 ? `<button type="button" class="rm" data-rm>Remove</button>` : ''}</div>` : ''}
    </div>`;
  }).join('');
  const sub = oLines.reduce((t, l) => { const p = oProducts.find((x) => x.id === l.productId); return t + (p ? p.price * l.qty : 0); }, 0);
  $('#oTotal').textContent = money(sub + (Number($('#oDelivery').value) || 0));
}
$('#oItems').onchange = (e) => {
  const row = e.target.closest('.oline'); if (!row || e.target.dataset.k !== 'productId') return;
  const l = oLines[row.dataset.i]; l.productId = e.target.value; l.size = ''; l.color = '';
  const p = oProducts.find((x) => x.id === l.productId);
  if (p) { if (p.sizes.length === 1) l.size = p.sizes[0]; if (p.colors.length === 1) l.color = p.colors[0]; }
  drawLines();
};
$('#oItems').onclick = (e) => {
  const row = e.target.closest('.oline'); if (!row) return; const l = oLines[row.dataset.i];
  const pill = e.target.closest('.pills button'); if (pill && !pill.disabled) { l[pill.parentNode.dataset.k] = pill.dataset.v; drawLines(); }
  const q = e.target.closest('[data-q]'); if (q) { l.qty = Math.min(99, Math.max(1, l.qty + +q.dataset.q)); drawLines(); }
  if (e.target.closest('[data-rm]')) { oLines.splice(row.dataset.i, 1); drawLines(); }
};
$('#oAddItem').onclick = () => { oLines.push({ productId: '', size: '', color: '', qty: 1 }); drawLines(); };
$('#oDelivery').oninput = drawLines;
$('#addOrder').onclick = openAddOrder;
$('#oModal').onclick = (e) => { if (e.target.id === 'oModal' || e.target.closest('[data-oclose]')) $('#oModal').hidden = true; };
$('#oForm').onsubmit = async (e) => {
  e.preventDefault();
  const lines = oLines.filter((l) => l.productId);
  if (!lines.length) return toast('Choose at least one product.');
  for (const l of lines) {
    const p = oProducts.find((x) => x.id === l.productId);
    if (p.sizes.length && !l.size) return toast(`Choose the size for ${esc(p.name)}.`);
    if (p.colors.length > 1 && !l.color) return toast(`Choose the colour for ${esc(p.name)}.`);
  }
  const btn = $('#oForm button[type=submit]'); btn.disabled = true;
  try {
    const o = await api('/api/admin/orders', { method: 'POST', body: { name: $('#oName').value, phone: $('#oPhone').value, region: $('#oRegion').value, city: $('#oCity').value, address: $('#oAddress').value, notes: $('#oNotes').value, source: $('#oSource').value, day: $('#oDay').value, delivery: $('#oDelivery').value, status: $('#oStatus').value, items: lines } });
    $('#oModal').hidden = true;
    toast(`Order #${o.number} saved`);
    oFilter = ''; $$('#oTabs button').forEach((x) => x.classList.toggle('on', !x.dataset.s));
    loadOrders(); refreshPill();
  } catch (err) { toast(esc(err.message || 'Could not save')); }
  btn.disabled = false;
};
async function refreshPill() { const s = await api('/api/admin/stats?month=' + todayKey().slice(0, 7)); $('#newPill').textContent = s.newOrders || ''; }

// ---------- products: list ----------
let products = [];
const pf = { tab: 'all', q: '', cat: '' };
const keysOf = (p) => (p.sizes.length ? p.sizes : ['_']);
const totalStock = (p) => keysOf(p).reduce((n, k) => n + (parseInt(p.stock?.[k], 10) || 0), 0);
const isOut = (p) => !p.inStock || (p.trackStock && totalStock(p) === 0);
function inventory(p) {
  if (!p.inStock) return '<span class="inv out">Marked sold out</span>';
  if (!p.trackStock) return '<span class="inv off">Not tracked</span>';
  const total = totalStock(p);
  if (!total) return '<span class="inv out">Sold out</span>';
  const outs = p.sizes.filter((s) => !(parseInt(p.stock?.[s], 10) > 0));
  return `<span class="inv ${outs.length ? 'low' : ''}">${total} in stock${p.sizes.length > 1 ? ` · ${p.sizes.length} sizes` : ''}${outs.length ? ` · ${outs.map(esc).join(', ')} sold out` : ''}</span>`;
}
const statusBadge = (p) => (p.status === 'draft' ? '<span class="badge">Draft</span>' : '<span class="badge green">Active</span>');
const cats = () => [...new Set(products.map((p) => p.category).filter(Boolean))].sort();

async function loadProducts() {
  products = await api('/api/admin/products');
  $('#reorder').hidden = true; $('#pListCard').hidden = false; $('#addProduct').hidden = false;
  const c = cats();
  $('#pCat').innerHTML = '<option value="">All categories</option>' + c.map((x) => `<option ${x === pf.cat ? 'selected' : ''}>${esc(x)}</option>`).join('');
  if (!c.includes(pf.cat)) pf.cat = '';
  $('#cats').innerHTML = c.map((x) => `<option value="${esc(x)}">`).join('');
  drawProducts();
}
function drawProducts() {
  const active = products.filter((p) => p.status !== 'draft').length;
  $('#pCount').textContent = products.length ? `${products.length} product${products.length > 1 ? 's' : ''} · ${active} on the website` : 'Add, price and manage everything in the shop.';
  const q = pf.q.trim().toLowerCase();
  const list = products.filter((p) =>
    (pf.tab === 'all' || (pf.tab === 'active' && p.status !== 'draft') || (pf.tab === 'draft' && p.status === 'draft') || (pf.tab === 'out' && isOut(p))) &&
    (!pf.cat || p.category === pf.cat) &&
    (!q || [p.name, p.category, p.sku, ...p.colors].join(' ').toLowerCase().includes(q)));
  $('#reorderBtn').hidden = products.length < 2;
  if (!products.length) { $('#pRows').innerHTML = '<tr><td colspan="7" class="empty">No products yet. Click <b>Add product</b> to create the first one.</td></tr>'; return; }
  if (!list.length) { $('#pRows').innerHTML = '<tr><td colspan="7" class="empty">No products match.</td></tr>'; return; }
  $('#pRows').innerHTML = list.map((p) => `<tr data-id="${p.id}">
    <td class="p"><div class="prod">${p.images[0] ? `<img class="thumb" src="${esc(p.images[0])}" alt="" loading="lazy">` : `<span class="thumb">${IMG_ICON}</span>`}<div><b>${esc(p.name)}</b><small>${[p.sku, p.colors.join(', ')].filter(Boolean).map(esc).join(' · ')}</small></div></div></td>
    <td class="s">${statusBadge(p)}</td>
    <td class="i">${inventory(p)}</td>
    <td class="cat">${esc(p.category) || '<span class="muted">—</span>'}</td>
    <td class="pr num price">${money(p.price)}${p.comparePrice > p.price ? `<s>${money(p.comparePrice)}</s>` : ''}</td>
    <td class="m num"><button class="more" data-more="${p.id}" aria-label="More actions">⋯</button></td>
  </tr>`).join('');
}
$('#pTabs').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; pf.tab = b.dataset.f; $$('#pTabs button').forEach((x) => x.classList.toggle('on', x === b)); drawProducts(); };
$('#pSearch').oninput = (e) => { pf.q = e.target.value; drawProducts(); };
$('#pCat').onchange = (e) => { pf.cat = e.target.value; drawProducts(); };
$('#addProduct').onclick = () => openEditor(null);
$('#pRows').addEventListener('click', (e) => {
  const more = e.target.closest('[data-more]');
  if (more) { e.stopPropagation(); return openMenu(more, products.find((p) => p.id === more.dataset.more)); }
  const tr = e.target.closest('tr[data-id]');
  if (tr) openEditor(products.find((p) => p.id === tr.dataset.id));
});

// "Change order": grab any product and drag it (mouse or finger)
function openReorder() {
  $('#pListCard').hidden = true; $('#reorderBtn').hidden = true; $('#addProduct').hidden = true;
  $('#reorder').hidden = false;
  $('#roGrid').innerHTML = products.map((p) => `<div class="rcard" data-id="${p.id}">
    ${p.images[0] ? `<img src="${esc(p.images[0])}" alt="" draggable="false">` : '<div class="noimg"></div>'}
    <span class="no"></span><div class="nm">${esc(p.name)}</div></div>`).join('');
  renumber();
}
function closeReorder() {
  $('#reorder').hidden = true; $('#pListCard').hidden = false; $('#addProduct').hidden = false;
  drawProducts();
}
const renumber = () => $$('#roGrid .rcard').forEach((c, i) => { $('.no', c).textContent = i + 1; });
$('#reorderBtn').onclick = openReorder;
$('#roCancel').onclick = closeReorder;
$('#roSave').onclick = async () => {
  const ids = $$('#roGrid .rcard').map((c) => c.dataset.id);
  try {
    await api('/api/admin/products-order', { method: 'PUT', body: { ids } });
    products.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    closeReorder();
    toast('Saved — the website now shows the products in this order');
  } catch (x) { toast(esc(x.message)); }
};
let rd = null;
$('#roGrid').addEventListener('pointerdown', (e) => {
  const card = e.target.closest('.rcard'); if (!card || e.button > 0) return;
  e.preventDefault();
  const r = card.getBoundingClientRect();
  const ghost = card.cloneNode(true);
  ghost.classList.add('ghost');
  Object.assign(ghost.style, { width: r.width + 'px', left: r.left + 'px', top: r.top + 'px' });
  document.body.append(ghost);
  card.classList.add('hole');
  rd = { card, ghost, dx: e.clientX - r.left, dy: e.clientY - r.top };
  card.setPointerCapture?.(e.pointerId);
});
$('#roGrid').addEventListener('pointermove', (e) => {
  if (!rd) return;
  rd.ghost.style.left = e.clientX - rd.dx + 'px';
  rd.ghost.style.top = e.clientY - rd.dy + 'px';
  // scroll when dragging near the top or bottom of the screen
  if (e.clientY < 70) scrollBy(0, -14); else if (e.clientY > innerHeight - 70) scrollBy(0, 14);
  const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.rcard');
  if (!over || over === rd.card || over.parentNode !== $('#roGrid')) return;
  const b = over.getBoundingClientRect();
  const cards = $$('#roGrid .rcard');
  const after = cards.indexOf(over) > cards.indexOf(rd.card);
  if (after ? e.clientX > b.left + b.width * 0.3 || e.clientY > b.bottom - 4 : e.clientX < b.right - b.width * 0.3 || e.clientY < b.top + 4) {
    after ? over.after(rd.card) : over.before(rd.card);
    renumber();
  }
});
const endDrag = () => { if (!rd) return; rd.ghost.remove(); rd.card.classList.remove('hole'); rd = null; };
$('#roGrid').addEventListener('pointerup', endDrag);
$('#roGrid').addEventListener('pointercancel', endDrag);

// "⋯" menu
function openMenu(btn, p) {
  const m = $('#menu');
  m.innerHTML = `<button data-a="edit">Edit</button><button data-a="dup">Duplicate</button><button data-a="status">${p.status === 'draft' ? 'Publish (make active)' : 'Hide (make draft)'}</button><button data-a="stock">${p.inStock ? 'Mark as sold out' : 'Mark as available'}</button><button data-a="view">View on website</button><button data-a="del" class="red">Delete</button>`;
  m.hidden = false;
  const r = btn.getBoundingClientRect();
  m.style.top = Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8) + 'px';
  m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px';
  m.onclick = async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    m.hidden = true;
    try {
      if (a === 'edit') openEditor(p);
      if (a === 'view') open('/product?id=' + p.id, '_blank');
      if (a === 'dup') { const c = await api('/api/admin/products', { method: 'POST', body: { ...p, name: p.name + ' (copy)', status: 'draft' } }); toast('Copy created as a draft'); await loadProducts(); openEditor(products.find((x) => x.id === c.id)); }
      if (a === 'status') { await api('/api/admin/products/' + p.id, { method: 'PUT', body: { ...p, status: p.status === 'draft' ? 'active' : 'draft' } }); toast(p.status === 'draft' ? 'Product is now on the website' : 'Product hidden from the website'); loadProducts(); }
      if (a === 'stock') { await api('/api/admin/products/' + p.id, { method: 'PUT', body: { ...p, inStock: !p.inStock } }); loadProducts(); }
      if (a === 'del' && confirm(`Delete "${p.name}"? This cannot be undone.`)) { await api('/api/admin/products/' + p.id, { method: 'DELETE' }); toast('Product deleted'); loadProducts(); }
    } catch (x) { toast(esc(x.message)); }
  };
}
document.addEventListener('click', (e) => { if (!e.target.closest('#menu')) $('#menu').hidden = true; });
addEventListener('scroll', () => ($('#menu').hidden = true), { passive: true });

// ---------- products: editor ----------
let editing = null, d = null, dirty = false;
const blank = () => ({ name: '', description: '', price: '', comparePrice: '', category: '', sizes: [], colors: [], images: [], inStock: true, featured: false, status: 'active', fit: 'true', sku: '', trackStock: false, stock: {}, colorImages: {} });

function openEditor(p) {
  if (view === 'product' && !leaveEditor()) return;
  editing = p;
  d = p ? JSON.parse(JSON.stringify({ ...blank(), ...p })) : blank();
  if (!d.comparePrice) d.comparePrice = '';
  const f = $('#pForm');
  $('#fName').value = d.name; $('#fDesc').value = d.description; $('#fPrice').value = d.price; $('#fCompare').value = d.comparePrice;
  $('#fCat').value = d.category; $('#fSku').value = d.sku; $('#fStatus').value = d.status; $('#fFit').value = d.fit || 'true';
  $('#fFeatured').checked = d.featured; $('#fInStock').checked = d.inStock; $('#fTrack').checked = d.trackStock;
  $('#pTitle').textContent = p ? p.name : 'Add product';
  $('#pDelete').hidden = !p;
  $('#pView').hidden = !p || p.status === 'draft';
  if (p) $('#pView').href = '/product?id=' + p.id;
  if (!products.length) loadProducts();
  drawCatPick(); drawImgs(); drawChips('sizes'); drawChips('colors'); drawColorPhotos(); drawStock(); drawSale(); drawBadge(); drawPreview();
  dirty = false;
  show('product');
  history.replaceState(null, '', location.pathname + location.search + '#products');
  if (!p) setTimeout(() => $('#fName').focus(), 50);
  f.scrollTop = 0;
}
function leaveEditor() {
  if (view !== 'product' || !dirty) return true;
  if (!confirm('You have unsaved changes. Leave without saving?')) return false;
  dirty = false;
  return true;
}
addEventListener('beforeunload', (e) => { if (view === 'product' && dirty) { e.preventDefault(); e.returnValue = ''; } });
$('#pBack').onclick = () => go('products');
const touch = () => { dirty = true; drawPreview(); };

// plain fields
for (const [id, key] of [['fName', 'name'], ['fDesc', 'description'], ['fPrice', 'price'], ['fCompare', 'comparePrice'], ['fSku', 'sku']]) {
  $('#' + id).addEventListener('input', (e) => { d[key] = e.target.value; if (key.includes('rice')) drawSale(); touch(); });
}
$('#fCat').addEventListener('input', (e) => { d.category = e.target.value; drawCatPick(); touch(); });
$('#fStatus').onchange = (e) => { d.status = e.target.value; drawBadge(); touch(); };
$('#fFit').onchange = (e) => { d.fit = e.target.value; touch(); };
$('#fFeatured').onchange = (e) => { d.featured = e.target.checked; touch(); };
$('#fInStock').onchange = (e) => { d.inStock = e.target.checked; drawBadge(); touch(); };
$('#fTrack').onchange = (e) => { d.trackStock = e.target.checked; drawStock(); drawBadge(); touch(); };

function drawBadge() {
  const b = $('#pBadge');
  if (d.status === 'draft') { b.className = 'badge'; b.textContent = 'Draft'; }
  else if (!d.inStock || (d.trackStock && totalStock(d) === 0)) { b.className = 'badge red'; b.textContent = 'Sold out'; }
  else { b.className = 'badge green'; b.textContent = 'Active'; }
}
function drawSale() {
  const p = Number(d.price), c = Number(d.comparePrice);
  $('#saleHint').innerHTML = c > p && p > 0
    ? `Shown on the website as a sale: <b>${money(p)}</b> <s>${money(c)}</s> — ${Math.round((1 - p / c) * 100)}% off.`
    : 'To show a sale, enter the old price as the compare-at price.';
}
function drawCatPick() {
  $('#catPick').innerHTML = cats().map((c) => `<button type="button" class="${c === d.category ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
}
$('#catPick').onclick = (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; d.category = b.dataset.cat; $('#fCat').value = d.category; drawCatPick(); touch(); };

// chips (sizes / colours)
function drawChips(key) {
  const box = $(key === 'sizes' ? '#sizeChips' : '#colorChips');
  box.innerHTML = d[key].map((v, i) => `<span class="chip">${esc(v)}<button type="button" data-i="${i}" aria-label="Remove ${esc(v)}">×</button></span>`).join('')
    + `<input type="text" placeholder="${key === 'sizes' ? 'Type a size and press Enter' : 'Type a colour and press Enter'}" aria-label="Add ${key === 'sizes' ? 'size' : 'colour'}">`;
  const input = $('input', box);
  const add = (raw) => {
    const vals = raw.split(',').map((s) => s.trim()).filter(Boolean);
    let added = false;
    for (const v of vals) if (!d[key].some((x) => x.toLowerCase() === v.toLowerCase()) && d[key].length < 30) { d[key].push(v.slice(0, 40)); added = true; }
    if (added) { if (key === 'sizes') drawStock(); else drawColorPhotos(); drawChips(key); touch(); $('input', box).focus(); }
  };
  input.onkeydown = (e) => {
    if ((e.key === 'Enter' || e.key === ',') && input.value.trim()) { e.preventDefault(); add(input.value); }
    else if (e.key === 'Enter') e.preventDefault();
    else if (e.key === 'Backspace' && !input.value && d[key].length) { d[key].pop(); if (key === 'sizes') drawStock(); else drawColorPhotos(); drawChips(key); touch(); $('input', box).focus(); }
  };
  input.onblur = () => input.value.trim() && add(input.value);
  box.onclick = (e) => {
    const b = e.target.closest('[data-i]');
    if (b) { d[key].splice(+b.dataset.i, 1); if (key === 'sizes') drawStock(); else drawColorPhotos(); drawChips(key); touch(); return; }
    if (e.target === box) input.focus();
  };
}
$('.presets').onclick = (e) => {
  const b = e.target.closest('[data-preset]'); if (!b) return;
  d.sizes = b.dataset.preset.split(','); drawChips('sizes'); drawStock(); touch();
};

// stock per size
function drawStock() {
  const box = $('#stockBox');
  if (!d.trackStock) { box.innerHTML = ''; return; }
  const rows = keysOf(d);
  box.innerHTML = `<table class="stock"><thead><tr><th>${d.sizes.length ? 'Size' : 'Product'}</th><th>Pieces available</th></tr></thead><tbody>
    ${rows.map((k) => `<tr><td>${k === '_' ? 'All' : esc(k)}</td><td><input class="in" type="number" min="0" step="1" inputmode="numeric" data-k="${esc(k)}" value="${parseInt(d.stock[k], 10) || 0}"></td></tr>`).join('')}
    ${rows.length > 1 ? `<tr class="tot"><td>Total</td><td style="text-align:right;padding-right:22px" id="stockTot">${totalStock(d)}</td></tr>` : ''}
  </tbody></table>`;
  $$('input[data-k]', box).forEach((i) => (i.oninput = () => {
    d.stock[i.dataset.k] = Math.max(0, parseInt(i.value, 10) || 0);
    if ($('#stockTot')) $('#stockTot').textContent = totalStock(d);
    drawBadge(); touch();
  }));
}

// photos: upload (click or drop files), drag to reorder, remove
function drawImgs() {
  const box = $('#pImgs');
  box.className = 'imgs' + (d.images.length ? '' : ' none');
  box.innerHTML = d.images.map((u, i) => `<div class="im" draggable="true" data-i="${i}"><img src="${esc(u)}" alt="">${i === 0 ? '<span class="main">Main photo</span>' : ''}<button type="button" class="rm" data-rm="${i}" aria-label="Remove photo">✕</button></div>`).join('')
    + `<div class="drop" role="button" tabindex="0"><div><b>${d.images.length ? 'Add more' : 'Add photos'}</b>or drag them here</div></div>`;
  drawColorPhotos();
}

// which photo belongs to which colour (the shop shows it when the colour is picked)
function drawColorPhotos() {
  const box = $('#colorPhotos');
  for (const c of Object.keys(d.colorImages)) if (!d.colors.includes(c) || !d.images.includes(d.colorImages[c])) delete d.colorImages[c];
  if (d.colors.length < 2 || d.images.length < 2) { box.innerHTML = ''; return; }
  box.innerHTML = '<div class="cp-h">Photo for each colour — shown when a customer picks that colour</div>' + d.colors.map((c) => `<div class="cp"><b>${esc(c)}</b><div class="ths">${d.images.map((u) => `<button type="button" class="${d.colorImages[c] === u ? 'on' : ''}" data-c="${esc(c)}" data-u="${esc(u)}" aria-label="Use this photo for ${esc(c)}"><img src="${esc(u)}" alt=""></button>`).join('')}</div></div>`).join('');
}
$('#colorPhotos').onclick = (e) => {
  const b = e.target.closest('[data-c]'); if (!b) return;
  const { c, u } = b.dataset;
  if (d.colorImages[c] === u) delete d.colorImages[c]; else d.colorImages[c] = u;
  drawColorPhotos(); touch();
};
$('#pImgs').addEventListener('click', (e) => {
  const rm = e.target.closest('[data-rm]');
  if (rm) { d.images.splice(+rm.dataset.rm, 1); drawImgs(); touch(); return; }
  if (e.target.closest('.drop')) $('#pFile').click();
});
$('#pImgs').addEventListener('keydown', (e) => { if (e.target.closest('.drop') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); $('#pFile').click(); } });
$('#pFile').onchange = async (e) => { await addPhotos(e.target.files); e.target.value = ''; };
async function addPhotos(files) {
  try { const urls = await uploadFiles(files); if (urls.length) { d.images.push(...urls); d.images = d.images.slice(0, 10); drawImgs(); touch(); } }
  catch (x) { toast(esc(x.message)); }
}
let dragImg = null;
const media = $('#media');
media.addEventListener('dragstart', (e) => { const im = e.target.closest('.im'); if (!im) return; dragImg = +im.dataset.i; im.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'img'); });
media.addEventListener('dragend', () => { dragImg = null; $$('#pImgs .dragging, #pImgs .over').forEach((x) => x.classList.remove('dragging', 'over')); });
media.addEventListener('dragover', (e) => {
  e.preventDefault();
  if (dragImg === null) { media.classList.add('hot'); return; }
  $$('#pImgs .over').forEach((x) => x.classList.remove('over'));
  e.target.closest('.im')?.classList.add('over');
});
media.addEventListener('dragleave', (e) => { if (!media.contains(e.relatedTarget)) media.classList.remove('hot'); });
media.addEventListener('drop', (e) => {
  e.preventDefault();
  media.classList.remove('hot');
  if (dragImg === null) { if (e.dataTransfer.files.length) addPhotos(e.dataTransfer.files); return; }
  const target = e.target.closest('.im');
  if (target && +target.dataset.i !== dragImg) {
    const [moved] = d.images.splice(dragImg, 1);
    d.images.splice(+target.dataset.i, 0, moved);
    drawImgs(); touch();
  }
});

function drawPreview() {
  const p = Number(d.price), c = Number(d.comparePrice);
  $('#pPreview').innerHTML = `<div class="card-h"><h2>How it looks in the shop</h2></div>
    <div class="pv-img">${d.images[0] ? `<img src="${esc(d.images[0])}" alt="">` : ''}</div>
    <b>${esc(d.name) || '<span class="muted">Product title</span>'}</b>
    <div class="pv-price">${p ? (c > p ? `<span class="sale">${money(p)}</span><s>${money(c)}</s>` : money(p)) : '<span class="muted">$0</span>'}</div>`;
}

$('#pForm').onsubmit = async (e) => {
  e.preventDefault();
  if (!d.name.trim()) { toast('Please give the product a title'); $('#fName').focus(); return; }
  if (!(Number(d.price) > 0)) { toast('Please enter a price'); $('#fPrice').focus(); return; }
  if (d.status === 'active' && !d.images.length && !confirm('This product has no photo yet. Save it anyway?')) return;
  const stock = {};
  for (const k of keysOf(d)) stock[k] = parseInt(d.stock[k], 10) || 0;
  const body = { ...d, stock };
  $$('#pForm button[type=submit], #pSave').forEach((b) => (b.disabled = true));
  try {
    const saved = await api('/api/admin/products' + (editing ? '/' + editing.id : ''), { method: editing ? 'PUT' : 'POST', body });
    toast(editing ? 'Saved' : saved.status === 'draft' ? 'Product saved as a draft' : 'Product added — it is live on the website');
    dirty = false;
    await loadProducts();
    openEditor(products.find((x) => x.id === saved.id));
  } catch (x) { toast(esc(x.message)); }
  finally { $$('#pForm button[type=submit], #pSave').forEach((b) => (b.disabled = false)); }
};
$('#pDelete').onclick = async () => {
  if (!editing || !confirm(`Delete "${editing.name}"? This cannot be undone.`)) return;
  await api('/api/admin/products/' + editing.id, { method: 'DELETE' });
  dirty = false; toast('Product deleted'); go('products');
};
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 's' && view === 'product') { e.preventDefault(); $('#pForm').requestSubmit(); }
  if (e.key === 'Escape') $('#menu').hidden = true;
});

// ---------- homepage content ----------
let content = {};
async function loadContent() {
  const s = await api('/api/admin/settings');
  content = { ...(s.content || {}) };
  const f = $('#cForm');
  $$('[data-def]', f).forEach((i) => { i.placeholder = ''; i.value = content[i.name] || i.dataset.def; });
  f.announcement.value = s.announcement || '';
  f.christmasMode.checked = !!s.christmasMode;
  $('#cErr').textContent = '';
  drawPicks();
}
const DEF_IMG = { heroImage: 'data/seed/check-jacket-cream.jpg', aboutImage: 'data/seed/dot-set-beige.jpg' };
function drawPicks() {
  $$('#cForm [data-img]').forEach((box) => {
    const k = box.dataset.img, own = content[k] && content[k] !== DEF_IMG[k], u = content[k] || DEF_IMG[k];
    box.innerHTML = `<div class="ph"><img src="${esc(u)}" alt=""></div><div class="acts">
      <button type="button" class="btn ghost sm" data-up="${k}">Change photo</button>
      ${own ? `<button type="button" class="btn ghost sm" data-auto="${k}">Back to the original photo</button>` : ''}
      <input type="file" accept="image/*" hidden data-file="${k}"></div>`;
  });
}
$('#cForm').addEventListener('click', (e) => {
  const up = e.target.closest('[data-up]'); if (up) return $(`[data-file="${up.dataset.up}"]`).click();
  const auto = e.target.closest('[data-auto]'); if (auto) { delete content[auto.dataset.auto]; drawPicks(); }
});
$('#cForm').addEventListener('change', async (e) => {
  const k = e.target.dataset?.file; if (!k) return;
  try { const [u] = await uploadFiles(e.target.files); if (u) { content[k] = u; drawPicks(); } } catch (x) { toast(esc(x.message)); }
});
$('#cForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  const c = {};
  $$('[data-def]', f).forEach((i) => { const v = i.value.trim(); if (v && v !== i.dataset.def.trim()) c[i.name] = v; });
  for (const k of ['heroImage', 'aboutImage']) if (content[k]) c[k] = content[k];
  try { await api('/api/admin/settings', { method: 'PUT', body: { content: c, announcement: f.announcement.value, christmasMode: f.christmasMode.checked } }); toast('Homepage saved — <a href="./" target="_blank" style="color:#fff">view it</a>', 5000); loadContent(); }
  catch (x) { $('#cErr').textContent = x.message; }
};

// ---------- settings ----------
async function loadSettings() {
  const s = await api('/api/admin/settings');
  const f = $('#setForm');
  for (const [k, v] of Object.entries(s)) if (f[k] && typeof v !== 'object') f[k].value = v;
  $('#pw1').value = ''; $('#pw2').value = ''; $('#pwErr').textContent = '';
  $('#setErr').textContent = '';
  $('#pixelStatus').innerHTML = [['Meta', s.metaPixelId], ['TikTok', s.tiktokPixelId], ['Google', s.googleTagId]].map(([n, v]) => `<span class="badge ${v ? 'green' : ''}">${n} ${v ? 'on' : 'off'}</span>`).join('');
}
$('#setForm').onsubmit = async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target));
  try { await api('/api/admin/settings', { method: 'PUT', body }); toast('Settings saved'); loadSettings(); }
  catch (x) { $('#setErr').textContent = x.message; }
};

$('#pwSave').onclick = async () => {
  const a = $('#pw1').value, b = $('#pw2').value, err = $('#pwErr');
  err.textContent = '';
  if (a.length < 8) { err.textContent = 'The password must be at least 8 characters.'; return $('#pw1').focus(); }
  if (a !== b) { err.textContent = "The two passwords don't match."; return $('#pw2').focus(); }
  $('#pwSave').disabled = true;
  try { await api('/api/admin/settings', { method: 'PUT', body: { newPassword: a } }); $('#pw1').value = ''; $('#pw2').value = ''; toast('Password changed. Use the new one next time you log in.', 5000); }
  catch (x) { err.textContent = x.message; }
  $('#pwSave').disabled = false;
};

// ---------- start ----------
async function start() {
  try { await api('/api/admin/me'); } catch { return; }
  $('#login').hidden = true; $('#app').hidden = false;
  const h = +new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: 'numeric', hour12: false }).format(new Date());
  $('#hello').textContent = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  connectLive();
  refreshPill().catch(() => {});
  const tab = location.hash.slice(1);
  go(TABS.includes(tab) ? tab : 'overview');
}
start();
