// Shared storefront code: header/footer, settings, bag, visitor tracking, snow.
const AZ = (() => {
  const icons = {
    bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M5 8h14l-1 12.5a1 1 0 0 1-1 .9H7a1 1 0 0 1-1-.9L5 8Z"/><path d="M9 10V6.5a3 3 0 0 1 6 0V10"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3 7h18M3 12h18M3 17h18"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.9 9.9 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.2-1.15l-.3-.18-3.07.9.92-2.98-.2-.31A8.2 8.2 0 1 1 12.04 20.1Zm4.5-6.14c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.56.12-.16.25-.64.8-.78.97-.15.16-.29.18-.54.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.72-1.33.08-.16.04-.3-.02-.43l-.76-1.83c-.2-.48-.4-.41-.56-.42h-.47a.9.9 0 0 0-.66.31 2.77 2.77 0 0 0-.86 2.06 4.8 4.8 0 0 0 1 2.55 11 11 0 0 0 4.2 3.7c1.57.68 2.18.73 2.96.62.48-.07 1.46-.6 1.67-1.18.2-.58.2-1.08.14-1.18-.06-.1-.22-.17-.47-.29Z"/></svg>',
    truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2 6h11v10H2zM13 9h4l3 3v4h-7"/><circle cx="6" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></svg>',
    cash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="2.5" y="6" width="19" height="12" rx="1.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9v6M18 9v6"/></svg>',
    gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="3" y="9" width="18" height="12" rx="1"/><path d="M2.5 9h19v-3h-19zM12 6v15M12 6c-1.5-3-5-3.5-5-1.2C7 6 9 6 12 6Zm0 0c1.5-3 5-3.5 5-1.2C17 6 15 6 12 6Z"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    ig: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r=".8" fill="currentColor"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M5 3.5h3.5l1.7 4.3-2.2 1.4a11 11 0 0 0 6.8 6.8l1.4-2.2 4.3 1.7V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.1 1.5 1.5 0 0 1 5 3.5Z"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  };

  let settings = {
    storeName: 'AZ Fashion', whatsapp: '96181785025', phoneDisplay: '+961 81 785 025', instagram: '', email: '',
    address: 'Lebanon', currency: 'USD', deliveryFee: 4, freeDeliveryOver: 0, deliveryDays: '2–4 working days',
    announcement: '', christmasMode: true, metaPixelId: '', tiktokPixelId: '', googleTagId: '',
  };

  const money = (n) => '$' + (Math.round(Number(n) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const waLink = (text) => `https://wa.me/${settings.whatsapp}?text=${encodeURIComponent(text)}`;
  const igHandle = () => settings.instagram.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/$/, '');

  // ---------- bag ----------
  const BAG = 'az_bag';
  const bag = {
    get: () => { try { return JSON.parse(localStorage.getItem(BAG)) || []; } catch { return []; } },
    set(items) { localStorage.setItem(BAG, JSON.stringify(items)); updateCount(); },
    add(item) {
      const items = bag.get();
      const same = items.find((i) => i.productId === item.productId && i.size === item.size && i.color === item.color);
      if (same) same.qty = Math.min(20, same.qty + item.qty); else items.push(item);
      bag.set(items);
    },
    count: () => bag.get().reduce((t, i) => t + i.qty, 0),
  };
  function updateCount() {
    document.querySelectorAll('.bag-count').forEach((el) => { const n = bag.count(); el.textContent = n || ''; el.dataset.n = n; });
  }

  // ---------- layout ----------
  function header() {
    return `
      <div class="announce" id="announce"></div>
      <header class="site-header">
        <div class="wrap">
          <div class="nav-left">
            <button class="icon-btn menu-toggle" aria-label="Menu" id="menuBtn">${icons.menu}</button>
            <nav class="nav" id="nav">
              <a href="/#shop">Shop</a>
              <a href="/#story">Our Story</a>
              <a href="/#contact">Contact</a>
            </nav>
          </div>
          <a href="/" class="logo" aria-label="AZ Fashion home"><img src="/img/logo-dark.png" alt="AZ Fashion" width="420" height="298"></a>
          <div class="header-actions">
            <a class="icon-btn" href="/bag" aria-label="Shopping bag">${icons.bag}<span class="bag-count"></span></a>
          </div>
        </div>
      </header>`;
  }
  function footer() {
    const ig = igHandle();
    return `
      <footer class="site-footer">
        <div class="wrap">
          <div class="cols">
            <div>
              <img src="/img/logo-light.png" alt="AZ Fashion" width="420" height="298">
              <p style="max-width:320px">Timeless, feminine pieces chosen with love — delivered to your door anywhere in Lebanon.</p>
            </div>
            <div>
              <h4>Shop</h4>
              <ul><li><a href="/#shop">All pieces</a></li><li><a href="/bag">Shopping bag</a></li><li><a href="/#contact">Contact us</a></li></ul>
            </div>
            <div>
              <h4>Help</h4>
              <ul>
                <li><a href="${waLink('Hello AZ Fashion! I have a question.')}" target="_blank" rel="noopener">WhatsApp ${esc(settings.phoneDisplay)}</a></li>
                ${ig ? `<li><a href="https://instagram.com/${esc(ig)}" target="_blank" rel="noopener">Instagram @${esc(ig)}</a></li>` : ''}
                ${settings.email ? `<li><a href="mailto:${esc(settings.email)}">${esc(settings.email)}</a></li>` : ''}
                <li><a href="/privacy">Privacy Policy</a></li>
                <li><a href="/terms">Terms of Use</a></li>
              </ul>
            </div>
          </div>
          <div class="bottom"><span>© ${new Date().getFullYear()} ${esc(settings.storeName)}. All rights reserved.</span><span>Cash on delivery · All over Lebanon</span></div>
        </div>
      </footer>
      <a class="wa-float" href="${waLink('Hello AZ Fashion! 👋')}" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">${icons.wa}</a>
      <div class="toast" id="toast"></div>`;
  }

  function toast(html, ms = 3200) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.innerHTML = html;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('show'), ms);
  }

  function applySettings() {
    document.body.classList.toggle('xmas', !!settings.christmasMode);
    const a = document.getElementById('announce');
    if (a) {
      a.innerHTML = settings.announcement ? esc(settings.announcement).replace(/·/g, '<span>✦</span>') : '';
      a.style.display = settings.announcement ? '' : 'none';
    }
    if (settings.christmasMode && document.getElementById('snow')) snow(document.getElementById('snow'));
  }

  // ---------- visitor tracking (anonymous id in localStorage) ----------
  function track() {
    let vid = localStorage.getItem('az_vid');
    if (!vid) { vid = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('az_vid', vid); }
    const body = () => JSON.stringify({ vid, path: location.pathname });
    const post = (url) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body(), keepalive: true }).catch(() => {});
    post('/api/track');
    setInterval(() => { if (document.visibilityState === 'visible') post('/api/ping'); }, 15000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') post('/api/ping'); });
    addEventListener('pagehide', () => navigator.sendBeacon && navigator.sendBeacon('/api/leave', body()));
  }

  // ---------- snow ----------
  function snow(canvas) {
    if (canvas._on || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    canvas._on = true;
    const ctx = canvas.getContext('2d');
    let w, h, flakes;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    function size() {
      w = canvas.offsetWidth; h = canvas.offsetHeight;
      canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(140, (w * h) / 9000));
      flakes = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, r: Math.random() * 2.2 + .6, s: Math.random() * .6 + .25, d: Math.random() * Math.PI * 2, gold: Math.random() < .12 }));
    }
    size(); addEventListener('resize', size);
    (function loop() {
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.s; f.d += .01; f.x += Math.sin(f.d) * .35;
        if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = f.gold ? 'rgba(214,189,136,.85)' : 'rgba(255,255,255,.75)'; ctx.fill();
      }
      requestAnimationFrame(loop);
    })();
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

  function reveal() {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12 });
    document.querySelectorAll('.reveal:not(.in)').forEach((el) => io.observe(el));
  }

  async function init() {
    document.getElementById('site-header')?.insertAdjacentHTML('afterbegin', header());
    try { settings = { ...settings, ...(await (await fetch('/api/settings')).json()) }; } catch {}
    document.getElementById('site-footer')?.insertAdjacentHTML('afterbegin', footer());
    applySettings();
    loadPixels();
    updateCount();
    const nav = document.getElementById('nav'), btn = document.getElementById('menuBtn');
    btn?.addEventListener('click', () => { nav.classList.toggle('open'); btn.innerHTML = nav.classList.contains('open') ? icons.close : icons.menu; });
    nav?.addEventListener('click', (e) => { if (e.target.tagName === 'A') { nav.classList.remove('open'); btn.innerHTML = icons.menu; } });
    reveal();
    track();
    return settings;
  }

  return { init, icons, money, esc, waLink, bag, toast, reveal, igHandle, adEvent, get settings() { return settings; } };
})();
