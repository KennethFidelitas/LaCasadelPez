CREATE TABLE IF NOT EXISTS public.dashboard_alert_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(settings) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.dashboard_alert_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dashboard_alert_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.dashboard_alert_preferences TO authenticated;
CREATE POLICY dashboard_alert_preferences_own ON public.dashboard_alert_preferences FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()) AND (SELECT private.casapez_is_staff()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT private.casapez_is_staff()));
