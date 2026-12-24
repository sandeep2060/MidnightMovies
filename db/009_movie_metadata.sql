ALTER TABLE public.movies
  ADD COLUMN IF NOT EXISTS trailer_url text,
  ADD COLUMN IF NOT EXISTS cast_names text,
  ADD COLUMN IF NOT EXISTS crew_names text;
