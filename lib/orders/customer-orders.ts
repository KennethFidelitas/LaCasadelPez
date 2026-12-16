import 'server-only'

import { z } from 'zod'

import { createClient } from '@/lib/supabase/server'
import type { CustomerOrder } from './types'

const CUSTOMER_ORDER_SELECT = `
  id,
  order_number,
  status,
  payment_status,
  total,
  notes,
  source,
  created_at,
  updated_at,
  delivered_at,
  order_items(id, name, sku, quantity, unit_price, total)
`

export async function getCustomerOrders(userId: string, limit?: number): Promise<CustomerOrder[]> {
  const supabase = await createClient()
  let query = supabase
    .from('orders')
    .select(CUSTOMER_ORDER_SELECT)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (limit) {
    query = query.limit(limit)
  }

  const { data, error } = await query
  if (error) throw new Error(error.message)

  return withDeposits(userId, (data ?? []) as unknown as CustomerOrder[])
}

export async function getCustomerOrderById(
  userId: string,
  orderId: string,
): Promise<CustomerOrder | null> {
  if (!z.string().uuid().safeParse(orderId).success) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('orders')
    .select(CUSTOMER_ORDER_SELECT)
    .eq('id', orderId)
    .eq('user_id', userId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) return null
  const [order] = await withDeposits(userId, [data as unknown as CustomerOrder])
  return order
}

// Un pedido de pecera a la medida se creó al confirmar su orden de producción.
// Se marca con el anticipo de esa orden, porque el saldo se paga al recibirla.
async function withDeposits(userId: string, orders: CustomerOrder[]): Promise<CustomerOrder[]> {
  if (orders.length === 0) return orders
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('production_orders')
    .select('deposit_paid, config')
    .eq('user_id', userId)
    .not('config->>order_id', 'is', null)
  // Solo cambia el texto del pago; la devolución se bloquea también en el servidor.
  if (error) return orders

  const depositByOrderId = new Map(
    (data ?? []).map((production) => [
      String((production.config as { order_id?: string }).order_id),
      Number(production.deposit_paid ?? 0),
    ]),
  )
  return orders.map((order) => ({ ...order, custom_made: depositByOrderId.has(order.id), deposit_paid: depositByOrderId.get(order.id) ?? null }))
}
