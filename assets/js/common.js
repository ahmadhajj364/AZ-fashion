// Shared storefront code: header, menu, bag drawer, search, footer, visitor tracking, ad pixels.
const AZ = (() => {
  const icons = {
    bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M5 8h14l-1 12.5a1 1 0 0 1-1 .9H7a1 1 0 0 1-1-.9L5 8Z"/><path d="M9 10V6.5a3 3 0 0 1 6 0V10"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M3.5 8h17M3.5 16h17"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.9 9.9 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.2-1.150l-.3-.18-3.07.9.92-2.98-.2-.31A8.2 8.2 0 1 1 12.04 20.1Zm4.5-6.14c-.25-.12-1.46-.72-1.690-.8-.23-.08-.39-.12-.56.12-.16.25-.64.8-.78.97-.15.16-.29.18-.54.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.72-1.33.08-.16.04-.3-.02-.43l-.76-1.83c-.2-.48-.4-.41-.56-.42h-.47a.9.9 0 0 0-.66.31 2.77 2.77 0 0 0-.86 2.06 4.8 4.8 0 0 0 1 2.55 11 11 0 0 0 4.2 3.7c1.57.68 2.18.73 2.96.62.48-.07 1.46-.6 1.67-1.18.2-.58.2-1.08.14-1.18-.06-.1-.22-.17-.47-.29Z"/></svg>',
    truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2 6h11v10H2zM13 9h4l3 3v4h-7"/><circle cx="6" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></svg>',
    cash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="2.5" y="6" width="19" height="12" rx="1.5"/><circle cx="12" cy="12" r="2.6"/></svg>',
    swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  };

  let settings = {
    storeName: 'AZ Fashion', whatsapp: '96181785025', phoneDisplay: '+961 81 785 025', instagram: '', email: '',
    address: 'Lebanon', currency: 'USD', deliveryFee: 4, freeDeliveryOver: 0, deliveryDays: '2–4 working days',
    announcement: '', christmasMode: true, metaPixelId: '', tiktokPixelId: '', googleTagId: '',
  };
  let catalog = null;

  const money = (n) => '$' + (Math.round(Number(n) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const waLink = (text) => `https://wa.me/${settings.whatsapp}?text=${encodeURIComponent(text)}`;
  const igHandle = () => settings.instagram.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/$/, '');
  const $ = (s) => document.querySelector(s);

  let loadError = false;
  async function products() {
    if (!catalog) {
      try { const r = await fetch('/api/products'); const d = await r.json(); if (!r.ok || !Array.isArray(d)) throw 0; catalog = d; loadError = false; }
      catch { catalog = []; loadError = true; }
    }
    return catalog;
  }
  const categories = (list) => [...new Set(list.map((p) => p.category).filter(Boolean))];

  // ---------- bag (saved in the browser) ----------
  const BAG = 'az_bag';
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
  const bag = {
    get: () => { try { return JSON.parse(store.get(BAG)) || []; } catch { return []; } },
    set(items) { store.set(BAG, JSON.stringify(items)); updateCount(); },
    add(item) {
      const items = bag.get();
      const same = items.find((i) => i.productId === item.productId && i.size === item.size && i.color === item.color);
      if (same) same.qty = Math.min(20, same.qty + item.qty); else items.push(item);
      bag.set(items);
    },
    count: () => bag.get().reduce((t, i) => t + i.qty, 0),
  };
  function updateCount() { document.querySelectorAll('.bag-count').forEach((el) => { const n = bag.count(); el.textContent = n || ''; el.dataset.n = n; }); }
  function addToBag(p, size, color, qty = 1) {
    bag.add({ productId: p.id, name: p.name, price: p.price, image: (p.colorImages || {})[color] || p.images[0] || '', size, color, qty });
    adEvent('AddToCart', { value: p.price * qty, ids: [p.id], name: p.name, qty });
    openBag();
  }

  // ---------- layout ----------
  function header(cats) {
    const catLinks = cats.slice(0, 3).map((c) => `<a href="./?c=${encodeURIComponent(c)}#shop">${esc(c)}</a>`).join('');
    const hol = settings.christmasMode ? '<a class="hol" href="./?c=holiday#shop">Christmas Collection</a>' : '<a href="./?c=new#shop">New In</a>';
    return `
      <div class="announce" id="announce"></div>
      <header class="site-header">
        <div class="wrap">
          <div style="display:flex;align-items:center;gap:4px">
            <button class="icon-btn menu-btn" aria-label="Open menu" data-open="menu">${icons.menu}</button>
            <nav class="nav" aria-label="Main">${hol}<a href="./#shop">Shop All</a>${catLinks}<a href="./#about">About</a></nav>
          </div>
          <a href="./" class="logo" aria-label="AZ Fashion home"><img src="assets/img/logo-dark.png" alt="AZ Fashion" width="516" height="461"></a>
          <div class="tools">
            <button class="icon-btn" aria-label="Search" data-open="search">${icons.search}</button>
            <button class="icon-btn" aria-label="Shopping bag" data-open="bag">${icons.bag}<span class="bag-count"></span></button>
          </div>
        </div>
      </header>
      <div class="scrim" id="scrim"></div>
      <aside class="drawer left" id="menu" aria-label="Menu">
        <div class="drawer-head"><img src="assets/img/logo-mark-dark.png" alt="AZ" style="height:26px"><button class="icon-btn" aria-label="Close" data-close>${icons.close}</button></div>
        <div class="drawer-body">
          <nav class="mnav">${hol}<a href="./#shop">Shop All</a>${cats.map((c) => `<a href="./?c=${encodeURIComponent(c)}#shop">${esc(c)}</a>`).join('')}<a href="./#about">About</a></nav>
          <div class="mnav-help">
            <a href="${waLink('Hello AZ Fashion!')}" target="_blank" rel="noopener">WhatsApp ${esc(settings.phoneDisplay)}</a>
            <span>Delivery all over Lebanon · Cash on delivery</span>
          </div>
        </div>
      </aside>
      <aside class="drawer right" id="bag" aria-label="Shopping bag">
        <div class="drawer-head"><h2>Your bag</h2><button class="icon-btn" aria-label="Close" data-close>${icons.close}</button></div>
        <div class="drawer-body" id="bagBody"></div>
        <div class="drawer-foot" id="bagFoot"></div>
      </aside>
      <div class="search" id="search" role="dialog" aria-label="Search">
        <div class="wrap">
          <div class="bar">${icons.search}<input id="q" placeholder="Search dresses, sets, knitwear…" autocomplete="off"><button class="icon-btn" aria-label="Close" data-close>${icons.close}</button></div>
          <div class="res" id="qres"></div>
        </div>
      </div>`;
  }

  function footer(cats) {
    const ig = igHandle();
    return `
      <footer class="site-footer">
        <div class="wrap">
          <div class="cols">
            <div class="brand"><img src="assets/img/logo-dark.png" alt="AZ Fashion"><p style="max-width:300px;margin:0">Women's clothing from Lebanon. Delivered to your door, paid in cash when it arrives.</p></div>
            <div><h4>Shop</h4><ul><li><a href="./#shop">Shop All</a></li>${cats.slice(0, 4).map((c) => `<li><a href="./?c=${encodeURIComponent(c)}#shop">${esc(c)}</a></li>`).join('')}</ul></div>
            <div><h4>Help</h4><ul>
              <li><a href="${waLink('Hello AZ Fashion! I have a question.')}" target="_blank" rel="noopener">WhatsApp ${esc(settings.phoneDisplay)}</a></li>
              ${ig ? `<li><a href="https://instagram.com/${esc(ig)}" target="_blank" rel="noopener">Instagram</a></li>` : ''}
              ${settings.email ? `<li><a href="mailto:${esc(settings.email)}">${esc(settings.email)}</a></li>` : ''}
              <li><a href="terms.html#delivery">Delivery</a></li><li><a href="terms.html#exchanges">Exchanges</a></li></ul></div>
            <div><h4>Legal</h4><ul><li><a href="privacy.html">Privacy Policy</a></li><li><a href="terms.html">Terms of Use</a></li></ul></div>
          </div>
          <div class="bottom"><span>© ${new Date().getFullYear()} ${esc(settings.storeName)}</span><span>Cash on delivery · All over Lebanon</span></div>
        </div>
      </footer>
      <a class="wa-float" href="${waLink('Hello AZ Fashion!')}" target="_blank" rel="noopener" aria-label="Chat with us on WhatsApp">${icons.wa}</a>
      <div class="toast" id="toast" role="status"></div>`;
  }

  // ---------- drawers ----------
  let openEl = null;
  function open(id) {
    close();
    openEl = document.getElementById(id);
    openEl.classList.add('on');
    $('#scrim').classList.add('on');
    document.body.classList.add('locked');
    if (id === 'search') setTimeout(() => $('#q').focus(), 200);
  }
  function close() {
    if (!openEl) return;
    openEl.classList.remove('on'); $('#scrim').classList.remove('on'); document.body.classList.remove('locked'); openEl = null;
  }
  async function openBag() { await renderBag(); open('bag'); }

  async function renderBag() {
    const list = await products();
    const byId = Object.fromEntries(list.map((p) => [p.id, p]));
    const items = bag.get().filter((i) => byId[i.productId]).map((i) => ({ ...i, name: byId[i.productId].name, price: byId[i.productId].price, image: (byId[i.productId].colorImages || {})[i.color] || byId[i.productId].images[0] || i.image }));
    bag.set(items);
    const body = $('#bagBody'), foot = $('#bagFoot');
    if (!items.length) {
      body.innerHTML = `<div class="bag-empty"><p>Your bag is empty.</p><a class="btn line" href="./#shop" data-close>Start shopping</a></div>`;
      foot.innerHTML = ''; foot.style.display = 'none'; return;
    }
    foot.style.display = '';
    const sub = items.reduce((t, i) => t + i.price * i.qty, 0);
    body.innerHTML = items.map((i, n) => `
      <div class="bag-line">
        <a href="product.html?id=${encodeURIComponent(i.productId)}">${smallImg(i.image, 'alt=""')}</a>
        <div>
          <div class="top"><a href="product.html?id=${encodeURIComponent(i.productId)}">${esc(i.name)}</a><span>${money(i.price * i.qty)}</span></div>
          <div class="meta">${[i.size && 'Size ' + i.size, i.color].filter(Boolean).map(esc).join(' · ')}</div>
          <div class="row"><div class="stepper"><button data-n="${n}" data-d="-1" aria-label="Less">−</button><span>${i.qty}</span><button data-n="${n}" data-d="1" aria-label="More">+</button></div><button class="link muted" data-rm="${n}" style="font-size:13px">Remove</button></div>
        </div>
      </div>`).join('');
    const fee = settings.freeDeliveryOver > 0 && sub >= settings.freeDeliveryOver ? 0 : Number(settings.deliveryFee) || 0;
    foot.innerHTML = `
      <div class="sum-row"><span>Subtotal</span><span>${money(sub)}</span></div>
      <div class="sum-row muted" style="font-size:13.5px"><span>Delivery</span><span>${fee ? money(fee) : 'Free'}</span></div>
      <a class="btn block" href="bag.html">Checkout · ${money(sub + fee)}</a>
      <p class="muted" style="margin:0;font-size:12.5px;text-align:center">Pay cash when your order arrives.</p>`;
    body.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { const it = bag.get(); const i = it[+b.dataset.n]; i.qty = Math.min(20, Math.max(1, i.qty + +b.dataset.d)); bag.set(it); renderBag(); }));
    body.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { const it = bag.get(); it.splice(+b.dataset.rm, 1); bag.set(it); renderBag(); }));
  }

  async function runSearch() {
    const q = $('#q').value.trim().toLowerCase();
    const list = await products();
    const hits = q ? list.filter((p) => [p.name, p.category, p.description, ...p.colors].join(' ').toLowerCase().includes(q)) : list.slice(0, 6);
    $('#qres').innerHTML = hits.length
      ? hits.map((p) => `<a href="product.html?id=${encodeURIComponent(p.id)}">${smallImg(p.images[0], 'alt=""')}${esc(p.name)}<br><span class="muted">${money(p.price)}</span></a>`).join('')
      : `<p class="muted">Nothing found for “${esc(q)}”. <a class="link" href="${waLink('Hello AZ Fashion! Do you have ' + q + '?')}" target="_blank" rel="noopener">Ask us on WhatsApp</a></p>`;
  }

  function toast(text, ms = 2600) {
    const t = $('#toast'); if (!t) return;
    t.textContent = text; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms);
  }

  function applySettings() {
    document.body.classList.toggle('xmas', !!settings.christmasMode);
    const a = $('#announce');
    if (a) { a.textContent = settings.announcement || ''; a.style.display = settings.announcement ? '' : 'none'; }
  }

  // ---------- visitor tracking (anonymous id) ----------
  function track() {
    let vid = store.get('az_vid');
    if (!vid) { vid = Math.random().toString(36).slice(2) + Date.now().toString(36); store.set('az_vid', vid); }
    const body = () => JSON.stringify({ vid, path: location.pathname });
    const post = (url) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body(), keepalive: true }).catch(() => {});
    post('/api/track');
    setInterval(() => { if (document.visibilityState === 'visible') post('/api/ping'); }, 15000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') post('/api/ping'); });
    addEventListener('pagehide', () => navigator.sendBeacon && navigator.sendBeacon('/api/leave', body()));
  }

  // ---------- ad pixels (Meta, TikTok, Google) ----------
  function loadPixels() {
    const s = settings;
    if (/^\d{10,20}$/.test(s.metaPixelId)) {
      !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
      fbq('init', s.metaPixelId); fbq('track', 'PageView');
    }
    if (/^[A-Z0-9]{10,30}$/.test(s.tiktokPixelId)) {
      !function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=['page','track','identify','instances','debug','on','off','once','ready','alias','group','enableCookie','disableCookie'];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e,n){var i='https://analytics.tiktok.com/i18n/pixel/events.js';ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=i;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};var o=d.createElement('script');o.type='text/javascript';o.async=!0;o.src=i+'?sdkid='+e+'&lib='+t;var a=d.getElementsByTagName('script')[0];a.parentNode.insertBefore(o,a)};}(window,document,'ttq');
      ttq.load(s.tiktokPixelId); ttq.page();
    }
    if (/^(G|AW|GT)-[A-Z0-9]{4,20}$/.test(s.googleTagId)) {
      const g = document.createElement('script'); g.async = true; g.src = 'https://www.googletagmanager.com/gtag/js?id=' + s.googleTagId; document.head.appendChild(g);
      window.dataLayer = window.dataLayer || []; window.gtag = function () { dataLayer.push(arguments); };
      gtag('js', new Date()); gtag('config', s.googleTagId);
    }
  }
  // one call sends the same event to every pixel that is set up.
  // ev: ViewContent | AddToCart | InitiateCheckout | Purchase ; d: { value, ids, name, qty, orderId }
  function adEvent(ev, d = {}) {
    const cur = settings.currency || 'USD';
    try {
      if (window.fbq) fbq('track', ev, { value: d.value, currency: cur, content_ids: d.ids, content_name: d.name, content_type: 'product', num_items: d.qty }, d.orderId ? { eventID: 'order-' + d.orderId } : undefined);
      if (window.ttq) ttq.track(ev === 'Purchase' ? 'CompletePayment' : ev, { value: d.value, currency: cur, content_type: 'product', contents: (d.ids || []).map((id) => ({ content_id: id })) });
      if (window.gtag) gtag('event', { ViewContent: 'view_item', AddToCart: 'add_to_cart', InitiateCheckout: 'begin_checkout', Purchase: 'purchase' }[ev], { value: d.value, currency: cur, transaction_id: d.orderId ? String(d.orderId) : undefined, items: (d.ids || []).map((id) => ({ item_id: id, item_name: d.name })) });
    } catch {}
  }

  // light snowfall, only inside the hero, only in Christmas mode
  function snow(canvas) {
    if (!canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d'); const dpr = Math.min(devicePixelRatio || 1, 2); let w, h, flakes;
    const size = () => { w = canvas.offsetWidth; h = canvas.offsetHeight; canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); flakes = Array.from({ length: Math.round(Math.min(45, (w * h) / 16000)) }, () => ({ x: Math.random() * w, y: Math.random() * h, r: Math.random() * 1.4 + .5, s: Math.random() * .35 + .15, d: Math.random() * 6 })); };
    size(); addEventListener('resize', size);
    (function loop() { ctx.clearRect(0, 0, w, h); for (const f of flakes) { f.y += f.s; f.d += .008; f.x += Math.sin(f.d) * .25; if (f.y > h) { f.y = -3; f.x = Math.random() * w; } ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fill(); } requestAnimationFrame(loop); })();
  }

  function reveal() {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .1 });
    document.querySelectorAll('.reveal:not(.in)').forEach((el) => io.observe(el));
  }

  async function init() {
    try { const r = await fetch('/api/settings'); if (r.ok) settings = { ...settings, ...(await r.json()) }; } catch {}
    const cats = categories(await products());
    $('#site-header')?.insertAdjacentHTML('afterbegin', header(cats));
    $('#site-footer')?.insertAdjacentHTML('afterbegin', footer(cats));
    applySettings();
    loadPixels();
    updateCount();
    document.addEventListener('click', (e) => {
      const o = e.target.closest('[data-open]'); if (o) { if (o.dataset.open === 'bag') openBag(); else { open(o.dataset.open); if (o.dataset.open === 'search') runSearch(); } return; }
      if (e.target.closest('[data-close]') || e.target.id === 'scrim') close();
    });
    addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    $('#q')?.addEventListener('input', runSearch);
    reveal();
    track();
    return settings;
  }

  // small copy of a product photo for grids and lists (falls back to the full photo if there is none)
  function small(u) {
    u = String(u || '');
    if (/^(\/uploads|data\/seed)\/[\w.-]+$/.test(u)) return u.replace(/\/([\w.-]+)$/, '/s/$1');
    return u.replace('/az-photos/products/', '/az-photos/small/products/');
  }
  function smallImg(u, attrs = "") { return `<img src="${esc(small(u))}" data-full="${esc(u)}" onerror="if(this.src!==this.dataset.full)this.src=this.dataset.full" ${attrs}>`; }

  return { init, small, smallImg, icons, money, esc, waLink, bag, addToBag, openBag, products, categories, toast, reveal, snow, igHandle, adEvent, get settings() { return settings; }, get loadError() { return loadError; } };
})();
