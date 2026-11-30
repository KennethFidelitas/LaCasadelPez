ALTER TABLE public.customer_contacts
  ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz;
WITH contacts AS (
  SELECT lower(btrim(email)) AS email FROM public.customer_contacts
  WHERE nullif(btrim(email), '') IS NOT NULL GROUP BY 1 HAVING count(*) = 1
), linked_profiles AS (
  SELECT lower(btrim(email)) AS email, (array_agg(id))[1] AS id FROM public.profiles
  WHERE role = 'customer' AND nullif(btrim(email), '') IS NOT NULL
  GROUP BY 1 HAVING count(*) = 1
)
UPDATE public.customer_contacts c SET auth_user_id = p.id
FROM contacts x JOIN linked_profiles p USING (email)
WHERE lower(btrim(c.email)) = x.email AND c.auth_user_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS customer_contacts_auth_user_unique
  ON public.customer_contacts (auth_user_id) WHERE auth_user_id IS NOT NULL;


-- Account linkage and suspension are written by authorized server actions.
REVOKE INSERT, UPDATE, DELETE ON public.customer_contacts FROM PUBLIC, anon, authenticated;
