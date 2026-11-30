-- Access policies for the CasaPez schema audited in QA03.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Evaluate the caller's own role without recursing through the profiles policy.
CREATE OR REPLACE FUNCTION private.casapez_is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = (SELECT auth.uid()) AND role IN ('admin', 'employee')
  );
$$;
REVOKE ALL ON FUNCTION private.casapez_is_staff() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.casapez_is_staff() TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, first_name, last_name, role)
  VALUES (
    NEW.id, NEW.email, NEW.raw_user_meta_data ->> 'first_name',
    NEW.raw_user_meta_data ->> 'last_name', 'customer'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Permitir leer profiles" ON public.profiles;
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
DROP POLICY IF EXISTS profiles_admin_select ON public.profiles;
DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
REVOKE INSERT (role), UPDATE (role) ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT INSERT (id, email, first_name, last_name, phone, avatar_url, updated_at),
      UPDATE (id, email, first_name, last_name, phone, avatar_url, updated_at)
  ON TABLE public.profiles TO authenticated;
CREATE POLICY profiles_select_own_or_staff ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR (SELECT private.casapez_is_staff()));
CREATE POLICY profiles_insert_own ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (id = (SELECT auth.uid()) AND role = 'customer');
CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()));

ALTER TABLE public.animal_mortality ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mortality_admin_modify ON public.animal_mortality;
DROP POLICY IF EXISTS mortality_admin_select ON public.animal_mortality;
REVOKE ALL ON TABLE public.animal_mortality FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.animal_mortality TO authenticated;
CREATE POLICY mortality_staff_read ON public.animal_mortality FOR SELECT TO authenticated
  USING ((SELECT private.casapez_is_staff()));

ALTER TABLE public.inventory_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.inventory_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.inventory_entries TO authenticated;
CREATE POLICY inventory_entries_staff_read ON public.inventory_entries FOR SELECT TO authenticated
  USING ((SELECT private.casapez_is_staff()));

ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS settings_admin_all ON public.store_settings;
REVOKE ALL ON TABLE public.store_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.store_settings TO authenticated;
CREATE POLICY store_settings_staff_select ON public.store_settings FOR SELECT TO authenticated
  USING ((SELECT private.casapez_is_staff()));
CREATE POLICY store_settings_staff_insert ON public.store_settings FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.casapez_is_staff()));
CREATE POLICY store_settings_staff_update ON public.store_settings FOR UPDATE TO authenticated
  USING ((SELECT private.casapez_is_staff())) WITH CHECK ((SELECT private.casapez_is_staff()));

DROP POLICY IF EXISTS inventory_insert_all ON public.inventory;
DROP POLICY IF EXISTS inventory_update_all ON public.inventory;
DROP POLICY IF EXISTS inventory_insert_authenticated ON public.inventory;
DROP POLICY IF EXISTS inventory_admin_all ON public.inventory;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.inventory FROM PUBLIC, anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.inventory TO authenticated;
CREATE POLICY inventory_staff_insert ON public.inventory FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.casapez_is_staff()));
CREATE POLICY inventory_staff_update ON public.inventory FOR UPDATE TO authenticated
  USING ((SELECT private.casapez_is_staff())) WITH CHECK ((SELECT private.casapez_is_staff()));

DROP POLICY IF EXISTS production_orders_insert ON public.production_orders;
