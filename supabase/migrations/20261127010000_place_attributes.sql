-- The five Place attributes and the free-text description (issue #4).
-- Each attribute is independently nullable: null means "not known yet" (ADR-0004).
-- Season is not stored; it is derived from indoor_outdoor (ADR-0007).

create type public.indoor_outdoor as enum ('indoor', 'outdoor');

alter table public.places
  add column description text,
  add column indoor_outdoor public.indoor_outdoor,
  add column rain_shelter boolean,
  add column seating boolean,
  add column toilet_or_cafe boolean,
  add column transport_stop boolean;
