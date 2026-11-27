-- Development data for the local database only. The real seed list comes from
-- the reviewed WhatsApp export (issues #6 and #15).
insert into public.places (name, latitude, longitude, status) values
  ('Helsinki Cathedral steps', 60.1704, 24.9522, 'approved'),
  ('Oodi Central Library', 60.1739, 24.9381, 'approved'),
  ('Suomenlinna main quay', 60.1475, 24.9883, 'approved'),
  ('A pending Place nobody approved yet', 60.1880, 24.9550, 'pending');
