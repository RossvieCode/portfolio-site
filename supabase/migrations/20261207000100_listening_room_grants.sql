-- New Supabase projects no longer grant table privileges to the API roles by
-- default, so grant exactly what the listening room needs.
--   service_role  → everything (the `room` Edge Function)
--   authenticated → owner tables; RLS (is_admin()) still decides row access
--   anon          → nothing

grant usage on schema public to anon, authenticated, service_role;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

grant select, insert, update, delete on
  public.projects, public.tracks, public.listeners, public.events, public.saves, public.comments
  to authenticated;
grant select on public.admins to authenticated;

grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.project_code(uuid) to authenticated;
grant execute on function public.set_project_password(uuid, text) to authenticated;
grant execute on function public.check_project_password(text, text) to service_role;
