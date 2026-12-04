/*
  # Admin role separate from the `super` subscription plan

  Admin rights (ops dashboards, ascension/learn/community-puzzle tooling, site config) used to be
  "has an active super plan". They now live in `app_admins`, so billing changes can never grant or
  revoke them. Existing active super users are copied over to keep current access unchanged.
*/

CREATE TABLE IF NOT EXISTS public.app_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_admins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can see their own admin row" ON public.app_admins;
CREATE POLICY "Users can see their own admin row"
  ON public.app_admins FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE ON public.app_admins FROM anon, authenticated;
GRANT SELECT ON public.app_admins TO authenticated;
GRANT ALL ON public.app_admins TO service_role;

INSERT INTO public.app_admins (user_id, note)
SELECT s.user_id, 'backfilled from active super plan'
FROM public.subscriptions s
WHERE s.plan = 'super' AND s.status = 'active'
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.is_app_admin(check_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.app_admins a WHERE a.user_id = check_uid);
$$;

REVOKE ALL ON FUNCTION public.is_app_admin(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_app_admin(uuid) TO authenticated, service_role;

-- learn_entries write policies call this helper; point it at the admin table.
CREATE OR REPLACE FUNCTION public.is_learn_super_editor(check_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_app_admin(check_uid);
$$;
