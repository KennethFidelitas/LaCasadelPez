'use server'

import { costaRicaDate, costaRicaDayEnd } from '@/lib/costa-rica-time'
import { readPosSettings } from './settings-store'
import { posTotals } from './settings'
import { activeBorrowers } from '@/lib/customers/credit-access'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { descontarStock, devolverStock, StockInsuficienteError } from '@/lib/inventario/stock-pedidos'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { readAll } from '@/lib/supabase/read-all'
import { areCatalogItemsActive } from '@/lib/catalog/availability'

const posSaleItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  sku: z.string().min(1),
  price: z.number().nonnegative(),
  quantity: z.number().int().positive(),
  stock: z.number().int().nonnegative(),
  category: z.string().min(1),
})

const posSaleSchema = z.object({
  items: z.array(posSaleItemSchema).min(1),
  expectedTotal: z.number().finite().nonnegative(),
  discount: z.number().finite().multipleOf(0.01).nonnegative('El descuento no puede ser negativo.'),
  paymentMethod: z.enum(['Efectivo', 'Tarjeta', 'Credito', 'Crédito', 'Mixto']),
  cashReceived: z.number().finite().nonnegative('El efectivo no puede ser negativo.'),
  cardAmount: z.number().finite().nonnegative('El monto de tarjeta no puede ser negativo.'),
  creditAmount: z.number().finite().nonnegative('El monto de crédito no puede ser negativo.'),
  customerId: z.string().uuid('Seleccioná un cliente válido.').nullish(),
  creditDueDate: z.string().date('Ingresá una fecha de vencimiento válida.').nullish(),
})

type CreditCustomerProfile = {
  id: string
  email: string | null
  first_name: string | null
  last_name: string | null
}

function creditCustomerLabel(profile: CreditCustomerProfile) {
  const fullName = [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim()
  return fullName || profile.email || 'Cliente sin nombre'
}

const PAYMENT_METHOD_MAP = {
  Efectivo: 'efectivo',
  Tarjeta: 'tarjeta',
  Credito: 'credito',
  Crédito: 'credito',
  Mixto: 'mixto',
} as const

const orderStatusSchema = z.enum([
  'pendiente',
  'confirmado',
  'procesando',
  'enviado',
  'entregado',
  'cancelado',
  'reembolsado',
])

const orderStatusLabels: Record<z.infer<typeof orderStatusSchema>, string> = {
  pendiente: 'Pendiente',
  confirmado: 'Confirmado',
  procesando: 'Preparacion',
  enviado: 'Enviado',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
  reembolsado: 'Reembolsado',
}

const CANCELLED_ORDER_MESSAGE = 'Un pedido cancelado no se puede cambiar.'

type PosSupabaseClient = Awaited<ReturnType<typeof createClient>>

async function requirePosStaff(supabase: PosSupabaseClient) {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError) {
    throw new Error(userError.message)
  }

  if (!user) {
    throw new Error('Debes iniciar sesión para realizar esta acción.')
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, role')
    .eq('id', user.id)
    .single()

  if (profileError) {
    throw new Error(profileError.message)
  }

  if (!profile || !['admin', 'employee'].includes(profile.role)) {
    throw new Error('Tu usuario no tiene permisos para administrar pedidos.')
  }

  return { id: user.id, role: profile.role }
}

async function findOpenSession(supabase: PosSupabaseClient, processedBy: string) {

  const { data: existingSession, error: existingSessionError } = await supabase
    .from('pos_sessions')
    .select('id, opening_cash, total_sales, total_transactions')
    .eq('opened_by', processedBy)
    .eq('status', 'open')
    .order('opened_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (existingSessionError) {
    throw new Error(existingSessionError.message)
  }

  return existingSession
}

export async function getPosCashSession() {
  const supabase = await createClient()
  const user = await requirePosStaff(supabase)
  const session = await findOpenSession(supabase, user.id)
  return session ? { openingCash: Number(session.opening_cash) } : null
}

// Clientes a los que se les puede fiar: solo cuentas con rol de cliente,
// igual que en el módulo de Créditos (credits.user_id apunta a profiles).
export async function getPosCreditCustomers() {
  const supabase = await createClient()
  await requirePosStaff(supabase)

  const { data, error } = await readAll(createAdminClient()
    .from('profiles')
    .select('id, email, first_name, last_name')
    .eq('role', 'customer')
    .order('first_name', { ascending: true }))

  if (error) throw new Error(error.message)

  return (await activeBorrowers((data ?? []) as CreditCustomerProfile[])).map((profile) => ({
    id: profile.id,
    label: creditCustomerLabel(profile),
    email: profile.email,
  }))
}

export async function setPosCashSession(input: unknown) {
  const parsed = z.discriminatedUnion('action', [
    z.object({ action: z.literal('open'), amount: z.number().finite().nonnegative() }),
    z.object({ action: z.literal('close'), amount: z.number().finite().nonnegative(), notes: z.string().trim().max(1000) }),
  ]).safeParse(input)
  if (!parsed.success) return { error: 'Ingresá un monto no negativo y una nota de hasta 1000 caracteres.' }
  const payload = parsed.data
  const supabase = await createClient()
  const user = await requirePosStaff(supabase)
  const { settings } = await readPosSettings()
  if (user.role !== 'admin' && !settings.employeeCash) return { error: 'Solo administración puede abrir o cerrar caja.' }
  const session = await findOpenSession(supabase, user.id)

  if (payload.action === 'open') {
    if (session) return { openingCash: Number(session.opening_cash) }
    const { error } = await supabase.from('pos_sessions').insert({
      opened_by: user.id,
      opening_cash: payload.amount,
      status: 'open',
    })
    if (error) throw new Error(error.message)
    return { openingCash: payload.amount }
  }

  if (session) {
    const { error } = await supabase.from('pos_sessions').update({
      status: 'closed',
      closed_by: user.id,
      closed_at: new Date().toISOString(),
      closing_cash: payload.amount,
      notes: payload.notes || null,
    }).eq('id', session.id).eq('status', 'open')
    if (error) throw new Error(error.message)
  }
  return null
}

export async function updateOrderStatus(input: unknown) {
  const payload = z.object({
    orderId: z.string().uuid(),
    status: orderStatusSchema,
  }).parse(input)

  const supabase = await createClient()
  await requirePosStaff(supabase)

  // El pedido de una pecera a la medida sigue el estado de su orden de
  // producción; cambiarlo aquí haría que los dos no coincidan.
  const { data: production, error: productionError } = await supabase
    .from('production_orders')
    .select('order_number')
    .eq('config->>order_id', payload.orderId)
    .limit(1)
    .maybeSingle()

  if (productionError) {
    throw new Error(productionError.message)
  }

  if (production) {
    throw new Error(`Este pedido se maneja desde la orden de producción ${production.order_number}. Cambiá el estado ahí.`)
  }

  const { data: current, error: currentError } = await supabase
    .from('orders')
    .select('status')
    .eq('id', payload.orderId)
    .maybeSingle()

  if (currentError) {
    throw new Error(currentError.message)
  }

  if (!current) {
    throw new Error('No se encontró el pedido.')
  }

  if (current.status === 'cancelado') {
    throw new Error(CANCELLED_ORDER_MESSAGE)
  }

  const cancelling = payload.status === 'cancelado'

  if (cancelling && (current.status === 'entregado' || current.status === 'reembolsado')) {
    throw new Error(
      'Este pedido ya se entregó: el artículo salió de la tienda, así que no se cancela. Manejalo como una devolución.',
    )
  }

  // Las condiciones van en el mismo update: si dos clics llegan a la vez, o el pedido
  // cambió desde que lo leímos, solo uno lo actualiza y el stock se devuelve una vez.
  let update = supabase
    .from('orders')
    .update({
      status: payload.status,
      updated_at: new Date().toISOString(),
    })
    .eq('id', payload.orderId)
    .neq('status', 'cancelado')

  if (cancelling) {
    update = update.not('status', 'in', '(entregado,reembolsado)')
  }

  const { data: order, error } = await update
    .select('id, order_number, status')
    .maybeSingle()

  if (error) {
    throw new Error(error.message)
  }

  if (!order) {
    throw new Error('El pedido cambió mientras lo editabas. Recargá la página y revisá su estado.')
  }

  revalidatePath('/admin')
  revalidatePath('/dashboard')

  if (cancelling) {
    revalidatePath('/tienda', 'layout')
    revalidatePath('/peces', 'layout')
    revalidatePath('/inventario', 'layout')

    try {
      await devolverStock(supabase, order.id)
    } catch (stockError) {
      const detail = stockError instanceof Error ? stockError.message : 'Error desconocido.'
      throw new Error(`El pedido quedó cancelado, pero hubo un problema con el stock. ${detail}`)
    }
  }

  return {
    id: order.id,
    orderNumber: order.order_number,
    status: order.status as z.infer<typeof orderStatusSchema>,
    statusLabel: orderStatusLabels[order.status as z.infer<typeof orderStatusSchema>],
  }
}

export async function createPosSale(input: unknown) {
  const parsed = posSaleSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const payload = parsed.data
  const supabase = await createClient()

  const user = await requirePosStaff(supabase)

  const itemIds = payload.items.map((item) => item.id)
  if (new Set(itemIds).size !== itemIds.length) return { error: 'El carrito contiene productos repetidos.' }
  const subtotal = Math.round(payload.items.reduce((sum, item) => sum + item.price * item.quantity, 0) * 100) / 100
  const discount = payload.discount
  if (discount > subtotal) return { error: 'El descuento no puede superar el subtotal.' }
  const { settings } = await readPosSettings()
  const method = PAYMENT_METHOD_MAP[payload.paymentMethod]
  if (!settings.methods.includes(method)) return { error: 'Esta forma de pago está deshabilitada.' }
  if (user.role !== 'admin') {
    if (discount && !settings.employeeDiscount) return { error: 'No tenés permiso para aplicar descuentos.' }
    if (method === 'credito' && !settings.employeeCredit) return { error: 'No tenés permiso para otorgar créditos.' }
  }
  const { tax, total, limit } = posTotals(subtotal, discount, settings)
  if (discount > limit) return { error: 'El descuento supera el máximo permitido.' }
  if (payload.expectedTotal !== total) return { error: 'Cambió el total. Recargá la página y revisá la venta.' }
  // En una venta a crédito, el efectivo es el adelanto que el cliente paga hoy
  // y el crédito es el resto: se calcula aquí, no se confía en el monto del cliente.
  const cash = method === 'efectivo' || method === 'mixto' || method === 'credito' ? payload.cashReceived : 0
  const card = method === 'tarjeta' || method === 'mixto' ? payload.cardAmount : 0
  const credit = method === 'credito' ? Math.round((total - cash) * 100) / 100 : 0
  if (method === 'credito' && credit <= 0) {
    return { error: 'El adelanto cubre el total de la venta. Registrala como pago en efectivo.' }
  }
  if (Math.round((cash + card + credit) * 100) < Math.round(total * 100)) {
    return { error: 'El monto recibido no cubre el total de la venta.' }
  }
  if (card + credit > total) return { error: 'El monto de tarjeta o crédito no puede superar el total.' }

  if (credit > 0) {
    if (!payload.customerId) return { error: 'Seleccioná el cliente al que se le da el crédito.' }
    if (!payload.creditDueDate) return { error: 'Ingresá la fecha de vencimiento del crédito.' }
    if (payload.creditDueDate < costaRicaDate()) {
      return { error: 'La fecha de vencimiento no puede ser anterior a hoy.' }
    }
  }

  let customer: { id: string; label: string; email: string | null } | null = null
  if (payload.customerId) {
    const { data: profile, error: profileError } = await createAdminClient()
      .from('profiles')
      .select('id, email, first_name, last_name, role')
      .eq('id', payload.customerId)
      .maybeSingle()
    if (profileError) return { error: 'No se pudieron verificar los datos de la venta.' }
    if (!profile || profile.role !== 'customer') {
      return { error: 'El cliente seleccionado no tiene una cuenta de cliente.' }
    }
    if (!(await activeBorrowers([profile])).length) {
      return { error: 'El cliente está suspendido. Seleccioná otro cliente.' }
    }
    customer = { id: profile.id, label: creditCustomerLabel(profile), email: profile.email?.trim() || null }
  }

  const session = await findOpenSession(supabase, user.id)
  if (!session) return { error: 'Debés abrir la caja antes de confirmar una venta.' }

  const items = itemIds.map(id => ({ id, type: 'product' as const }))
  if (!(await areCatalogItemsActive(supabase, items))) {
    return { error: 'Hay productos desactivados en el carrito. Quitalos antes de confirmar la venta.' }
  }

  const { data: inventories, error: inventoryError } = await supabase
    .from('inventory')
    .select('id, product_id, quantity')
    .in('product_id', itemIds)

  if (inventoryError) {
    return { error: 'No se pudieron verificar los datos de la venta.' }
  }

  const inventoryByProductId = new Map<string, Array<{ id: string; quantity: number }>>()

  for (const inventory of inventories ?? []) {
    if (!inventory.product_id) continue
    const current = inventoryByProductId.get(inventory.product_id) ?? []
    current.push({
      id: inventory.id,
      quantity: Number(inventory.quantity ?? 0),
    })
    inventoryByProductId.set(inventory.product_id, current)
  }

  for (const item of payload.items) {
    const inventoryRows = inventoryByProductId.get(item.id) ?? []
    const availableStock = inventoryRows.reduce((sum, inventory) => sum + inventory.quantity, 0)

    if (inventoryRows.length === 0) {
      return { error: `El producto ${item.name} no tiene inventario configurado.` }
    }

    if (availableStock < item.quantity) {
      return { error: `Stock insuficiente para ${item.name}.` }
    }
  }

  const { data: order, error: orderError } = await supabase
    .from('orders')
    .insert({
      user_id: customer?.id ?? null,
      customer_email: customer?.email ?? null,
      status: 'confirmado',
      // Lo fiado queda pendiente hasta que el crédito se salde en Clientes y créditos.
      payment_status: credit > 0 ? 'pendiente' : 'pagado',
      subtotal,
      discount,
      tax,
      shipping_cost: 0,
      credits_applied: 0,
      total,
      notes: 'Venta registrada desde el punto de venta.',
      source: 'pos',
    })
    .select('id, order_number')
    .single()

  if (orderError) {
    throw new Error(orderError.message)
  }

  const orderItems = payload.items.map((item) => ({
    order_id: order.id,
    product_id: item.id,
    animal_id: null,
    name: item.name,
    sku: item.sku,
    quantity: item.quantity,
    unit_price: item.price,
    total: item.price * item.quantity,
  }))

  const { error: orderItemsError } = await supabase.from('order_items').insert(orderItems)

  if (orderItemsError) {
    await supabase.from('orders').delete().eq('id', order.id)
    throw new Error(orderItemsError.message)
  }

  // El stock baja con la venta. Si otra venta se llevó las últimas unidades entre la
  // revisión de arriba y este momento, descontarStock no resta nada y avisa.
  try {
    await descontarStock(supabase, orderItems)
  } catch (stockError) {
    await supabase.from('orders').delete().eq('id', order.id)
    if (stockError instanceof StockInsuficienteError) {
      const item = payload.items.find((current) => current.id === stockError.articuloId)
      return { error: `Stock insuficiente para ${item?.name ?? 'un producto'}.` }
    }
    throw stockError
  }

  // Si algo falla después de restar el stock, se devuelve antes de borrar el pedido.
  const saleOrderId = order.id
  async function removeSaleOrder() {
    try {
      await devolverStock(supabase, saleOrderId)
    } catch (stockError) {
      console.error('No se pudo devolver el stock de una venta incompleta:', stockError)
    }
    await supabase.from('orders').delete().eq('id', saleOrderId)
  }

  // La deuda se registra en el mismo módulo donde se gestionan los abonos.
  let creditId: string | null = null
  if (credit > 0 && customer) {
    const { data: creditRecord, error: creditError } = await createAdminClient()
      .from('credits')
      .insert({
        user_id: customer.id,
        amount: credit,
        balance: credit,
        type: 'issued',
        description: cash > 0
          ? `Venta a crédito en punto de venta, pedido #${order.order_number}. Adelanto en efectivo: ₡${cash.toFixed(2)}.`
          : `Venta a crédito en punto de venta, pedido #${order.order_number}.`,
        order_id: order.id,
        issued_by: user.id,
        expires_at: costaRicaDayEnd(payload.creditDueDate!),
      })
      .select('id')
      .single()

    if (creditError) {
      await removeSaleOrder()
      throw new Error(`No se pudo registrar el crédito del cliente: ${creditError.message}`)
    }
    creditId = creditRecord.id
  }

  const { data: transaction, error: transactionError } = await supabase
    .from('pos_transactions')
    .insert({
      session_id: session.id,
      order_id: order.id,
      customer_id: customer?.id ?? null,
      customer_name: customer?.label ?? 'Cliente de mostrador',
      subtotal,
      discount,
      tax,
      credits_applied: 0,
      total,
      payment_method: method,
      cash_received: cash || null,
      cash_change: cash && !credit ? Math.round((cash + card - total) * 100) / 100 : null,
      card_amount: card || null,
      credit_amount: credit || null,
      items: payload.items.map((item) => ({
        product_id: item.id,
        name: item.name,
        sku: item.sku,
        quantity: item.quantity,
        unit_price: item.price,
        total: item.price * item.quantity,
        category: item.category,
      })),
      status: 'completed',
      processed_by: user.id,
    })
    .select('id, transaction_number')
    .single()

  if (transactionError) {
    if (creditId) await createAdminClient().from('credits').delete().eq('id', creditId)
    await removeSaleOrder()
    throw new Error(transactionError.message)
  }

  const { error: sessionUpdateError } = await supabase
    .from('pos_sessions')
    .update({
      total_sales: Number(session.total_sales ?? 0) + total,
      total_transactions: Number(session.total_transactions ?? 0) + 1,
    })
    .eq('id', session.id)

  if (sessionUpdateError) {
    throw new Error(sessionUpdateError.message)
  }

  return {
    orderId: order.id,
    orderNumber: order.order_number,
    transactionId: transaction.id,
    transactionNumber: transaction.transaction_number,
    customerEmail: customer?.email ?? null,
    customerName: customer?.label ?? null,
    paymentStatus: credit > 0 ? 'pendiente' as const : 'pagado' as const,
    total,
    stockByProduct: Object.fromEntries(payload.items.map((item) => [
      item.id,
      (inventoryByProductId.get(item.id) ?? []).reduce((sum, row) => sum + row.quantity, 0) - item.quantity,
    ])),
  }
}
