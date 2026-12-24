-- Additive role support for admin RBAC. Existing viewer/admin assignments are preserved.
ALTER TABLE public.app_user_roles
  DROP CONSTRAINT IF EXISTS app_user_roles_role_check;

ALTER TABLE public.app_user_roles
  ADD CONSTRAINT app_user_roles_role_check
  CHECK (role IN ('viewer', 'admin', 'super_admin', 'content_editor', 'moderator'));

-- Baseline grants are explicit and can be adjusted through the role permissions screen.
-- Legacy `admin` accounts continue to receive full access in the API.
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

CREATE INDEX IF NOT EXISTS app_user_roles_role_idx
  ON public.app_user_roles (role, updated_at DESC);
