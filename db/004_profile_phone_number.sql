ALTER TABLE public.app_user_profiles
  ADD COLUMN IF NOT EXISTS phone_number text;

DO $$ BEGIN
  ALTER TABLE public.app_user_profiles
    ADD CONSTRAINT app_user_profiles_phone_number_format_check
    CHECK (phone_number IS NULL OR phone_number ~ '^\+[1-9][0-9]{7,14}$');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS app_user_profiles_phone_number_idx
  ON public.app_user_profiles (phone_number)
  WHERE phone_number IS NOT NULL;
