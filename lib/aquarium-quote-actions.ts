'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { buildAquariumBudget, hasCartExtras } from '@/components/armaTuPecera/rules'
import { getAquariumCatalog } from '@/lib/aquarium-catalog'
import {
  aquariumSelectionSchema,
  cartCompanionsSchema,
  type AquariumOrderConfig,
  type AquariumQuote,
} from '@/lib/aquarium-quote'
import { crMobilePhoneSchema } from '@/lib/phone-validation'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

const requestSchema = z.object({
  id: z.string().uuid(),
  selection: aquariumSelectionSchema,
  expectedTotal: z.number().finite(),
  cartItems: cartCompanionsSchema.optional(),
  customerName: z.string().trim().min(1, 'Ingresá tu nombre.').max(200),
  customerPhone: crMobilePhoneSchema,
  customerNotes: z.string().trim().max(1000, 'Las notas no pueden superar 1000 caracteres.'),
})

export type SendAquariumQuoteResult =
  | { ok: true; orderNumber: string }
  | { ok: false; message: string; updatedQuote?: AquariumQuote }

/**
 * Convierte una pecera a la medida en una orden de producción sin confirmar. Las
 * peceras de catálogo y los kits no pasan por aquí: se compran en el carrito.
 * Los precios se recalculan aquí; del navegador solo se acepta qué se eligió.
 * Pide sesión iniciada para que el pedido que se crea al confirmarla le aparezca
 * al cliente en Mis pedidos.
 */
export async function sendAquariumQuote(input: unknown): Promise<SendAquariumQuoteResult> {
  const parsed = requestSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? 'Revisá los datos.' }
  const { id, selection, expectedTotal, cartItems, customerName, customerPhone, customerNotes } = parsed.data

  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user?.email) return { ok: false, message: 'Iniciá sesión para enviar la solicitud a la tienda.' }
  const customerEmail = user.email.toLowerCase()
  if (hasCartExtras(selection)) {
    return { ok: false, message: 'Esta solicitud es de una versión anterior. Quitala y volvé a armar la pecera en Arma tu Pecera.' }
  }

  const catalog = await getAquariumCatalog()
  if (!catalog) return { ok: false, message: 'No pudimos revisar los precios. Intentá de nuevo en unos minutos.' }

  const result = buildAquariumBudget(selection, catalog)
  if (!result.ok) {
    return { ok: false, message: `${result.message} Volvé a Arma tu Pecera para ajustar tu configuración.` }
  }
  const { name, dimensions, liters, waterType, components, materials, extras, total, custom } = result.budget
  if (!custom) {
    return { ok: false, message: 'Esta pecera ya no se solicita: se compra directo. Volvé a Arma tu Pecera y añadila al carrito.' }
  }

  if (total !== expectedTotal) {
    return {
      ok: false,
      message: 'Cambió el precio de tu pecera. Revisá el total actualizado y volvé a enviarla.',
      updatedQuote: { id, name, dimensions, liters, waterType, components, selection },
    }
  }

  const config: AquariumOrderConfig = {
    source: 'arma_tu_pecera',
    name,
    water_type: waterType,
    liters,
    customer_notes: customerNotes || null,
    items: components,
    selection,
    ...(cartItems?.length && { cart_items: cartItems }),
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('production_orders')
    .insert({
      id, // El id del presupuesto evita duplicar la orden si se reintenta el envío.
      user_id: user.id,
      status: 'cotizado',
      payment_status: 'pendiente',
      config,
      // Producción llama "ancho" al frente y "fondo" a la profundidad.
      width: custom.size.largo,
      depth: custom.size.ancho,
      height: custom.size.alto,
      glass_type: custom.glass,
      glass_thickness: Number(custom.glass.match(/\d+/)?.[0]),
      materials_cost: materials,
      accessories_cost: extras,
      subtotal: total,
      total,
      customer_name: customerName,
      customer_email: customerEmail,
      customer_phone: customerPhone,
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
