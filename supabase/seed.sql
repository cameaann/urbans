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

-- Suomenlinna is left with no Past meetups, so it shows as never visited.
insert into public.past_meetups (place_id, date, instagram_url, status)
select id, m.date::date, m.instagram_url, m.status::public.past_meetup_status
from public.places p
join (values
  ('Helsinki Cathedral steps', '2026-10-12', 'https://www.instagram.com/p/example1/', 'approved'),
  ('Helsinki Cathedral steps', '2025-08-23', null, 'approved'),
  ('Helsinki Cathedral steps', '2024-06-01', null, 'approved'),
  ('Oodi Central Library', '2025-01-18', 'https://www.instagram.com/p/example2/', 'approved'),
  ('Oodi Central Library', '2026-11-22', null, 'pending')
) as m (place_name, date, instagram_url, status) on m.place_name = p.name;
