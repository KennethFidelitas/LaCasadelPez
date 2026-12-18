'use server'

// lib/apartados/actions.ts
// RF: Cancelar apartado para liberar inventario
// RF: Alertas de apartados próximos a vencer
// RF: Crear orden de producción al confirmar pago inicial (vía trigger SQL)
//
// Un archivo 'use server' solo puede exportar funciones async; los tipos y
// constantes del módulo viven en ./types.ts.

import { MS_PER_DAY } from '@/lib/costa-rica-time'
import { readAll } from '@/lib/supabase/read-all'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { areCatalogItemsActive } from '@/lib/catalog/availability'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireStaffUser } from '@/lib/auth/session'
import { phoneSchema } from '@/lib/phone-validation'
import { APARTADO_STATUS_LABELS, MAX_APARTADO_DAYS } from './types'
import type {
  Apartado, ApartadoAlert, ApartadoStatus, CreateApartadoInput, ApartadoPaymentMethod,
} from './types'

// ─── Crear apartado ───────────────────────────────────────────────────────────

export async function crearApartado(input: CreateApartadoInput): Promise<Apartado | { error: string }> {
  const parsed = z.object({
    customer_name: z.string().trim().max(200).regex(/^[\p{L}\p{M} .’'-]+$/u, 'Ingresá un nombre de cliente válido.').refine((name) => /\p{L}/u.test(name), 'Ingresá el nombre del cliente.'),
    customer_phone: phoneSchema.refine(Boolean, 'Ingresá el teléfono del cliente.'),
    customer_email: z.string().trim().email('Ingresá un correo electrónico válido.').optional(),
    expires_days: z.number().int().min(1).max(MAX_APARTADO_DAYS).default(7),
    total_price: z.number().finite().positive('El total debe ser mayor a cero.'),
    deposit_amount: z.number().finite().positive('El anticipo debe ser mayor a cero.'),
  }).safeParse(input)

  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { error: issue.path[0] === 'expires_days'
      ? `La vigencia debe ser de 1 a ${MAX_APARTADO_DAYS} días enteros.`
      : issue.message }
  }
  const values = parsed.data
  if (values.deposit_amount > values.total_price) return { error: 'El anticipo no puede superar el total.' }

  const { user } = await requireStaffUser('/dashboard')
  const supabase = createAdminClient()

  const items = [
    ...(input.product_id ? [{ id: input.product_id, type: 'product' as const }] : []),
    ...(input.animal_id ? [{ id: input.animal_id, type: 'animal' as const }] : []),
  ]
  try {
    if (!(await areCatalogItemsActive(supabase, items))) {
      return { error: 'El artículo del apartado está desactivado.' }
    }
  } catch {
    return { error: 'No se pudo verificar la disponibilidad del artículo.' }
  }

  const expires_at = new Date(Date.now() + values.expires_days * MS_PER_DAY)

  const { data, error } = await supabase
    .from('apartados')
    .insert([{
      user_id: input.user_id ?? null,
      customer_name: values.customer_name,
      customer_email: values.customer_email ?? null,
      customer_phone: values.customer_phone,
      item_type: input.item_type,
      product_id: input.product_id ?? null,
      animal_id: input.animal_id ?? null,
      quantity: input.quantity ?? 1,
      aquarium_config: input.aquarium_config ?? {},
      total_price: values.total_price,
      deposit_amount: values.deposit_amount,
      status: 'activo',
      expires_at: expires_at.toISOString(),
      created_by: user.id,
      notes: input.notes ?? null,
    }])
    .select()
    .single()

  // El trigger reserve_inventory_for_apartado (AFTER INSERT, con bloqueo de fila)
  // descuenta el inventario de forma atómica y lanza una excepción si no hay
  // stock suficiente, que Supabase devuelve acá como `error`.
  if (error) return { error: /stock|inventario/i.test(error.message)
    ? 'No hay inventario suficiente para el apartado.' : 'No se pudo guardar el apartado.' }

  revalidatePath('/admin')
  return data as Apartado
}

// ─── Cancelar apartado (libera inventario vía trigger) ────────────────────────

export async function cancelarApartado(
  apartadoId: string,
  reason: string,
): Promise<{ error: string | null }> {
  const { user } = await requireStaffUser('/dashboard')
  const supabase = createAdminClient()

  // Verificar que el apartado esté activo
  const { data: apartado, error: fetchError } = await supabase
    .from('apartados')
    .select('id, status')
    .eq('id', apartadoId)
    .single()

  if (fetchError || !apartado) return { error: 'Apartado no encontrado.' }
  if (apartado.status !== 'activo') {
    return { error: `El apartado ya está en estado "${APARTADO_STATUS_LABELS[apartado.status as ApartadoStatus]}".` }
  }

  // El trigger handle_apartado_cancellation en la BD se encarga de:
  // 1. Liberar el inventario
  // 2. Insertar la alerta de 'cancelado'
  const { error } = await supabase
    .from('apartados')
    .update({
      status: 'cancelado',
      cancelled_by: user.id,
      cancelled_at: new Date().toISOString(),
      cancellation_reason: reason,
      updated_at: new Date().toISOString(),
    })
    .eq('id', apartadoId)

  if (error) return { error: error.message }

  revalidatePath('/admin')
  return { error: null }
}

// ─── Registrar pago parcial (abono al anticipo) ────────────────────────────────

export async function registrarPagoApartado(
  apartadoId: string,
  amount: number,
  paymentMethod: ApartadoPaymentMethod,
  receivedBy: string,
  notes?: string,
): Promise<{ error: string | null; balance: number | null; status: ApartadoStatus | null }> {
  const supabase = createAdminClient()

  if (amount <= 0) {
    return { error: 'El monto del abono debe ser mayor a cero.', balance: null, status: null }
  }

  const { data: apartado, error: fetchError } = await supabase
    .from('apartados')
    .select('id, status, total_price, deposit_amount, balance')
    .eq('id', apartadoId)
    .single()

  if (fetchError || !apartado) {
    return { error: 'Apartado no encontrado.', balance: null, status: null }
  }

  if (apartado.status !== 'activo') {
    return {
      error: `El apartado ya está en estado "${APARTADO_STATUS_LABELS[apartado.status as ApartadoStatus]}".`,
      balance: null,
      status: null,
    }
  }

  if (amount > apartado.balance) {
    return { error: 'El abono no puede ser mayor al saldo pendiente.', balance: null, status: null }
  }

  const { error: paymentError } = await supabase.from('apartado_payments').insert({
    apartado_id: apartadoId,
    amount,
    payment_method: paymentMethod,
    received_by: receivedBy,
    notes: notes ?? null,
  })

  if (paymentError) {
    return { error: paymentError.message, balance: null, status: null }
  }

  const newDepositAmount = Number(apartado.deposit_amount) + amount
  const newBalance = Number(apartado.total_price) - newDepositAmount
  const newStatus: ApartadoStatus = newBalance <= 0 ? 'pagado' : 'activo'

  const { error: updateError } = await supabase
    .from('apartados')
    .update({ deposit_amount: newDepositAmount, status: newStatus })
    .eq('id', apartadoId)

  if (updateError) {
    return { error: updateError.message, balance: null, status: null }
  }

  revalidatePath('/admin')
  return { error: null, balance: Math.max(newBalance, 0), status: newStatus }
}

// ─── Confirmar pago completo (activa la creación de production_order) ─────────

export async function confirmarPagoApartado(
  apartadoId: string,
): Promise<{ error: string | null; production_order_id: string | null }> {
  const supabase = createAdminClient()

  // El trigger create_production_from_apartado crea la production_order
  // automáticamente cuando el status cambia a 'pagado' y item_type es pecera_*
  const { data, error } = await supabase
    .from('apartados')
    .update({
      status: 'pagado',
      updated_at: new Date().toISOString(),
    })
    .eq('id', apartadoId)
    .select('production_order_id')
    .single()

  if (error) return { error: error.message, production_order_id: null }

  revalidatePath('/admin')
  return { error: null, production_order_id: data?.production_order_id ?? null }
}

// ─── Listar apartados ─────────────────────────────────────────────────────────

export async function listarApartados(params?: {
  status?: ApartadoStatus
  buscar?: string
}): Promise<Apartado[]> {
  await requireStaffUser('/dashboard')
  const supabase = createAdminClient()

  let query = supabase
    .from('apartados')
    .select('*, product:products(name), animal:animals(name)')
    .order('created_at', { ascending: false })

  if (params?.status) query = query.eq('status', params.status)
  if (params?.buscar) {
    query = query.or(
      `apartado_number.ilike.%${params.buscar}%,customer_name.ilike.%${params.buscar}%,customer_phone.ilike.%${params.buscar}%`,
    )
  }

  const { data, error } = await readAll(query)
  if (error) throw new Error(error.message)
  return data as Apartado[]
}

// ─── Listar alertas pendientes ────────────────────────────────────────────────

export async function listarAlertasPendientes(): Promise<ApartadoAlert[]> {
  await requireStaffUser('/dashboard')
  const supabase = createAdminClient()

  const { data, error } = await readAll(supabase
    .from('apartado_alerts')
    .select('*, apartado:apartados(*)')
    .eq('resolved', false)
    .order('created_at', { ascending: false }))

  if (error) throw new Error(error.message)
  return data as ApartadoAlert[]
}

// ─── Resolver alerta ──────────────────────────────────────────────────────────

export async function resolverAlerta(
  alertId: string,
): Promise<void> {
  const { user } = await requireStaffUser('/dashboard')
  const supabase = createAdminClient()

  const { error } = await supabase
    .from('apartado_alerts')
    .update({
      resolved: true,
      resolved_by: user.id,
      resolved_at: new Date().toISOString(),
    })
    .eq('id', alertId)

  if (error) throw new Error(error.message)
  revalidatePath('/admin')
}

// ─── Disparar generación de alertas manualmente (llamar desde cron) ──────────

export async function generarAlertasVencimiento(): Promise<number> {
  await requireStaffUser('/dashboard')
  const supabase = createAdminClient()
  const { data, error } = await supabase.rpc('generate_apartado_alerts')
  if (error) throw new Error(error.message)
  return data as number
}
