-- A failed stock update must also roll back the mortality record.
CREATE OR REPLACE FUNCTION public.reduce_stock_on_mortality()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  location_stock record;
  remaining integer := NEW.quantity;
  deduction integer;
BEGIN
  IF remaining IS NULL OR remaining <= 0 THEN
    RAISE EXCEPTION 'La cantidad de la baja debe ser mayor a cero.' USING ERRCODE = '23514';
  END IF;

  FOR location_stock IN
    SELECT id, quantity
    FROM public.inventory
    WHERE animal_id = NEW.animal_id AND quantity > 0
    ORDER BY id
    FOR UPDATE
  LOOP
    deduction := LEAST(remaining, location_stock.quantity);
    UPDATE public.inventory
    SET quantity = quantity - deduction, updated_at = now()
    WHERE id = location_stock.id;
    remaining := remaining - deduction;
    IF remaining = 0 THEN
      RETURN NEW;
    END IF;
  END LOOP;

  RAISE EXCEPTION 'La cantidad de la baja supera el stock disponible.' USING ERRCODE = '23514';
END;
$$;

DROP TRIGGER IF EXISTS trigger_reduce_stock_on_mortality ON public.animal_mortality;
CREATE TRIGGER trigger_reduce_stock_on_mortality
  AFTER INSERT ON public.animal_mortality
  FOR EACH ROW EXECUTE FUNCTION public.reduce_stock_on_mortality();
REVOKE EXECUTE ON FUNCTION public.reduce_stock_on_mortality() FROM PUBLIC, anon, authenticated;
