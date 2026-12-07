-- ==========================================================================
-- LISTENING ROOM
-- Private, password-protected projects that artists can play and comment on,
-- with plays, saves, downloads and comments logged for the Insights page.
--
-- Access model
--   * Listeners never read these tables. They go through the `room` Edge
--     Function, which uses the service role and checks a session token.
--   * The owner (a row in public.admins) reads and writes everything from
--     admin.html with a normal Supabase Auth login. RLS enforces that.
-- ==========================================================================

create extension if not exists pgcrypto with schema extensions;

-- --------------------------------------------------------------------------
-- Owners
-- --------------------------------------------------------------------------
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- --------------------------------------------------------------------------
-- Content
-- --------------------------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  title text not null check (char_length(title) between 1 and 120),
  artist text check (char_length(artist) <= 120),
  cover_path text,
  downloads_enabled boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- The project's access code (4–8 digits). Kept apart from projects: RLS is on
-- and there are no policies, so the browser can't select it. The owner reads
-- the code through project_code() below, so it can be resent anytime;
-- listeners only ever reach check_project_password() via the Edge Function.
-- No row = nobody can enter the project yet.
create table public.project_secrets (
  project_id uuid primary key references public.projects (id) on delete cascade,
  password_hash text not null,              -- bcrypt, what entry is checked against
  code text not null                        -- shown to the owner in Studio
);

create table public.tracks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  position integer not null default 0,
  title text not null check (char_length(title) between 1 and 200),
  audio_path text not null,
  duration_s numeric,
  created_at timestamptz not null default now()
);
create index tracks_project_idx on public.tracks (project_id, position);

-- --------------------------------------------------------------------------
-- Audience
-- --------------------------------------------------------------------------
create table public.listeners (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  device_id text not null check (char_length(device_id) between 8 and 64),
  user_agent text,
  is_owner boolean not null default false,  -- you, previewing: never counted or notified
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  unique (project_id, device_id)
);

create table public.sessions (
  token text primary key default encode(extensions.gen_random_bytes(24), 'hex'),
  listener_id uuid not null references public.listeners (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '60 days'
);

create table public.events (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.projects (id) on delete cascade,
  track_id uuid references public.tracks (id) on delete cascade,
  listener_id uuid not null references public.listeners (id) on delete cascade,
  type text not null check (type in ('open', 'play', 'save', 'unsave', 'download')),
  created_at timestamptz not null default now()
);
create index events_project_idx on public.events (project_id, created_at desc);
create index events_listener_track_idx on public.events (listener_id, track_id, type, created_at desc);

-- Current saves (the events table keeps the history).
create table public.saves (
  listener_id uuid not null references public.listeners (id) on delete cascade,
  track_id uuid not null references public.tracks (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (listener_id, track_id)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  track_id uuid not null references public.tracks (id) on delete cascade,
  listener_id uuid references public.listeners (id) on delete set null,
  author_name text not null,
  is_admin boolean not null default false,
  body text not null check (char_length(body) between 1 and 1000),
  at_seconds numeric check (at_seconds >= 0),
  created_at timestamptz not null default now()
);
create index comments_project_idx on public.comments (project_id, created_at);

-- Wrong-password attempts, for rate limiting.
create table public.failed_attempts (
  id bigint generated always as identity primary key,
  slug text not null,
  ip text,
  created_at timestamptz not null default now()
);
create index failed_attempts_idx on public.failed_attempts (slug, ip, created_at desc);

-- --------------------------------------------------------------------------
-- Passwords (bcrypt, never stored or returned in clear)
-- --------------------------------------------------------------------------
create or replace function public.set_project_password(p_project uuid, p_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;
  if p_password is null or p_password !~ '^[0-9]{4,8}$' then
    raise exception 'The code must be 4 to 8 digits';
  end if;
  insert into public.project_secrets (project_id, password_hash, code)
  values (p_project, extensions.crypt(p_password, extensions.gen_salt('bf')), p_password)
  on conflict (project_id) do update
    set password_hash = excluded.password_hash, code = excluded.code;
end;
$$;

-- Called only by the Edge Function (service role).
create or replace function public.check_project_password(p_slug text, p_password text)
returns uuid
language sql
stable
security definer
set search_path = public, extensions
as $$
  select p.id
    from public.projects p
    join public.project_secrets s on s.project_id = p.id
   where p.slug = p_slug
     and p.is_active
     and s.password_hash = extensions.crypt(p_password, s.password_hash);
$$;

revoke all on function public.check_project_password(text, text) from public, anon, authenticated;
grant execute on function public.check_project_password(text, text) to service_role;
revoke all on function public.set_project_password(uuid, text) from public, anon;
grant execute on function public.set_project_password(uuid, text) to authenticated;

-- --------------------------------------------------------------------------
-- Row level security: owner only. Listeners have no direct access.
-- --------------------------------------------------------------------------
alter table public.admins          enable row level security;
alter table public.projects        enable row level security;
alter table public.project_secrets enable row level security;
alter table public.tracks          enable row level security;
alter table public.listeners       enable row level security;
alter table public.sessions        enable row level security;
alter table public.events          enable row level security;
alter table public.saves           enable row level security;
alter table public.comments        enable row level security;
alter table public.failed_attempts enable row level security;

create policy "admins read self" on public.admins
  for select to authenticated using (user_id = auth.uid());

create policy "admin all" on public.projects  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin all" on public.tracks    for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin all" on public.listeners for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin all" on public.events    for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin all" on public.saves     for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin all" on public.comments  for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- project_secrets, sessions and failed_attempts: no policies, so only the
-- service role sees them.

-- The owner's view of a project's code (null for anyone else, or if unset).
create or replace function public.project_code(p_project uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select code from public.project_secrets
   where project_id = p_project and public.is_admin();
$$;
revoke all on function public.project_code(uuid) from public, anon;
grant execute on function public.project_code(uuid) to authenticated;

-- --------------------------------------------------------------------------
-- Storage: one private bucket, owner-only. Listeners get signed URLs.
-- --------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('rooms', 'rooms', false)
on conflict (id) do nothing;

create policy "rooms admin read"   on storage.objects for select to authenticated using (bucket_id = 'rooms' and public.is_admin());
create policy "rooms admin insert" on storage.objects for insert to authenticated with check (bucket_id = 'rooms' and public.is_admin());
create policy "rooms admin update" on storage.objects for update to authenticated using (bucket_id = 'rooms' and public.is_admin());
create policy "rooms admin delete" on storage.objects for delete to authenticated using (bucket_id = 'rooms' and public.is_admin());

-- --------------------------------------------------------------------------
-- Live Insights: the admin page listens for new events and comments.
-- --------------------------------------------------------------------------
alter publication supabase_realtime add table public.events;
alter publication supabase_realtime add table public.comments;
