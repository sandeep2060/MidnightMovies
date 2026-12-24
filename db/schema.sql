CREATE SEQUENCE IF NOT EXISTS public.movies_id_seq;

CREATE TABLE IF NOT EXISTS public.movies (
  id integer PRIMARY KEY DEFAULT nextval('public.movies_id_seq'),
  title text NOT NULL,
  type text,
  year smallint,
  rating numeric(3,1) CHECK (rating BETWEEN 0 AND 10),
  age_rating text NOT NULL DEFAULT '16+',
  genre text,
  duration text,
  poster_url text,
  backdrop_url text,
  video_url text,
  trailer_url text,
  cast_names text,
  crew_names text,
  description text,
  content_status text NOT NULL DEFAULT 'published' CHECK (content_status IN ('draft', 'published', 'scheduled', 'archived')),
  scheduled_for timestamptz,
  published_at timestamptz,
  archived_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by text,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (content_status <> 'scheduled' OR scheduled_for IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS movies_content_status_schedule_idx
  ON public.movies (content_status, scheduled_for, id);

ALTER SEQUENCE public.movies_id_seq OWNED BY public.movies.id;

CREATE TABLE IF NOT EXISTS public.watchlist_items (
  user_id text NOT NULL,
  movie_id integer NOT NULL REFERENCES public.movies(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, movie_id)
);

CREATE INDEX IF NOT EXISTS watchlist_items_movie_id_idx
  ON public.watchlist_items (movie_id);

CREATE TABLE IF NOT EXISTS public.app_user_roles (
  user_id text PRIMARY KEY,
  role text NOT NULL CHECK (role IN ('viewer', 'admin', 'super_admin', 'content_editor', 'moderator')) DEFAULT 'viewer',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.app_user_profiles (
  user_id text PRIMARY KEY,
  gender text NOT NULL CHECK (gender IN ('male', 'female', 'other')),
  birth_date date NOT NULL CHECK (birth_date <= CURRENT_DATE),
  birth_calendar text NOT NULL CHECK (birth_calendar IN ('AD', 'BS')),
  phone_number text UNIQUE CHECK (phone_number IS NULL OR phone_number ~ '^\+[1-9][0-9]{7,14}$'),
  city text,
  country text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.movie_view_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  movie_id integer NOT NULL REFERENCES public.movies(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  active_seconds integer NOT NULL DEFAULT 0 CHECK (active_seconds >= 0)
);

CREATE INDEX IF NOT EXISTS movie_view_sessions_started_at_idx
  ON public.movie_view_sessions (started_at DESC);

CREATE INDEX IF NOT EXISTS movie_view_sessions_movie_user_idx
  ON public.movie_view_sessions (movie_id, user_id);

CREATE TABLE IF NOT EXISTS public.movie_categories (
  name text PRIMARY KEY CHECK (length(trim(name)) BETWEEN 1 AND 64),
  kind text NOT NULL CHECK (kind IN ('genre', 'type', 'age')) DEFAULT 'genre',
  minimum_age smallint CHECK ((kind = 'age' AND minimum_age BETWEEN 0 AND 120) OR (kind <> 'age' AND minimum_age IS NULL)),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_searches (
  id bigserial PRIMARY KEY,
  user_id text NOT NULL,
  query text NOT NULL CHECK (length(trim(query)) BETWEEN 2 AND 120),
  searched_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_searches_user_time_idx ON public.user_searches (user_id, searched_at DESC);
CREATE INDEX IF NOT EXISTS user_searches_query_idx ON public.user_searches (lower(query), searched_at DESC);

CREATE TABLE IF NOT EXISTS public.admin_activity_logs (
  id bigserial PRIMARY KEY,
  actor_user_id text NOT NULL,
  action text NOT NULL CHECK (length(trim(action)) BETWEEN 1 AND 80),
  target_type text NOT NULL CHECK (length(trim(target_type)) BETWEEN 1 AND 40),
  target_id text,
  previous_state jsonb,
  new_state jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_activity_logs_created_at_idx ON public.admin_activity_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS admin_activity_logs_actor_idx ON public.admin_activity_logs (actor_user_id, created_at DESC);

INSERT INTO public.movies (id, title, type, year, rating, genre, duration, poster_url, backdrop_url, description)
VALUES
  (1, 'Dune: Part Two', 'Movie', 2024, 8.5, 'Sci-Fi', '2h 46m', 'https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ', 'https://image.tmdb.org/t/p/w1280/xOMo8BRK7PfcJv9JCnx7s5hj0PX', 'Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family.'),
  (2, 'The Batman', 'Movie', 2022, 7.8, 'Action', '2h 56m', 'https://image.tmdb.org/t/p/w500/74xTEgt7R36Fpooo50r9T25onhq', NULL, 'When a sadistic killer leaves behind a trail of clues, Batman is drawn into Gotham''s underworld.'),
  (3, 'Interstellar', 'Movie', 2014, 8.7, 'Sci-Fi', '2h 49m', 'https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MlxnbvIx', NULL, 'A team of explorers travels beyond this galaxy to discover whether mankind has a future among the stars.'),
  (4, 'Oppenheimer', 'Movie', 2023, 8.1, 'Drama', '3h', 'https://image.tmdb.org/t/p/w500/ptpr0kGAckfQkJeJIt8st5dglvd', NULL, 'The story of J. Robert Oppenheimer and his role in the development of the atomic bomb.'),
  (5, 'Spider-Man: Across the Spider-Verse', 'Movie', 2023, 8.6, 'Animation', '2h 20m', 'https://image.tmdb.org/t/p/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8', NULL, 'Miles Morales catapults across the multiverse, where he encounters a team of Spider-People.'),
  (6, 'The Dark Knight', 'Movie', 2008, 9.0, 'Action', '2h 32m', 'https://image.tmdb.org/t/p/w500/qJ2tW6WMUDux911r6m7haRef0WH', NULL, 'Batman faces the Joker, a criminal mastermind who plunges Gotham into chaos.'),
  (7, 'Stranger Things', 'Series', 2016, 8.7, 'Sci-Fi', '4 Seasons', 'https://image.tmdb.org/t/p/w500/49WJfeN0moxb9IPfGn8AIqMGskD', NULL, 'A group of young friends uncover a series of extraordinary mysteries in their small town.'),
  (8, 'The Last of Us', 'Series', 2023, 8.7, 'Drama', '1 Season', 'https://image.tmdb.org/t/p/w500/uKvVjHNqB5VmOr', NULL, 'A hardened survivor escorts a teenage girl across a dangerous post-apocalyptic world.'),
  (9, 'Wednesday', 'Series', 2022, 8.1, 'Mystery', '1 Season', 'https://image.tmdb.org/t/p/w500/9PFonBhy4cQy7Jz20NpMygczOkv', NULL, 'Wednesday Addams investigates a murder spree while navigating life at Nevermore Academy.'),
  (10, 'Breaking Bad', 'Series', 2008, 9.5, 'Drama', '5 Seasons', 'https://image.tmdb.org/t/p/w500/ggFHVNu6YYI5L9pCfOacjizRGt', NULL, 'A chemistry teacher turned criminal builds a dangerous new empire.'),
  (11, 'The Queen''s Gambit', 'Series', 2020, 8.5, 'Drama', 'Limited Series', 'https://image.tmdb.org/t/p/w500/zU0htwkhNvZem4W2azfX8j7f8t', NULL, 'An orphaned chess prodigy struggles with addiction while pursuing greatness.'),
  (12, 'Avatar: The Way of Water', 'Movie', 2022, 7.6, 'Adventure', '3h 12m', 'https://image.tmdb.org/t/p/w500/t6HIqrRAclMCA60NsSmeqe9RmNV', NULL, 'The Sully family seeks refuge with an oceanic clan on Pandora.')
ON CONFLICT (id) DO NOTHING;

SELECT setval('public.movies_id_seq', GREATEST((SELECT COALESCE(max(id), 0) FROM public.movies), 1), true);

INSERT INTO public.movie_categories (name)
SELECT DISTINCT trim(genre) FROM public.movies WHERE trim(genre) <> ''
ON CONFLICT (name) DO NOTHING;
INSERT INTO public.movie_categories (name, kind, minimum_age) VALUES
  ('Movie', 'type', NULL), ('Series', 'type', NULL),
  ('13+', 'age', 13), ('16+', 'age', 16), ('18+', 'age', 18)
ON CONFLICT (name) DO UPDATE SET kind = EXCLUDED.kind, minimum_age = EXCLUDED.minimum_age;

DO $$ BEGIN
  ALTER TABLE public.movies
    ADD CONSTRAINT movies_genre_category_fk
    FOREIGN KEY (genre) REFERENCES public.movie_categories(name)
    ON UPDATE CASCADE ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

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


-- Admin CMS support tables

-- Supporting tables for the Midnight Movies admin CMS.

CREATE TABLE IF NOT EXISTS public.movie_media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  movie_id integer NOT NULL REFERENCES public.movies(id) ON DELETE CASCADE,
  media_kind text NOT NULL CHECK (media_kind IN ('video', 'audio', 'subtitle')),
  label text NOT NULL,
  language_code text,
  asset_url text NOT NULL,
  mime_type text,
  resolution text,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by text
);
CREATE INDEX IF NOT EXISTS movie_media_assets_movie_idx ON public.movie_media_assets(movie_id, media_kind);

CREATE TABLE IF NOT EXISTS public.video_transcode_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  movie_id integer REFERENCES public.movies(id) ON DELETE SET NULL,
  source_url text NOT NULL,
  provider text,
  provider_job_id text,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'ready', 'failed', 'cancelled')),
  manifest_url text,
  renditions jsonb NOT NULL DEFAULT '[]'::jsonb,
  error_message text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS video_transcode_jobs_status_idx ON public.video_transcode_jobs(status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.series_seasons (
  id bigserial PRIMARY KEY,
  series_id integer NOT NULL REFERENCES public.movies(id) ON DELETE CASCADE,
  season_number integer NOT NULL CHECK (season_number > 0),
  title text,
  synopsis text,
  poster_url text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (series_id, season_number)
);

CREATE TABLE IF NOT EXISTS public.series_episodes (
  id bigserial PRIMARY KEY,
  season_id bigint NOT NULL REFERENCES public.series_seasons(id) ON DELETE CASCADE,
  episode_number integer NOT NULL CHECK (episode_number > 0),
  title text NOT NULL,
  synopsis text,
  duration text,
  poster_url text,
  video_url text,
  release_date date,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (season_id, episode_number)
);

CREATE TABLE IF NOT EXISTS public.homepage_sections (
  id bigserial PRIMARY KEY,
  slug text NOT NULL UNIQUE CHECK (length(trim(slug)) BETWEEN 1 AND 100),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 180),
  section_type text NOT NULL DEFAULT 'carousel' CHECK (section_type IN ('hero', 'carousel')),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.homepage_section_movies (
  section_id bigint NOT NULL REFERENCES public.homepage_sections(id) ON DELETE CASCADE,
  movie_id integer NOT NULL REFERENCES public.movies(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (section_id, movie_id)
);
CREATE INDEX IF NOT EXISTS homepage_section_movies_order_idx ON public.homepage_section_movies(section_id, sort_order);

CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id bigserial PRIMARY KEY,
  name text NOT NULL UNIQUE CHECK (length(trim(name)) BETWEEN 1 AND 100),
  billing_period text NOT NULL CHECK (billing_period IN ('free', 'monthly', 'yearly', 'ppv')),
  price_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (price_amount >= 0),
  currency_code char(3) NOT NULL DEFAULT 'USD',
  is_active boolean NOT NULL DEFAULT true,
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_subscriptions (
  id bigserial PRIMARY KEY,
  user_id text NOT NULL,
  plan_id bigint NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('trialing', 'active', 'past_due', 'cancelled', 'expired')),
  provider text,
  provider_subscription_id text,
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_subscriptions_user_status_idx ON public.user_subscriptions(user_id, status);

CREATE TABLE IF NOT EXISTS public.ad_placements (
  id bigserial PRIMARY KEY,
  name text NOT NULL UNIQUE CHECK (length(trim(name)) BETWEEN 1 AND 100),
  placement text NOT NULL CHECK (placement IN ('pre_roll', 'mid_roll', 'banner')),
  tag_url text NOT NULL,
  is_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.app_role_permissions (
  role text NOT NULL CHECK (role IN ('admin', 'super_admin', 'content_editor', 'moderator')),
  permission text NOT NULL CHECK (length(trim(permission)) BETWEEN 1 AND 100),
  PRIMARY KEY (role, permission)
);

INSERT INTO public.app_role_permissions (role, permission)
VALUES
  ('super_admin', 'admin.access'),
  ('content_editor', 'admin.access'),
  ('content_editor', 'catalog.read'),
  ('content_editor', 'catalog.write'),
  ('content_editor', 'media.manage'),
  ('moderator', 'admin.access'),
  ('moderator', 'catalog.read'),
  ('moderator', 'users.read'),
  ('moderator', 'users.moderate'),
  ('moderator', 'analytics.read'),
  ('moderator', 'audit.read')
ON CONFLICT (role, permission) DO NOTHING;

ALTER TABLE public.admin_activity_logs
  ADD COLUMN IF NOT EXISTS ip_address inet;
