ALTER TABLE public.movie_categories
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'genre',
  ADD COLUMN IF NOT EXISTS minimum_age smallint;

ALTER TABLE public.movies
  DROP CONSTRAINT IF EXISTS movies_type_check,
  DROP CONSTRAINT IF EXISTS movies_age_rating_check;

DO $$ BEGIN
  ALTER TABLE public.movie_categories
    ADD CONSTRAINT movie_categories_kind_check CHECK (kind IN ('genre', 'type', 'age'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.movie_categories
    ADD CONSTRAINT movie_categories_minimum_age_check
    CHECK ((kind = 'age' AND minimum_age BETWEEN 0 AND 120) OR (kind <> 'age' AND minimum_age IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

INSERT INTO public.movie_categories (name, kind, minimum_age) VALUES
  ('Movie', 'type', NULL), ('Series', 'type', NULL),
  ('13+', 'age', 13), ('16+', 'age', 16), ('18+', 'age', 18)
ON CONFLICT (name) DO UPDATE SET kind = EXCLUDED.kind, minimum_age = EXCLUDED.minimum_age;

DO $$ BEGIN
  ALTER TABLE public.movies
    ADD CONSTRAINT movies_type_category_fk
    FOREIGN KEY (type) REFERENCES public.movie_categories(name)
    ON UPDATE CASCADE ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.movies
    ADD CONSTRAINT movies_age_category_fk
    FOREIGN KEY (age_rating) REFERENCES public.movie_categories(name)
    ON UPDATE CASCADE ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
