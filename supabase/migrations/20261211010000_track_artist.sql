-- Each track can name its own artists (features), shown under the title like Apple Music:
-- "Carty, Sandro & Lean". Empty means the project's artist.
alter table public.tracks
  add column if not exists artist text check (artist is null or char_length(artist) between 1 and 200);
