-- Serialize generated production numbers without renumbering existing orders.
CREATE OR REPLACE FUNCTION public.generate_production_order_number()
RETURNS text
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  year_prefix text := 'P' || to_char(now(), 'YY');
  next_number text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('casapez.production_orders'), hashtext(year_prefix));
  SELECT (coalesce(max(substring(order_number FROM 4)::bigint), 0) + 1)::text
    INTO next_number
    FROM public.production_orders
    WHERE order_number ~ ('^' || year_prefix || '[0-9]{1,17}$');
  RETURN year_prefix || lpad(next_number, greatest(5, length(next_number)), '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_production_order_approval()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF current_user IN ('anon', 'authenticated') AND NEW.status <> 'cotizado' THEN
      RAISE EXCEPTION 'Las órdenes nuevas se registran sin confirmar.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'cotizado' AND NEW.status NOT IN ('cotizado', 'cancelado') THEN
    IF current_user <> 'service_role'
       OR NEW.status <> 'confirmado'
       OR (NEW.payment_status = 'pagado' OR (NEW.payment_status = 'anticipo' AND coalesce(NEW.deposit_paid, 0) > 0)) IS NOT TRUE
       OR nullif(NEW.config #>> '{payment_verification,admin_id}', '') IS NULL
       OR nullif(NEW.config #>> '{payment_verification,verified_at}', '') IS NULL THEN
      RAISE EXCEPTION 'La orden requiere aprobación de un administrador tras verificar el pago.' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_enforce_production_order_approval ON public.production_orders;
CREATE TRIGGER trigger_enforce_production_order_approval
  BEFORE INSERT OR UPDATE OF status ON public.production_orders
  FOR EACH ROW EXECUTE FUNCTION public.enforce_production_order_approval();
REVOKE EXECUTE ON FUNCTION public.enforce_production_order_approval() FROM PUBLIC, anon, authenticated;
