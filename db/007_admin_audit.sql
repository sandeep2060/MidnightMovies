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

CREATE INDEX IF NOT EXISTS admin_activity_logs_created_at_idx
  ON public.admin_activity_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS admin_activity_logs_actor_idx
  ON public.admin_activity_logs (actor_user_id, created_at DESC);
