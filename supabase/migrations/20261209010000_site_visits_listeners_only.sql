-- ==========================================================================
-- Site visits: listeners only.
-- The public site no longer records strangers. A row in site_visitors is now
-- one invited listener's browser (id = their listening-room device id), so
-- Studio can show "Checked your site" next to each listener. Location,
-- device, browser, language and referrer are no longer kept.
-- ==========================================================================

-- Start clean: earlier rows were keyed by an anonymous id and mostly strangers
delete from public.site_events;
delete from public.site_visitors;

alter table public.site_visitors
  drop column if exists country,
  drop column if exists city,
  drop column if exists device,
  drop column if exists browser,
  drop column if exists lang,
  drop column if exists first_source;

alter table public.site_events
  drop column if exists source,
  drop column if exists referrer,
  drop column if exists country,
  drop column if exists city;

alter table public.site_events drop constraint if exists site_events_type_check;
alter table public.site_events add constraint site_events_type_check check (type in ('visit', 'play', 'book'));

comment on table public.site_visitors is 'An invited listener''s browser on the public site (id = listeners.device_id).';
