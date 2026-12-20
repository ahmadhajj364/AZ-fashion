-- AZ Fashion: handle busy times (one-time update, safe to run again)
create index if not exists az_orders_phone_idx on public.az_orders ((customer ->> 'phone'), created_at desc);
create index if not exists az_live_seen_idx on public.az_live (seen);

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
