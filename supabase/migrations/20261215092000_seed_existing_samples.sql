-- The eight invented sample homes already shown on the preview site, so that saving, enquiries
-- and EOIs can be tried end to end. Marked is_sample; an admin delists or deletes them before launch.
-- No new samples: these match data.js exactly.
insert into public.projects (id, name, developer, locality, micro_market, home_type, configuration,
  price_label, construction_status, possession, is_sample, listing_state, eoi_open, eoi_route)
values
  ('p01', 'Raintree Court', 'Sample Developer One', 'Hebbal', 'North Bengaluru', 'apartment', '2, 3 and 4 BHK', '₹1.6 Cr', 'Under construction', 'Possession Dec 2028', true, 'published', false, null),
  ('p02', 'Cubbon Row', 'Sample Developer Two', 'Sarjapur Road', 'East Bengaluru', 'rowvilla', '4 BHK row villas', '₹3.1 Cr', 'Ready to move', 'Occupancy certificate received', true, 'published', false, null),
  ('p03', 'Lalbagh Terraces', 'Sample Developer Three', 'Kanakapura Road', 'South Bengaluru', 'villament', '3 and 4 BHK duplexes', '₹2.2 Cr', 'Under construction', 'Possession Jun 2028', true, 'published', false, null),
  ('p04', 'Gulmohar Plots', 'Sample Developer Four', 'Devanahalli', 'North Bengaluru', 'plot', '1,200 to 2,400 sq ft plots', '₹68 L', 'Plots registered on purchase', '', true, 'published', false, null),
  ('p05', 'Honge House', 'Sample Developer Five', 'Whitefield', 'East Bengaluru', 'villa', '4 and 5 BHK villas', '₹5.4 Cr', 'Under construction', 'Possession Mar 2028', true, 'published', false, null),
  ('p06', 'Tabebuia Heights', 'Sample Developer Six', 'Yelahanka', 'North Bengaluru', 'apartment', '2 and 3 BHK', '₹98 L', 'Ready to move', 'Occupancy certificate received', true, 'published', false, null),
  ('p07', 'Basavanagudi Lane', 'Sample Developer Seven', 'Banashankari', 'South Bengaluru', 'apartment', '3 BHK', '₹2.4 Cr', 'New launch', 'Possession Dec 2029', true, 'published', true, 'Sample EOI (refundable)'),
  ('p08', 'Peepal Square', 'Sample Developer Eight', 'Rajajinagar', 'West Bengaluru', 'apartment', '3 and 4 BHK', '₹2.9 Cr', 'Under construction', 'Possession Sep 2027', true, 'published', false, null)
on conflict (id) do nothing;
