ALTER TABLE public.app_user_profiles
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS country text;

CREATE TABLE IF NOT EXISTS public.movie_categories (
  name text PRIMARY KEY CHECK (length(trim(name)) BETWEEN 1 AND 64),
  created_at timestamptz NOT NULL DEFAULT now()
);

UPDATE public.movies SET genre = trim(genre);
INSERT INTO public.movie_categories (name)
SELECT DISTINCT trim(genre) FROM public.movies WHERE trim(genre) <> ''
ON CONFLICT (name) DO NOTHING;

DO $$ BEGIN
  ALTER TABLE public.movies
    ADD CONSTRAINT movies_genre_category_fk
    FOREIGN KEY (genre) REFERENCES public.movie_categories(name)
    ON UPDATE CASCADE ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.user_searches (
  id bigserial PRIMARY KEY,
  user_id text NOT NULL,
  query text NOT NULL CHECK (length(trim(query)) BETWEEN 2 AND 120),
  searched_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_searches_user_time_idx
  ON public.user_searches (user_id, searched_at DESC);
CREATE INDEX IF NOT EXISTS user_searches_query_idx
  ON public.user_searches (lower(query), searched_at DESC);
