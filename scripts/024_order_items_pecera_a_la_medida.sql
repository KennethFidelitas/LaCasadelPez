-- Permite líneas de pedido que no son un producto ni un animal del inventario,
-- como la pecera a la medida. Al confirmar una orden de producción se crea un
-- pedido con una línea "Pecera a la medida, 80 × 40 × 40 cm, …" sin product_id
-- ni animal_id, y la regla anterior la rechazaba.
--
-- Antes:  cada línea es un producto o un animal, exactamente uno.
-- Ahora:  cada línea es un producto, un animal o ninguno; nunca los dos.
--
-- No borra ni cambia datos: las líneas que ya existen cumplen la regla nueva.
-- Se puede ejecutar más de una vez.

BEGIN;

-- Quita la regla anterior. Se busca por lo que revisa y no solo por su nombre,
-- por si en Supabase quedó con otro nombre.
DO $$
DECLARE
  regla RECORD;
BEGIN
  FOR regla IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.order_items'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%product_id%'
      AND pg_get_constraintdef(oid) ILIKE '%animal_id%'
  LOOP
    EXECUTE format('ALTER TABLE public.order_items DROP CONSTRAINT %I', regla.conname);
  END LOOP;
END $$;

ALTER TABLE public.order_items
  ADD CONSTRAINT order_item_type_check
  CHECK (product_id IS NULL OR animal_id IS NULL);

COMMIT;

-- Para revisar: debe salir una sola fila, order_item_type_check, con la regla nueva.
SELECT conname AS regla, pg_get_constraintdef(oid) AS revisa
FROM pg_constraint
WHERE conrelid = 'public.order_items'::regclass
  AND contype = 'c'
  AND pg_get_constraintdef(oid) ILIKE '%product_id%';
