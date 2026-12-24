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

ALTER TABLE public.admin_activity_logs
  ADD COLUMN IF NOT EXISTS ip_address inet;
