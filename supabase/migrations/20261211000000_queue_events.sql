-- Listening room: listeners can line songs up in their own queue. Each add is
-- logged as an event, so Studio can show which songs people want to hear again.
alter table public.events drop constraint if exists events_type_check;
alter table public.events add constraint events_type_check
  check (type in ('open', 'play', 'save', 'unsave', 'download', 'queue'));
