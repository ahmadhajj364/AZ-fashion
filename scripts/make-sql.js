// Builds supabase/az_setup.sql = tables/functions + starter products + default settings.
// Run: node scripts/make-sql.js
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const arr = (a) => 'array[' + a.map(q).join(', ') + ']::text[]';
const seedImg = (f) => 'data/seed/' + f; // served by the website itself

const products = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/seed/products.json'), 'utf8'));
const rows = products.map((p, i) => {
  const ci = Object.fromEntries(Object.entries(p.colorImages || {}).map(([c, f]) => [c, seedImg(f)]));
  return `  (${q(p.name)}, ${q(p.description || '')}, ${Number(p.price) || 0}, ${Number(p.comparePrice) || 0}, ${q(p.category || '')}, ` +
    `${arr(p.sizes || ['S', 'M', 'L'])}, ${arr(p.colors || [])}, ${arr((p.images || []).map(seedImg))}, ${q(JSON.stringify(ci))}::jsonb, ` +
    `${p.featured ? 'true' : 'false'}, ${i}, now() - interval '${i} seconds')`;
});

const settings = {
  storeName: 'AZ Fashion', whatsapp: '96181785025', phoneDisplay: '+961 81 785 025', instagram: '', email: '', address: 'Lebanon',
  currency: 'USD', deliveryFee: 4, freeDeliveryOver: 0, deliveryDays: '2–4 working days',
  announcement: 'Christmas collection now online · Cash on delivery all over Lebanon', christmasMode: true,
  metaPixelId: '', tiktokPixelId: '', googleTagId: '',
  content: { heroImage: seedImg('check-jacket-cream.jpg'), aboutImage: seedImg('dot-set-beige.jpg') },
};

const seed = `
-- ---------- starter content (only added the first time) ----------
insert into public.az_settings (id, data) values (1, ${q(JSON.stringify(settings))}::jsonb) on conflict (id) do nothing;

insert into public.az_products (name, description, price, compare_price, category, sizes, colors, images, color_images, featured, sort_order, created_at)
select * from (values
${rows.join(',\n')}
) v
where not exists (select 1 from public.az_products);
`;

const main = fs.readFileSync(path.join(ROOT, 'supabase/az_setup_main.sql'), 'utf8');
fs.writeFileSync(path.join(ROOT, 'supabase/az_setup.sql'), main + seed);
console.log('wrote supabase/az_setup.sql');
