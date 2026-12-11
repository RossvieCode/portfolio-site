-- A listener can put the songs in their own order; the event records their new #1.
alter table public.events drop constraint if exists events_type_check;
alter table public.events add constraint events_type_check
  check (type in ('open', 'play', 'save', 'unsave', 'download', 'queue', 'order'));
