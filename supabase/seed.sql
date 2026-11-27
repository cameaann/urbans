-- Development data for the local database only. The real seed list comes from
-- the reviewed WhatsApp export (issues #6 and #15).
insert into public.places
  (name, latitude, longitude, status, description, indoor_outdoor, rain_shelter, seating, toilet_or_cafe, transport_stop)
values
  ('Helsinki Cathedral steps', 60.1704, 24.9522, 'approved',
   'Wide steps above Senate Square, facing the square and the harbour.', 'outdoor', false, true, null, true),
  ('Oodi Central Library', 60.1739, 24.9381, 'approved',
   'Big windows over Kansalaistori. The third floor has tables and a view.', 'indoor', true, true, true, true),
  ('Suomenlinna main quay', 60.1475, 24.9883, 'approved',
   null, null, null, null, null, null),
  ('A pending Place nobody approved yet', 60.1880, 24.9550, 'pending',
   null, null, null, null, null, null);
