ALTER TABLE public.movies
  ADD COLUMN IF NOT EXISTS age_rating text NOT NULL DEFAULT '16+';

DO $$ BEGIN
  ALTER TABLE public.movies
    ADD CONSTRAINT movies_age_rating_check CHECK (age_rating IN ('13+', '16+', '18+'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.app_user_profiles (
  user_id text PRIMARY KEY,
  gender text NOT NULL CHECK (gender IN ('male', 'female', 'other')),
  birth_date date NOT NULL CHECK (birth_date <= CURRENT_DATE),
  birth_calendar text NOT NULL CHECK (birth_calendar IN ('AD', 'BS')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
