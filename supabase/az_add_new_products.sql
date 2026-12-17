-- Adds 3 new products as Drafts (hidden). Set the price in the dashboard, then Publish.
-- Safe to run twice: a product is skipped if one with the same name exists.
insert into public.az_products (name, description, price, category, sizes, colors, images, color_images, status, fit)
select v.* from (values
  ('Flower Knit Sweater', 'Soft oversized knit with a big hand-stitched flower on the shoulder.', 0::numeric, 'Sweaters',
   array['S','M','L'], array['Burgundy','Olive','Black'],
   array['data/seed/flower-sweater-burgundy.jpg','data/seed/flower-sweater-olive.jpg','data/seed/flower-sweater-black.jpg'],
   '{"Burgundy":"data/seed/flower-sweater-burgundy.jpg","Olive":"data/seed/flower-sweater-olive.jpg","Black":"data/seed/flower-sweater-black.jpg"}'::jsonb, 'draft', 'true'),
  ('Tailored Trousers', 'High-waisted straight trousers with front pleats and side pockets.', 0, 'Trousers',
   array['S','M','L'], array['Beige','Dark grey','Grey','Light grey','Sky blue','Olive','Pink'],
   array['data/seed/trousers-beige.jpg','data/seed/trousers-dark-grey.jpg','data/seed/trousers-grey.jpg','data/seed/trousers-light-grey.jpg','data/seed/trousers-sky-blue.jpg','data/seed/trousers-olive.jpg','data/seed/trousers-pink.jpg'],
   '{"Beige":"data/seed/trousers-beige.jpg","Dark grey":"data/seed/trousers-dark-grey.jpg","Grey":"data/seed/trousers-grey.jpg","Light grey":"data/seed/trousers-light-grey.jpg","Sky blue":"data/seed/trousers-sky-blue.jpg","Olive":"data/seed/trousers-olive.jpg","Pink":"data/seed/trousers-pink.jpg"}'::jsonb, 'draft', 'true'),
  ('Beige Zip Jacket', 'Cropped jacket with a collar, zip front and elastic waist.', 0, 'Jackets',
   array['S','M','L'], array['Beige'],
   array['data/seed/zip-jacket-beige.jpg'],
   '{"Beige":"data/seed/zip-jacket-beige.jpg"}'::jsonb, 'draft', 'true')
) v(name, description, price, category, sizes, colors, images, color_images, status, fit)
where not exists (select 1 from public.az_products p where p.name = v.name);

select name, status, price from public.az_products order by created_at desc limit 3;
