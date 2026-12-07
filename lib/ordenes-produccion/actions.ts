'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdminUser, requireStaffUser } from '@/lib/auth/session'
import type { ProductionOrder } from '@/lib/types'
import { ordenProduccionSchema } from './schemas'
import { crearReporteOrdenesProduccion } from './report'

export async function listarOrdenes(params?: {
  status?: string
  payment_status?: string
  buscar?: string
}) {
  await requireStaffUser('/dashboard/ordenes-produccion')
  const supabase = createAdminClient()

  let query = supabase
    .from('production_orders')
    .select('*')
    .order('created_at', { ascending: false })

  if (params?.status) {
    query = query.eq('status', params.status)
  }
  if (params?.payment_status) {
    query = query.eq('payment_status', params.payment_status)
  }
  if (params?.buscar) {
    query = query.or(
      `order_number.ilike.%${params.buscar}%,customer_name.ilike.%${params.buscar}%`,
    )
  }

  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data ?? []
}

export async function obtenerReporteOrdenesProduccion() {
  await requireStaffUser('/dashboard/ordenes-produccion/reporte')
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('production_orders')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message)

  return crearReporteOrdenesProduccion((data ?? []) as ProductionOrder[])
}

export async function obtenerOrden(id: string) {
  await requireStaffUser('/dashboard/ordenes-produccion')
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('production_orders')
    .select('*')
    .eq('id', id)
    .single()
  if (error) throw new Error(error.message)
  return data
}

export async function crearOrden(input: unknown) {
  await requireStaffUser('/dashboard/ordenes-produccion/nueva')
  const values = ordenProduccionSchema.parse(input)
  const supabase = createAdminClient()
  // order_number es auto-generado por trigger
  const { data, error } = await supabase
    .from('production_orders')
    .insert({ ...values, status: 'cotizado' })
    .select()
    .single()
  if (error) throw new Error(error.message)
  revalidatePath('/dashboard/ordenes-produccion')
  return data
}

export async function actualizarOrden(id: string, input: unknown) {
  await requireStaffUser('/dashboard/ordenes-produccion')
  const values = ordenProduccionSchema.parse(input)
  const supabase = createAdminClient()
  const { data: current, error: readError } = await supabase.from('production_orders')
    .select('status').eq('id', id).single()
  if (readError || !current) throw new Error('No se encontró la orden de producción.')
  if (current.status === 'cotizado' && !['cotizado', 'cancelado'].includes(values.status)) {
    throw new Error('Un administrador debe confirmar esta orden tras verificar el pago recibido.')
  }
  const { data, error } = await supabase
    .from('production_orders')
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('status', current.status)
    .select()
    .single()
  if (error) throw new Error(error.message)
  revalidatePath('/dashboard/ordenes-produccion')
  revalidatePath(`/dashboard/ordenes-produccion/${id}`)
  return data
}

export async function confirmarOrdenProduccion(id: string, paymentVerified: boolean) {
  const { user } = await requireAdminUser('/dashboard/ordenes-produccion')
  if (!z.string().uuid().safeParse(id).success || paymentVerified !== true) {
    return { ok: false as const, message: 'Verificá el pago recibido antes de confirmar la orden.' }
  }

  const supabase = createAdminClient()
  const { data: order, error: readError } = await supabase.from('production_orders')
    .select('status, payment_status, deposit_paid, config').eq('id', id).single()
  if (readError || !order || order.status !== 'cotizado') {
    return { ok: false as const, message: 'La orden ya no está sin confirmar. Actualizá la página.' }
  }
  if (order.payment_status !== 'pagado' && !(order.payment_status === 'anticipo' && Number(order.deposit_paid) > 0)) {
    return { ok: false as const, message: 'Primero registrá el pago o el anticipo recibido en la orden.' }
  }

  const confirmedAt = new Date().toISOString()
  const config = order.config && typeof order.config === 'object' && !Array.isArray(order.config) ? order.config : {}
  let update = supabase.from('production_orders')
    .update({
      status: 'confirmado',
      config: { ...config, payment_verification: { admin_id: user.id, verified_at: confirmedAt } },
      updated_at: confirmedAt,
    })
    .eq('id', id)
    .eq('status', 'cotizado')
    .eq('payment_status', order.payment_status)
  if (order.payment_status === 'anticipo') update = update.eq('deposit_paid', order.deposit_paid)
  const { data, error } = await update.select('id').maybeSingle()

  if (error || !data) return { ok: false as const, message: 'No se pudo confirmar la orden. Actualizá la página.' }
  revalidatePath('/dashboard')
  revalidatePath('/dashboard/ordenes-produccion')
  revalidatePath(`/dashboard/ordenes-produccion/${id}`)
  revalidatePath('/dashboard/ordenes-produccion/reporte')
  return { ok: true as const }
}

export async function eliminarOrden(id: string) {
  await requireStaffUser('/dashboard/ordenes-produccion')
  const supabase = createAdminClient()
  const { error } = await supabase
    .from('production_orders')
    .delete()
    .eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/dashboard/ordenes-produccion')
}
