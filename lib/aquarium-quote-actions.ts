'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { buildAquariumBudget } from '@/components/armaTuPecera/rules'
import { getAquariumCatalog } from '@/lib/aquarium-catalog'
import {
  aquariumSelectionSchema,
  type AquariumOrderConfig,
  type AquariumQuote,
} from '@/lib/aquarium-quote'
import { phoneSchema } from '@/lib/phone-validation'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

const requestSchema = z.object({
  id: z.string().uuid(),
  selection: aquariumSelectionSchema,
  expectedTotal: z.number().finite(),
  customerName: z.string().trim().min(1, 'Ingresá tu nombre.').max(200),
  customerEmail: z.string().trim().toLowerCase().email('Ingresá un correo electrónico válido.').max(254),
  customerPhone: phoneSchema,
  customerNotes: z.string().trim().max(1000, 'Las notas no pueden superar 1000 caracteres.'),
})

export type SendAquariumQuoteResult =
  | { ok: true; orderNumber: string }
  | { ok: false; message: string; updatedQuote?: AquariumQuote }

/**
 * Convierte un presupuesto del carrito en una orden de producción sin confirmar.
 * Los precios se recalculan aquí; del navegador solo se acepta qué se eligió.
 */
export async function sendAquariumQuote(input: unknown): Promise<SendAquariumQuoteResult> {
  const parsed = requestSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? 'Revisá los datos.' }
  const { id, selection, expectedTotal, customerName, customerEmail, customerPhone, customerNotes } = parsed.data

  const catalog = await getAquariumCatalog()
  if (!catalog) return { ok: false, message: 'No pudimos revisar los precios. Intentá de nuevo en unos minutos.' }

  const result = buildAquariumBudget(selection, catalog)
  if (!result.ok) {
    return { ok: false, message: `${result.message} Volvé a Arma tu Pecera para ajustar tu configuración.` }
  }
  const { name, dimensions, liters, waterType, components, materials, extras, total, size, glass } = result.budget

  if (total !== expectedTotal) {
    return {
      ok: false,
      message: 'Cambió el precio de tu pecera. Revisá el total actualizado y volvé a enviarla.',
      updatedQuote: { id, name, dimensions, liters, waterType, components, selection },
    }
  }

  const { data: { user } } = await (await createClient()).auth.getUser()
  const config: AquariumOrderConfig = {
    source: 'arma_tu_pecera',
    name,
    water_type: waterType,
    liters,
    customer_notes: customerNotes || null,
    items: components,
    selection,
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('production_orders')
    .insert({
      id, // El id del presupuesto evita duplicar la orden si se reintenta el envío.
      user_id: user?.id ?? null,
      status: 'cotizado',
      payment_status: 'pendiente',
      config,
      // Producción llama "ancho" al frente y "fondo" a la profundidad.
      width: size.largo,
      depth: size.ancho,
      height: size.alto,
      glass_type: glass,
      glass_thickness: glass ? Number(glass.match(/\d+/)?.[0]) : null,
      materials_cost: materials,
      accessories_cost: extras,
      subtotal: total,
      total,
      customer_name: customerName,
      customer_email: customerEmail,
      customer_phone: customerPhone || null,
    })
    .select('order_number')
    .single()

  if (error?.code === '23505') {
    const { data: existing } = await supabase.from('production_orders')
      .select('order_number').eq('id', id).eq('customer_email', customerEmail).maybeSingle()
    if (existing) return { ok: true, orderNumber: existing.order_number }
  }
  if (error || !data) {
    console.error('[sendAquariumQuote]', error)
    return { ok: false, message: 'No se pudo enviar la solicitud. Intentá de nuevo.' }
  }

  revalidatePath('/dashboard/ordenes-produccion')
  return { ok: true, orderNumber: data.order_number }
}
