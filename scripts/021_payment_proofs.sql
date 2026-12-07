-- Comprobantes de pago del checkout en línea (SINPE / transferencia).
-- La tabla y el bucket se habían creado a mano en Supabase; este script los deja
-- versionados y cierra el acceso público a la tabla (estaba sin RLS).
-- Es idempotente: se puede ejecutar varias veces sin romper nada.
--
-- Requiere: 003_orders_transactions.sql y 010_order_customer_email.sql aplicados.

-- ── Tabla ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payment_proofs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('sinpe', 'transferencia')),
  transaction_number TEXT NOT NULL,
  proof_image_path TEXT NOT NULL,
  proof_image_url TEXT,
  validation_status TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (validation_status IN ('pendiente', 'aprobado', 'rechazado')),
  validated_by UUID REFERENCES profiles(id),
  validated_at TIMESTAMPTZ,
  rejection_reason TEXT,
  customer_notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_proofs_order_id ON payment_proofs(order_id);
CREATE INDEX IF NOT EXISTS idx_payment_proofs_status ON payment_proofs(validation_status);

-- ── RLS de la tabla ────────────────────────────────────────────────────────
-- El checkout (app/api/orders/route.ts) inserta con el cliente admin, que no pasa por RLS,
-- así que no hace falta ninguna política de INSERT.
-- El panel (components/admin/PaymentProofValidator.tsx) lee y valida con el cliente
-- del navegador: lo cubre payment_proofs_staff_all.
ALTER TABLE payment_proofs ENABLE ROW LEVEL SECURITY;

-- Personal (admin y empleados): acceso completo.
DROP POLICY IF EXISTS "payment_proofs_staff_all" ON payment_proofs;
CREATE POLICY "payment_proofs_staff_all"
  ON payment_proofs FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role IN ('admin', 'employee'))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role IN ('admin', 'employee'))
  );

-- Cliente: solo ve los comprobantes de sus propios pedidos.
DROP POLICY IF EXISTS "payment_proofs_select_own" ON payment_proofs;
CREATE POLICY "payment_proofs_select_own"
  ON payment_proofs FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM orders WHERE orders.id = payment_proofs.order_id AND orders.user_id = auth.uid())
  );

-- Se elimina: permitía a cualquiera (incluso sin sesión) insertar comprobantes en pedidos
-- de invitados (orders.user_id IS NULL), y el checkout no la usa.
DROP POLICY IF EXISTS "payment_proofs_insert_own" ON payment_proofs;

-- Se eliminan: duplicaban a payment_proofs_staff_all (versión anterior de este script).
DROP POLICY IF EXISTS "Staff can view payment proofs" ON payment_proofs;
DROP POLICY IF EXISTS "Staff can validate payment proofs" ON payment_proofs;

-- ── Bucket privado para las imágenes ───────────────────────────────────────
-- Límites iguales a lib/orders/payment-proof.ts (4 MB; JPG, PNG o WEBP).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('payment-proofs', 'payment-proofs', false, 4194304,
        ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- La subida la hace el servidor con el cliente admin; el personal solo necesita leer
-- para generar URLs firmadas desde el panel.
DROP POLICY IF EXISTS "Staff can read payment proofs" ON storage.objects;
CREATE POLICY "Staff can read payment proofs"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'payment-proofs'
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('admin', 'employee'))
  );
