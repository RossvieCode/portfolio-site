-- ==========================================================================
-- Landing-page visitors: who came to the public site, from where, and what
-- they did (played a track, tapped Book on WhatsApp, opened YouTube).
--
-- Written only by the `room` Edge Function (service role); read and deleted
-- only by the owner in Studio. No IP addresses are stored. A visitor is a
-- random id kept in the browser; the name is filled in only when the same
-- browser has entered a listening room under that name.
-- ==========================================================================

create table public.site_visitors (
  id text primary key check (char_length(id) between 8 and 64),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  visits integer not null default 1,
  known_name text,                         -- from the listening room, same browser
  country text,
  city text,
  device text,
  browser text,
  lang text,
  first_source text                        -- how they first found the site
);
create index site_visitors_last_seen_idx on public.site_visitors (last_seen desc);

create table public.site_events (
  id bigint generated always as identity primary key,
  visitor_id text not null references public.site_visitors (id) on delete cascade,
  type text not null check (type in ('visit', 'play', 'book', 'youtube')),
  label text,                              -- the track, or where Book was tapped
  source text,                             -- visit: Instagram, WhatsApp, Google…
  referrer text,                           -- visit: the referring host only
  country text,
  city text,
  created_at timestamptz not null default now()
);
create index site_events_created_idx on public.site_events (created_at desc);
create index site_events_visitor_idx on public.site_events (visitor_id, type, created_at desc);

alter table public.site_visitors enable row level security;
alter table public.site_events   enable row level security;

create policy "admin read" on public.site_visitors for select to authenticated using (public.is_admin());
create policy "admin delete" on public.site_visitors for delete to authenticated using (public.is_admin());
create policy "admin read" on public.site_events for select to authenticated using (public.is_admin());
create policy "admin delete" on public.site_events for delete to authenticated using (public.is_admin());

grant all on public.site_visitors, public.site_events to service_role;
grant usage, select on all sequences in schema public to service_role;
grant select, delete on public.site_visitors, public.site_events to authenticated;

-- Studio refreshes the Visitors view live
alter publication supabase_realtime add table public.site_events;
