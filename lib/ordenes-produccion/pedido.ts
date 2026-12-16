import 'server-only'

import { formatPrice } from '@/lib/format'
import type { createAdminClient } from '@/lib/supabase/admin'

/**
 * Pedido de la tienda que acompaña a una orden de producción confirmada. Así el
 * cliente la ve en Mis pedidos y, al entregarla, queda registrada como venta. El
 * enlace se guarda en production_orders.config.order_id.
 */

type Admin = ReturnType<typeof createAdminClient>

export const ORDEN_PEDIDO_SELECT =
  'id, order_number, status, total, deposit_paid, user_id, customer_email, width, height, depth, glass_type, config, delivered_at'

export interface OrdenParaPedido {
  id: string
  order_number: string
  status: string
  total: number | string
  deposit_paid: number | string | null
  user_id: string | null
  customer_email: string | null
  width: number | string | null
  height: number | string | null
  depth: number | string | null
  glass_type: string | null
  config: unknown
  delivered_at?: string | null
}

const ESTADO_PEDIDO: Record<string, string> = {
  cotizado: 'pendiente',
  confirmado: 'confirmado',
  en_produccion: 'procesando',
  // Pedidos no tiene "lista para retirar": sigue en preparación hasta entregarla.
  listo: 'procesando',
  entregado: 'entregado',
  cancelado: 'cancelado',
}

export function configDeOrden(config: unknown): Record<string, unknown> {
  return config && typeof config === 'object' && !Array.isArray(config) ? { ...config } as Record<string, unknown> : {}
}

export function pedidoDeOrden(config: unknown): string | null {
  const id = configDeOrden(config).order_id
  return typeof id === 'string' ? id : null
}

function nombreLinea(orden: OrdenParaPedido) {
  const medidas = [orden.width, orden.depth, orden.height].map(Number)
  const partes = ['Pecera a la medida']
  if (medidas.every((medida) => medida > 0)) partes.push(`${medidas.join(' × ')} cm`)
  if (orden.glass_type) partes.push(orden.glass_type)
  return partes.join(', ')
}

function notasPedido(orden: OrdenParaPedido) {
  const total = Number(orden.total)
  const anticipo = Math.min(total, Number(orden.deposit_paid ?? 0))
  const base = `Orden de producción ${orden.order_number}.`
  if (orden.status === 'entregado') return `${base} Pagada completa al entregar.`
  if (orden.status === 'cancelado') return `${base} Cancelada.`
  if (orden.status === 'listo') return `${base} Lista para retirar. Saldo al recibirla: ${formatPrice(total - anticipo)}.`
  return `${base} Anticipo pagado: ${formatPrice(anticipo)}. Saldo al recibirla: ${formatPrice(total - anticipo)}.`
}

/** Datos del pedido según el estado actual de la orden. */
function datosPedido(orden: OrdenParaPedido) {
  const total = Number(orden.total)
  const entregado = orden.status === 'entregado'
  return {
    status: ESTADO_PEDIDO[orden.status] ?? 'pendiente',
    payment_status: entregado ? 'pagado' : 'pendiente',
    // La fecha de entrega es la de la orden, para no cambiarla al volver a guardarla.
    delivered_at: entregado ? (orden.delivered_at ?? new Date().toISOString()) : null,
    subtotal: total,
    total,
    notes: notasPedido(orden),
  }
}

/** Crea el pedido de una orden. Devuelve su id, o null si no se pudo. */
export async function crearPedidoDeOrden(supabase: Admin, orden: OrdenParaPedido): Promise<string | null> {
  const total = Number(orden.total)
  const { data: pedido, error } = await supabase.from('orders')
    .insert({
      ...datosPedido(orden),
      user_id: orden.user_id,
      customer_email: orden.customer_email,
      source: 'online',
    })
    .select('id')
    .single()
  if (error || !pedido) {
    console.error('[crearPedidoDeOrden]', error)
    return null
  }

  const { error: itemError } = await supabase.from('order_items').insert({
    order_id: pedido.id, name: nombreLinea(orden), quantity: 1, unit_price: total, total,
  })
  if (itemError) {
    console.error('[crearPedidoDeOrden] línea', itemError)
    await borrarPedido(supabase, pedido.id)
    return null
  }
  return pedido.id
}

export async function borrarPedido(supabase: Admin, pedidoId: string) {
  await supabase.from('order_items').delete().eq('order_id', pedidoId)
  await supabase.from('orders').delete().eq('id', pedidoId)
}

/** Pone el pedido al día con la orden: estado, monto, notas y, al entregarla, el pago. */
export async function sincronizarPedido(supabase: Admin, orden: OrdenParaPedido): Promise<boolean> {
  const pedidoId = pedidoDeOrden(orden.config)
  if (!pedidoId) return true
  const total = Number(orden.total)

  const [{ error }, { error: itemError }] = await Promise.all([
    supabase.from('orders')
      .update({ ...datosPedido(orden), updated_at: new Date().toISOString() })
      .eq('id', pedidoId),
    supabase.from('order_items')
      .update({ name: nombreLinea(orden), unit_price: total, total })
      .eq('order_id', pedidoId),
  ])
  if (error || itemError) console.error('[sincronizarPedido]', error ?? itemError)
  return !error && !itemError
}
