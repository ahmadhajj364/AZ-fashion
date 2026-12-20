-- =====================================================================
-- AZ Fashion: database setup for Supabase
-- Everything this creates is named az_ (tables, functions, policies)
-- or az-photos (photo storage). It does not change or delete anything else.
-- Safe to run more than once.
-- =====================================================================

-- ---------- tables ----------
create sequence if not exists public.az_order_number start 1001;

create table if not exists public.az_products (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Untitled',
  description text not null default '',
  price numeric(10,2) not null default 0 check (price >= 0),
  compare_price numeric(10,2) not null default 0 check (compare_price >= 0),
  category text not null default '',
  sizes text[] not null default '{}',
  colors text[] not null default '{}',
  images text[] not null default '{}',
  color_images jsonb not null default '{}',
  in_stock boolean not null default true,
  featured boolean not null default false,
  status text not null default 'active' check (status in ('active', 'draft')),
  fit text not null default 'true' check (fit in ('true', 'small', 'large')),
  sku text not null default '',
  track_stock boolean not null default false,
  stock jsonb not null default '{}',
  sort_order int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.az_orders (
  id uuid primary key default gen_random_uuid(),
  number bigint not null unique default nextval('public.az_order_number'),
  created_at timestamptz not null default now(),
  day date not null default (now() at time zone 'Asia/Beirut')::date,
  customer jsonb not null,
  items jsonb not null,
  subtotal numeric(10,2) not null,
  delivery numeric(10,2) not null default 0,
  total numeric(10,2) not null,
  payment text not null default 'Cash on delivery',
  source text not null default 'website',
  status text not null default 'new' check (status in ('new', 'confirmed', 'delivered', 'cancelled')),
  stock_taken boolean not null default true
);
create index if not exists az_orders_day_idx on public.az_orders (day);
create index if not exists az_orders_created_idx on public.az_orders (created_at desc);
create index if not exists az_orders_phone_idx on public.az_orders ((customer ->> 'phone'), created_at desc);

create table if not exists public.az_settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'
);

create table if not exists public.az_visits (
  day date primary key,
  visitors int not null default 0,
  views int not null default 0
);
create table if not exists public.az_visitor_days (
  day date not null,
  vid text not null,
  primary key (day, vid)
);
create table if not exists public.az_live (
  vid text primary key,
  path text not null default '/',
  seen timestamptz not null default now()
);
create index if not exists az_live_seen_idx on public.az_live (seen);
-- who may use the dashboard (emails of Supabase Auth users)
create table if not exists public.az_admins (
  email text primary key
);

-- ---------- row level security: nothing is open unless a rule below allows it ----------
alter table public.az_products enable row level security;
alter table public.az_orders enable row level security;
alter table public.az_settings enable row level security;
alter table public.az_visits enable row level security;
alter table public.az_visitor_days enable row level security;
alter table public.az_live enable row level security;
alter table public.az_admins enable row level security;

create or replace function public.az_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.az_admins where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

drop policy if exists az_products_admin on public.az_products;
create policy az_products_admin on public.az_products for all to authenticated
  using (public.az_is_admin()) with check (public.az_is_admin());

drop policy if exists az_orders_admin_read on public.az_orders;
create policy az_orders_admin_read on public.az_orders for select to authenticated using (public.az_is_admin());

drop policy if exists az_settings_read on public.az_settings;
create policy az_settings_read on public.az_settings for select to anon, authenticated using (true);
drop policy if exists az_settings_admin_write on public.az_settings;
create policy az_settings_admin_write on public.az_settings for update to authenticated
  using (public.az_is_admin()) with check (public.az_is_admin());

-- ---------- helpers ----------
create or replace function public.az_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Beirut')::date $$;

-- stock key: per size when the product has sizes, otherwise '_'
create or replace function public.az_stock_left(p public.az_products, p_size text) returns int
language sql immutable as $$
  select case when not p.track_stock then 2147483647
    else greatest(0, coalesce((p.stock ->> (case when cardinality(p.sizes) > 0 then p_size else '_' end))::int, 0)) end
$$;

-- what shoppers see: no stock numbers, only which sizes are sold out
create or replace function public.az_product_json(p public.az_products) returns jsonb
language sql stable as $$
  with so as (
    select coalesce(array_agg(s), '{}') as sold
    from unnest(p.sizes) s where p.track_stock and public.az_stock_left(p, s) <= 0
  )
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'description', p.description,
    'price', p.price, 'comparePrice', p.compare_price, 'category', p.category,
    'sizes', to_jsonb(p.sizes), 'colors', to_jsonb(p.colors), 'images', to_jsonb(p.images),
    'colorImages', (select coalesce(jsonb_object_agg(k, v), '{}') from jsonb_each(p.color_images) e(k, v) where k = any(p.colors)),
    'featured', p.featured, 'fit', p.fit, 'createdAt', p.created_at,
    'soldOut', to_jsonb(so.sold),
    'inStock', p.in_stock and (not p.track_stock or
      case when cardinality(p.sizes) > 0 then cardinality(so.sold) < cardinality(p.sizes)
      else public.az_stock_left(p, '') > 0 end)
  ) from so
$$;

create or replace function public.az_public_products() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.az_product_json(p) order by p.sort_order nulls last, p.featured desc, p.created_at desc), '[]')
  from public.az_products p where p.status = 'active'
$$;

create or replace function public.az_public_product(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.az_product_json(p) from public.az_products p where p.id = p_id and p.status = 'active'
$$;

-- take stock out (p_dir = -1) or put it back (+1) for every line of an order
create or replace function public.az_move_stock(p_items jsonb, p_dir int) returns void
language plpgsql security definer set search_path = public as $$
declare it jsonb;
begin
  for it in select * from jsonb_array_elements(p_items) loop
    update public.az_products p
      set stock = jsonb_set(p.stock,
            array[case when cardinality(p.sizes) > 0 then coalesce(it ->> 'size', '') else '_' end],
            to_jsonb(greatest(0, coalesce((p.stock ->> (case when cardinality(p.sizes) > 0 then coalesce(it ->> 'size', '') else '_' end))::int, 0)
              + p_dir * coalesce((it ->> 'qty')::int, 1))), true),
          updated_at = now()
      where p.id = (it ->> 'productId')::uuid and p.track_stock;
  end loop;
end $$;

-- build order lines from the database (never trust prices sent by the browser)
create or replace function public.az_build_items(p_items jsonb, p_shop boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  it jsonb; pr public.az_products; out jsonb := '[]'; q int; sz text; col text; price numeric; r record;
begin
  if jsonb_typeof(p_items) <> 'array' then raise exception 'Your bag is empty.'; end if;
  for it in select * from jsonb_array_elements(p_items) limit 50 loop
    select * into pr from public.az_products where id = nullif(it ->> 'productId', '')::uuid for update;
    if not found then
      if p_shop then raise exception 'A product in your bag is no longer available.'; end if;
      continue;
    end if;
    if p_shop and pr.status <> 'active' then raise exception 'A product in your bag is no longer available.'; end if;
    if p_shop and not pr.in_stock then raise exception '"%" is out of stock.', pr.name; end if;
    q := least(case when p_shop then 20 else 99 end, greatest(1, coalesce(nullif(it ->> 'qty', '')::int, 1)));
    sz := left(btrim(coalesce(it ->> 'size', '')), 20);
    col := left(btrim(coalesce(it ->> 'color', '')), 40);
    if cardinality(pr.sizes) > 0 and not (sz = any(pr.sizes)) then
      raise exception 'Please choose a size for "%".', pr.name;
    end if;
    price := pr.price;
    out := out || jsonb_build_object('productId', pr.id, 'name', pr.name, 'price', price, 'qty', q, 'size', sz, 'color', col,
      'image', coalesce(pr.color_images ->> col, pr.images[1], ''));
  end loop;
  if jsonb_array_length(out) = 0 then
    raise exception '%', case when p_shop then 'Your bag is empty.' else 'Please add at least one product.' end;
  end if;
  -- check stock, counting repeated lines of the same product and size together
  for r in
    select (x ->> 'productId')::uuid as pid, x ->> 'size' as size, sum((x ->> 'qty')::int) as n
    from jsonb_array_elements(out) x group by 1, 2
  loop
    select * into pr from public.az_products where id = r.pid;
    if pr.track_stock and r.n > public.az_stock_left(pr, r.size) then
      if public.az_stock_left(pr, r.size) > 0 then
        raise exception 'Only % left of "%"%. Please reduce the quantity.', public.az_stock_left(pr, r.size), pr.name,
          case when r.size <> '' then ' in size ' || r.size else '' end;
      else
        raise exception '"%"% is sold out.', pr.name, case when r.size <> '' then ' in size ' || r.size else '' end;
      end if;
    end if;
  end loop;
  return out;
end $$;

-- ---------- shop: place an order (cash on delivery) ----------
create or replace function public.az_place_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c jsonb; items jsonb; sub numeric; del numeric; s jsonb; o public.az_orders;
begin
  c := jsonb_build_object(
    'name', left(btrim(coalesce(p ->> 'name', '')), 80),
    'phone', left(btrim(coalesce(p ->> 'phone', '')), 30),
    'region', left(btrim(coalesce(p ->> 'region', '')), 40),
    'city', left(btrim(coalesce(p ->> 'city', '')), 80),
    'address', left(btrim(coalesce(p ->> 'address', '')), 300),
    'notes', left(btrim(coalesce(p ->> 'notes', '')), 500));
  if c ->> 'name' = '' or c ->> 'phone' = '' or c ->> 'region' = '' or c ->> 'city' = '' or c ->> 'address' = '' then
    raise exception 'Please fill in your name, phone, region, city and address.';
  end if;
  if (c ->> 'phone') !~ '^[+0-9][0-9 -]{6,}$' then raise exception 'Please enter a valid phone number.'; end if;
  if coalesce((p ->> 'acceptTerms')::boolean, false) is not true then
    raise exception 'Please accept the Terms of Use and Privacy Policy.';
  end if;
  -- flood protection
  if (select count(*) from public.az_orders where customer ->> 'phone' = c ->> 'phone' and created_at > now() - interval '10 minutes') >= 4
     or (select count(*) from public.az_orders where created_at > now() - interval '1 minute') >= 150 then
    raise exception 'Too many orders, please try again in a few minutes.';
  end if;

  items := public.az_build_items(p -> 'items', true);
  select data into s from public.az_settings where id = 1;
  sub := (select sum((x ->> 'price')::numeric * (x ->> 'qty')::int) from jsonb_array_elements(items) x);
  del := case when coalesce((s ->> 'freeDeliveryOver')::numeric, 0) > 0 and sub >= (s ->> 'freeDeliveryOver')::numeric then 0
              else coalesce((s ->> 'deliveryFee')::numeric, 0) end;
  insert into public.az_orders (customer, items, subtotal, delivery, total, source)
    values (c, items, sub, del, sub + del, 'website') returning * into o;
  perform public.az_move_stock(items, -1);
  return jsonb_build_object('number', o.number, 'items', items, 'subtotal', sub, 'delivery', del, 'total', o.total, 'customer', c);
end $$;

-- ---------- shop: visitor counter ----------
create or replace function public.az_track(p_vid text, p_path text, p_view boolean) returns void
language plpgsql security definer set search_path = public as $$
declare d date := public.az_today(); v text := left(coalesce(p_vid, ''), 40);
begin
  if v = '' then return; end if;
  insert into public.az_live (vid, path, seen) values (v, left(coalesce(p_path, '/'), 120), now())
    on conflict (vid) do update set path = excluded.path, seen = now();
  if p_view then
    insert into public.az_visits (day) values (d) on conflict do nothing;
    update public.az_visits set views = views + 1 where day = d;
    insert into public.az_visitor_days (day, vid) values (d, v) on conflict do nothing;
    if found then update public.az_visits set visitors = visitors + 1 where day = d; end if;
  end if;
  -- tidy up: live list keeps 2 minutes, per-visitor list keeps 3 days (daily counts are kept forever)
  delete from public.az_live where seen < now() - interval '2 minutes';
  if random() < 0.02 then delete from public.az_visitor_days where day < d - 3; end if;
end $$;

create or replace function public.az_leave(p_vid text) returns void
language sql security definer set search_path = public as $$
  delete from public.az_live where vid = left(coalesce(p_vid, ''), 40);
$$;

-- ---------- dashboard (admins only) ----------
create or replace function public.az_check_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.az_is_admin() then raise exception 'Please log in.' using errcode = '42501'; end if;
end $$;

create or replace function public.az_admin_live() returns jsonb
language plpgsql security definer set search_path = public as $$
declare pages jsonb; n int; last jsonb;
begin
  perform public.az_check_admin();
  select coalesce(sum(c), 0)::int, coalesce(jsonb_object_agg(path, c), '{}') into n, pages
    from (select path, count(*) c from public.az_live where seen > now() - interval '40 seconds' group by path) t;
  select jsonb_build_object('number', number, 'name', customer ->> 'name', 'total', total) into last
    from public.az_orders order by number desc limit 1;
  return jsonb_build_object('live', n, 'pages', pages,
    'today', coalesce((select visitors from public.az_visits where day = public.az_today()), 0),
    'lastOrder', last);
end $$;

create or replace function public.az_admin_stats(p_month text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m text := coalesce(nullif(p_month, ''), to_char(public.az_today(), 'YYYY-MM')); days jsonb;
begin
  perform public.az_check_admin();
  with v as (
    select day, visitors, views from public.az_visits where to_char(day, 'YYYY-MM') = m
  ), o as (
    select day, count(*) as orders, sum(total) as revenue from public.az_orders
    where to_char(day, 'YYYY-MM') = m and status <> 'cancelled' group by day
  ), j as (
    select coalesce(v.day, o.day) as day, coalesce(v.visitors, 0) as visitors, coalesce(v.views, 0) as views,
           coalesce(o.orders, 0) as orders, coalesce(o.revenue, 0) as revenue
    from v full join o on o.day = v.day
  )
  select jsonb_build_object(
    'month', m, 'today', public.az_today(),
    'days', coalesce((select jsonb_object_agg(to_char(day, 'YYYY-MM-DD'), jsonb_build_object('visitors', visitors, 'views', views, 'orders', orders, 'revenue', revenue)) from j), '{}'),
    'totals', (select jsonb_build_object('visitors', coalesce(sum(visitors), 0), 'views', coalesce(sum(views), 0), 'orders', coalesce(sum(orders), 0), 'revenue', coalesce(sum(revenue), 0)) from j),
    'newOrders', (select count(*) from public.az_orders where status = 'new'))
  into days;
  return days;
end $$;

-- add an order by hand (WhatsApp, Instagram, phone, in the shop)
create or replace function public.az_admin_add_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; items jsonb; sub numeric; del numeric; d date; o public.az_orders;
begin
  perform public.az_check_admin();
  c := jsonb_build_object(
    'name', left(btrim(coalesce(p ->> 'name', '')), 80),
    'phone', left(btrim(coalesce(p ->> 'phone', '')), 30),
    'region', left(btrim(coalesce(p ->> 'region', '')), 40),
    'city', left(btrim(coalesce(p ->> 'city', '')), 80),
    'address', left(btrim(coalesce(p ->> 'address', '')), 300),
    'notes', left(btrim(coalesce(p ->> 'notes', '')), 500));
  if c ->> 'name' = '' then raise exception 'Please write the customer name.'; end if;
  items := public.az_build_items(p -> 'items', false);
  sub := (select sum((x ->> 'price')::numeric * (x ->> 'qty')::int) from jsonb_array_elements(items) x);
  del := greatest(0, coalesce(nullif(p ->> 'delivery', '')::numeric, 0));
  d := case when (p ->> 'day') ~ '^\d{4}-\d{2}-\d{2}$' and (p ->> 'day')::date <= public.az_today() then (p ->> 'day')::date else public.az_today() end;
  insert into public.az_orders (created_at, day, customer, items, subtotal, delivery, total, source, status)
    values (case when d = public.az_today() then now() else (d::timestamp + time '12:00') at time zone 'Asia/Beirut' end,
            d, c, items, sub, del, sub + del,
            case when p ->> 'source' in ('whatsapp', 'instagram', 'phone', 'shop') then p ->> 'source' else 'whatsapp' end,
            case when p ->> 'status' in ('new', 'confirmed', 'delivered') then p ->> 'status' else 'confirmed' end)
    returning * into o;
  perform public.az_move_stock(items, -1);
  return to_jsonb(o);
end $$;

-- change order status; cancelling puts the stock back, un-cancelling takes it again
create or replace function public.az_admin_set_status(p_id uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.az_orders;
begin
  perform public.az_check_admin();
  select * into o from public.az_orders where id = p_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if p_status in ('new', 'confirmed', 'delivered', 'cancelled') and p_status <> o.status then
    if o.stock_taken and p_status = 'cancelled' then perform public.az_move_stock(o.items, 1); end if;
    if o.stock_taken and o.status = 'cancelled' then perform public.az_move_stock(o.items, -1); end if;
    update public.az_orders set status = p_status where id = p_id returning * into o;
  end if;
  return to_jsonb(o);
end $$;

-- delete an order; if it was not cancelled, its stock goes back
create or replace function public.az_admin_delete_order(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o public.az_orders;
begin
  perform public.az_check_admin();
  select * into o from public.az_orders where id = p_id for update;
  if not found then return; end if;
  if o.stock_taken and o.status <> 'cancelled' then perform public.az_move_stock(o.items, 1); end if;
  delete from public.az_orders where id = p_id;
end $$;

-- save the order products appear in the shop
create or replace function public.az_admin_reorder(p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.az_check_admin();
  update public.az_products p set sort_order = x.i - 1
    from unnest(p_ids) with ordinality as x(id, i) where p.id = x.id;
end $$;

-- ---------- who can call what ----------
revoke all on function public.az_move_stock(jsonb, int) from public, anon, authenticated;
revoke all on function public.az_build_items(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.az_public_products() to anon, authenticated;
grant execute on function public.az_public_product(uuid) to anon, authenticated;
grant execute on function public.az_place_order(jsonb) to anon, authenticated;
grant execute on function public.az_track(text, text, boolean) to anon, authenticated;
grant execute on function public.az_leave(text) to anon, authenticated;
grant execute on function public.az_is_admin() to authenticated;
grant execute on function public.az_admin_live() to authenticated;
grant execute on function public.az_admin_stats(text) to authenticated;
grant execute on function public.az_admin_add_order(jsonb) to authenticated;
grant execute on function public.az_admin_set_status(uuid, text) to authenticated;
grant execute on function public.az_admin_delete_order(uuid) to authenticated;
grant execute on function public.az_admin_reorder(uuid[]) to authenticated;
revoke execute on function public.az_admin_live() from anon;
revoke execute on function public.az_admin_stats(text) from anon;
revoke execute on function public.az_admin_add_order(jsonb) from anon;
revoke execute on function public.az_admin_set_status(uuid, text) from anon;
revoke execute on function public.az_admin_delete_order(uuid) from anon;
revoke execute on function public.az_admin_reorder(uuid[]) from anon;

-- ---------- photos: public bucket "az-photos", only admins can upload ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('az-photos', 'az-photos', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do nothing;

drop policy if exists az_photos_admin_insert on storage.objects;
create policy az_photos_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'az-photos' and public.az_is_admin());
drop policy if exists az_photos_admin_update on storage.objects;
create policy az_photos_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'az-photos' and public.az_is_admin());
drop policy if exists az_photos_admin_delete on storage.objects;
create policy az_photos_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'az-photos' and public.az_is_admin());

-- ---------- starter content (only added the first time) ----------
insert into public.az_settings (id, data) values (1, '{"storeName":"AZ Fashion","whatsapp":"96181785025","phoneDisplay":"+961 81 785 025","instagram":"","email":"","address":"Lebanon","currency":"USD","deliveryFee":4,"freeDeliveryOver":0,"deliveryDays":"2–4 working days","announcement":"Christmas collection now online · Cash on delivery all over Lebanon","christmasMode":true,"metaPixelId":"","tiktokPixelId":"","googleTagId":"","content":{"heroImage":"data/seed/check-jacket-cream.jpg","aboutImage":"data/seed/dot-set-beige.jpg"}}'::jsonb) on conflict (id) do nothing;

insert into public.az_products (name, description, price, compare_price, category, sizes, colors, images, color_images, featured, sort_order, created_at)
select * from (values
  ('Check Knit Jacket', 'Soft fuzzy-knit jacket in a fine check, finished with gold buttons and two patch pockets.', 35, 0, 'Jackets', array['S', 'M', 'L']::text[], array['Grey', 'Cream', 'Black']::text[], array['data/seed/check-jacket-cream.jpg', 'data/seed/check-jacket-grey.jpg', 'data/seed/check-jacket-black.jpg']::text[], '{"Grey":"data/seed/check-jacket-grey.jpg","Cream":"data/seed/check-jacket-cream.jpg","Black":"data/seed/check-jacket-black.jpg"}'::jsonb, true, 0, now() - interval '0 seconds'),
  ('Heart Argyle Sweater', 'Relaxed crew-neck sweater with an argyle pattern of pastel hearts. Ribbed neck, cuffs and hem.', 27, 0, 'Sweaters', array['S', 'M', 'L']::text[], array['Brown', 'Cream']::text[], array['data/seed/heart-sweater-brown.jpg', 'data/seed/heart-sweater-cream.jpg']::text[], '{"Brown":"data/seed/heart-sweater-brown.jpg","Cream":"data/seed/heart-sweater-cream.jpg"}'::jsonb, true, 1, now() - interval '1 seconds'),
  ('Polka Dot Knit Set', 'Three-piece knit set: a dotted crew-neck sweater, a matching open vest and relaxed wide-leg trousers.', 45, 0, 'Sets', array['S', 'M', 'L']::text[], array['Black', 'Mauve Grey', 'Light Beige']::text[], array['data/seed/dot-set-beige.jpg', 'data/seed/dot-set-black.jpg', 'data/seed/dot-set-mauve.jpg']::text[], '{"Black":"data/seed/dot-set-black.jpg","Mauve Grey":"data/seed/dot-set-mauve.jpg","Light Beige":"data/seed/dot-set-beige.jpg"}'::jsonb, true, 2, now() - interval '2 seconds'),
  ('Zip Knit Dress', 'Fitted rib-knit dress with a high neck and a long asymmetric zip down the front. Long sleeves, above-the-knee length.', 35, 0, 'Dresses', array['S', 'M', 'L']::text[], array['Beige', 'Black', 'Dark Brown', 'Plum']::text[], array['data/seed/zip-dress-beige.jpg', 'data/seed/zip-dress-black.jpg', 'data/seed/zip-dress-brown.jpg', 'data/seed/zip-dress-plum.jpg']::text[], '{"Beige":"data/seed/zip-dress-beige.jpg","Black":"data/seed/zip-dress-black.jpg","Dark Brown":"data/seed/zip-dress-brown.jpg","Plum":"data/seed/zip-dress-plum.jpg"}'::jsonb, false, 3, now() - interval '3 seconds'),
  ('Striped Knit Cardigan', 'Cropped crew-neck cardigan in bold stripes, fastened with gold buttons.', 29, 0, 'Cardigans', array['S', 'M', 'L']::text[], array['Navy & White', 'Cream & Olive', 'Olive & Cream', 'White & Black', 'Black & White']::text[], array['data/seed/stripe-cardigan-navy.jpg', 'data/seed/stripe-cardigan-cream-olive.jpg', 'data/seed/stripe-cardigan-olive.jpg', 'data/seed/stripe-cardigan-white-black.jpg', 'data/seed/stripe-cardigan-black.jpg']::text[], '{"Navy & White":"data/seed/stripe-cardigan-navy.jpg","Cream & Olive":"data/seed/stripe-cardigan-cream-olive.jpg","Olive & Cream":"data/seed/stripe-cardigan-olive.jpg","White & Black":"data/seed/stripe-cardigan-white-black.jpg","Black & White":"data/seed/stripe-cardigan-black.jpg"}'::jsonb, false, 4, now() - interval '4 seconds'),
  ('Fur Trim Zip Cardigan', 'Fitted rib-knit cardigan with a full-length zip, a fluffy fur-trim collar and matching cuffs. Cinched at the waist for a neat shape.', 39, 0, 'Cardigans', array['S', 'M', 'L']::text[], array['Burgundy', 'Brown', 'Cream', 'Black']::text[], array['data/seed/fur-cardigan-burgundy.jpg', 'data/seed/fur-cardigan-brown.jpg', 'data/seed/fur-cardigan-cream.jpg', 'data/seed/fur-cardigan-black.jpg', 'data/seed/fur-cardigan-all.jpg']::text[], '{"Burgundy":"data/seed/fur-cardigan-burgundy.jpg","Brown":"data/seed/fur-cardigan-brown.jpg","Cream":"data/seed/fur-cardigan-cream.jpg","Black":"data/seed/fur-cardigan-black.jpg"}'::jsonb, true, 5, now() - interval '5 seconds'),
  ('Rosette Knit Cardigan', 'Relaxed V-neck cardigan with knitted rosettes and contrast piping along the edges. Soft, cosy and easy to layer.', 32, 0, 'Cardigans', array['S', 'M', 'L']::text[], array['Rust Red', 'Brown', 'Beige', 'Charcoal']::text[], array['data/seed/flower-cardigan-brown.jpg', 'data/seed/flower-cardigan-charcoal.jpg', 'data/seed/flower-cardigan-red.jpg', 'data/seed/flower-cardigan-beige.jpg', 'data/seed/flower-cardigan-all.jpg']::text[], '{"Rust Red":"data/seed/flower-cardigan-red.jpg","Brown":"data/seed/flower-cardigan-brown.jpg","Beige":"data/seed/flower-cardigan-beige.jpg","Charcoal":"data/seed/flower-cardigan-charcoal.jpg"}'::jsonb, true, 6, now() - interval '6 seconds')
) v
where not exists (select 1 from public.az_products);
