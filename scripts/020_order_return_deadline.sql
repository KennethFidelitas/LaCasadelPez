ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS delivered_at timestamptz;

CREATE OR REPLACE FUNCTION public.capture_order_delivery()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.delivered_at := NULL;
  ELSE
    NEW.delivered_at := OLD.delivered_at;
    IF OLD.status = 'entregado' THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.status = 'entregado' AND NEW.delivered_at IS NULL THEN
    IF current_user IN ('postgres', 'service_role') THEN
      NEW.delivered_at := statement_timestamp();
    ELSIF current_user = 'authenticated' THEN
      IF (SELECT private.casapez_is_staff()) THEN
        NEW.delivered_at := statement_timestamp();
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_capture_order_delivery ON public.orders;
CREATE TRIGGER trigger_capture_order_delivery
  BEFORE INSERT OR UPDATE OF status, delivered_at ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.capture_order_delivery();

CREATE OR REPLACE FUNCTION public.check_return_request_deadline()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  receipt timestamptz;
  order_status text;
  deadline timestamptz;
BEGIN
  SELECT o.status, o.delivered_at INTO order_status, receipt
  FROM public.orders o
  WHERE o.id = NEW.order_id AND o.user_id = NEW.user_id;
  IF order_status IS DISTINCT FROM 'entregado' THEN
    RAISE EXCEPTION 'La devolución se puede solicitar una vez entregado el pedido.' USING ERRCODE = 'P0051';
  END IF;
  IF receipt IS NULL OR receipt > statement_timestamp() THEN
    RAISE EXCEPTION 'No hay una fecha de entrega registrada. Contactá a la tienda para solicitar una revisión.' USING ERRCODE = 'P0052';
  END IF;

  -- Day one is the day after delivery. Day fifteen ends at local midnight.
  deadline := (((receipt AT TIME ZONE 'America/Costa_Rica')::date + 16)::timestamp
    AT TIME ZONE 'America/Costa_Rica');
  IF statement_timestamp() >= deadline THEN
    RAISE EXCEPTION 'El plazo de 15 días naturales para solicitar una devolución ya venció.' USING ERRCODE = 'P0053';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_check_return_request_deadline ON public.return_requests;
CREATE TRIGGER trigger_check_return_request_deadline
  BEFORE INSERT ON public.return_requests
  FOR EACH ROW EXECUTE FUNCTION public.check_return_request_deadline();
REVOKE EXECUTE ON FUNCTION public.capture_order_delivery(), public.check_return_request_deadline()
  FROM PUBLIC, anon, authenticated;
