-- Add content lifecycle fields without changing the public visibility of existing titles.
ALTER TABLE public.movies
  ADD COLUMN IF NOT EXISTS content_status text NOT NULL DEFAULT 'published',
  ADD COLUMN IF NOT EXISTS scheduled_for timestamptz,
  ADD COLUMN IF NOT EXISTS published_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS created_by text,
  ADD COLUMN IF NOT EXISTS updated_by text;

ALTER TABLE public.movies
  ALTER COLUMN type DROP NOT NULL,
  ALTER COLUMN year DROP NOT NULL,
  ALTER COLUMN rating DROP NOT NULL,
  ALTER COLUMN genre DROP NOT NULL,
  ALTER COLUMN duration DROP NOT NULL,
  ALTER COLUMN poster_url DROP NOT NULL,
  ALTER COLUMN description DROP NOT NULL;

DO $$ BEGIN
  ALTER TABLE public.movies
    ADD CONSTRAINT movies_content_status_check
    CHECK (content_status IN ('draft', 'published', 'scheduled', 'archived'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.movies
    ADD CONSTRAINT movies_scheduled_requires_time_check
    CHECK (content_status <> 'scheduled' OR scheduled_for IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS movies_content_status_schedule_idx
  ON public.movies (content_status, scheduled_for, id);
