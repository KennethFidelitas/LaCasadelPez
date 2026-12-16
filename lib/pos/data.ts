import 'server-only'

import { createClient } from '@supabase/supabase-js'
import { createClient as createServerClient } from '@/lib/supabase/server'
import type { PosCatalogProduct, PosReturnRequest, PosSaleRecord, PosSalesSummary, PosTopProduct } from './types'

export async function getPosCatalog(): Promise<PosCatalogProduct[]> {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )

  const [{ data: products, error: productsError }, { data: inventories, error: inventoriesError }] =
    await Promise.all([
      supabase
        .from('products')
        .select('id, name, sku, price, category:categories(name)')
        .eq('is_active', true)
        .order('name', { ascending: true }),
      supabase
        .from('inventory')
        .select('product_id, quantity')
        .not('product_id', 'is', null),
    ])

  if (productsError) {
    throw new Error(productsError.message)
  }

  if (inventoriesError) {
    throw new Error(inventoriesError.message)
  }

  const stockByProductId = new Map<string, number>()

  for (const inventory of inventories ?? []) {
    if (!inventory.product_id) continue
    stockByProductId.set(
      inventory.product_id,
      (stockByProductId.get(inventory.product_id) ?? 0) + (inventory.quantity ?? 0),
    )
  }

  return (products ?? []).map((product) => ({
    id: product.id,
    name: product.name,
    sku: product.sku ?? 'SIN-SKU',
    price: Number(product.price ?? 0),
    stock: stockByProductId.get(product.id) ?? 0,
    category:
      Array.isArray(product.category) && product.category[0]?.name
        ? product.category[0].name
        : 'General',
  }))
}

function mapOrderChannel(source: string | null | undefined): PosSaleRecord['channel'] {
  if (source === 'pos') return 'POS'
  if (source === 'phone') return 'Telefono'
  return 'Online'
}

function mapOrderStatus(status: string | null | undefined): PosSaleRecord['status'] {
  if (status === 'confirmado') return 'Confirmado'
  if (status === 'procesando' || status === 'en_proceso') return 'Preparacion'
  if (status === 'enviado') return 'Enviado'
  if (status === 'entregado') return 'Entregado'
  if (status === 'cancelado') return 'Cancelado'
  if (status === 'reembolsado') return 'Reembolsado'
  return 'Pendiente'
}

function mapPaymentStatus(status: string | null | undefined): PosSaleRecord['paymentStatus'] {
  if (status === 'pagado') return 'Pagado'
  if (status === 'fallido') return 'Fallido'
  if (status === 'reembolsado') return 'Reembolsado'
  return 'Pendiente'
}

function mapPaymentMethod(method: string | null | undefined): string {
  if (method === 'efectivo') return 'Efectivo'
  if (method === 'tarjeta') return 'Tarjeta'
  if (method === 'mixto') return 'Mixto'
  if (method === 'credito') return 'Credito'
  if (method === 'sinpe') return 'SINPE Móvil'
  if (method === 'transferencia') return 'Transferencia'
  return 'No definido'
}

function isSameLocalDay(dateValue: string): boolean {
  const today = new Date()
  const target = new Date(dateValue)

  return (
    today.getFullYear() === target.getFullYear() &&
    today.getMonth() === target.getMonth() &&
    today.getDate() === target.getDate()
  )
}

const SALE_ORDER_SELECT = 'id, order_number, user_id, customer_email, total, status, payment_status, source, created_at, notes, profile:profiles(email, first_name, last_name)'

export async function getSalesDashboardData(): Promise<{
  sales: PosSaleRecord[]
  summary: PosSalesSummary
  topProducts: PosTopProduct[]
  returnRequests: PosReturnRequest[]
}> {
  const supabase = await createServerClient()

  const [{ data: orders, error: ordersError }, { data: transactions, error: transactionsError }] =
    await Promise.all([
      supabase
        .from('orders')
        .select(SALE_ORDER_SELECT)
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('pos_transactions')
        .select('order_id, customer_name, payment_method, transaction_number')
        .order('created_at', { ascending: false })
        .limit(50),
    ])

  if (ordersError) {
    throw new Error(ordersError.message)
  }

  if (transactionsError) {
    throw new Error(transactionsError.message)
  }

  // Pedidos creados al confirmar una orden de producción (pecera a la medida).
  // Su estado se cambia desde la orden, y cuentan como venta el día en que se
  // entregan, no el día en que se confirmó la orden y se creó el pedido.
  const { data: linkedProduction, error: productionError } = await supabase
    .from('production_orders')
    .select('id, order_number, status, config, delivered_at, updated_at')
    .not('config->>order_id', 'is', null)

  if (productionError) {
    throw new Error(productionError.message)
  }

  const productionByOrderId = new Map(
    (linkedProduction ?? []).map((production) => [
      String((production.config as { order_id?: string }).order_id),
      { id: production.id as string, orderNumber: production.order_number as string },
    ]),
  )
  const deliveredAtByOrderId = new Map(
    (linkedProduction ?? [])
      .filter((production) => production.status === 'entregado')
      .map((production) => [
        String((production.config as { order_id?: string }).order_id),
        (production.delivered_at ?? production.updated_at) as string,
      ]),
  )
  const missingOrderIds = [...deliveredAtByOrderId.keys()].filter((id) => !(orders ?? []).some((order) => order.id === id))
  const { data: deliveredOrders } = missingOrderIds.length
    ? await supabase.from('orders').select(SALE_ORDER_SELECT).in('id', missingOrderIds)
    : { data: [] }
  const allOrders = [...(orders ?? []), ...(deliveredOrders ?? [])]

  // Las ventas online no pasan por caja: el método que eligió el cliente
  // (SINPE o transferencia) queda en su comprobante de pago.
  const { data: proofs, error: proofsError } = allOrders.length
    ? await supabase
        .from('payment_proofs')
        .select('order_id, payment_method, created_at')
        .in('order_id', allOrders.map((order) => order.id))
        .order('created_at', { ascending: false })
    : { data: [], error: null }

  if (proofsError) {
    throw new Error(proofsError.message)
  }

  // Vienen del más nuevo al más viejo: nos quedamos con el primero de cada pedido,
  // así un comprobante reenviado reemplaza al rechazado.
  const proofMethodByOrderId = new Map<string, string>()
  for (const proof of proofs ?? []) {
    if (!proofMethodByOrderId.has(proof.order_id)) {
      proofMethodByOrderId.set(proof.order_id, proof.payment_method)
    }
  }

  const { data: orderItems, error: orderItemsError } = await supabase
    .from('order_items')
    .select('id, order_id, product_id, name, sku, quantity, unit_price, total')

  if (orderItemsError) {
    throw new Error(orderItemsError.message)
  }

  const transactionByOrderId = new Map(
    (transactions ?? [])
      .filter((transaction) => transaction.order_id)
      .map((transaction) => [transaction.order_id as string, transaction]),
  )

  const topProductsMap = new Map<string, PosTopProduct>()
  const itemsByOrderId = new Map<string, PosSaleRecord['items']>()
  for (const item of (orderItems ?? []) as Array<{
    id: string
    order_id: string
    product_id: string | null
    name: string | null
    sku: string | null
    quantity: number | null
    unit_price: number | null
    total: number | null
  }>) {
    const lineItem = {
      id: item.id,
      productId: item.product_id,
      name: item.name ?? 'Producto desconocido',
      sku: item.sku ?? 'SIN-SKU',
      quantity: Number(item.quantity ?? 0),
      unitPrice: Number(item.unit_price ?? 0),
      total: Number(item.total ?? 0),
    }

    itemsByOrderId.set(item.order_id, [
      ...(itemsByOrderId.get(item.order_id) ?? []),
      lineItem,
    ])

    if (!item.product_id) continue

    const current = topProductsMap.get(item.product_id) ?? {
      productId: item.product_id,
      name: item.name ?? 'Producto desconocido',
      sku: item.sku ?? 'SIN-SKU',
      soldQuantity: 0,
      revenue: 0,
    }

    current.soldQuantity += Number(item.quantity ?? 0)
    current.revenue += Number(item.total ?? 0)
    topProductsMap.set(item.product_id, current)
  }

  const topProducts = Array.from(topProductsMap.values())
    .sort((a, b) => b.soldQuantity - a.soldQuantity)
    .slice(0, 8)

  const sales = allOrders.map((order) => {
    const transaction = transactionByOrderId.get(order.id)
    const channel = mapOrderChannel(order.source)
    const profile = Array.isArray(order.profile) ? order.profile[0] : order.profile
    const profileName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ')

    return {
      id: order.id,
      orderNumber: order.order_number,
      customer:
        transaction?.customer_name ||
        profileName ||
        profile?.email ||
        (channel === 'POS'
          ? 'Cliente de mostrador'
          : channel === 'Telefono'
            ? 'Pedido telefónico'
            : 'Cliente tienda en linea'),
      customerEmail: profile?.email?.trim() || order.customer_email?.trim() || null,
      channel,
      total: Number(order.total ?? 0),
      status: mapOrderStatus(order.status),
      rawStatus: (order.status ?? 'pendiente') as PosSaleRecord['rawStatus'],
      paymentStatus: mapPaymentStatus(order.payment_status),
      paymentMethod: mapPaymentMethod(
        transaction?.payment_method ?? proofMethodByOrderId.get(order.id),
      ),
      createdAt: deliveredAtByOrderId.get(order.id) ?? order.created_at,
      transactionNumber: transaction?.transaction_number ?? null,
      items: itemsByOrderId.get(order.id) ?? [],
      productionOrder: productionByOrderId.get(order.id) ?? null,
    } satisfies PosSaleRecord
  }).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))

  const returnRequests = ((orders ?? [])
    .filter(
      (order) =>
        order.status === 'cancelado' ||
        order.status === 'reembolsado' ||
        order.payment_status === 'reembolsado',
    )
    .map((order) => {
      const transaction = transactionByOrderId.get(order.id)
      const channel = mapOrderChannel(order.source)
      const requestStatus: PosReturnRequest['requestStatus'] =
        order.payment_status === 'reembolsado' || order.status === 'reembolsado'
          ? 'Aprobada'
          : 'Pendiente'

      return {
        id: order.id,
        orderId: order.id,
        orderNumber: order.order_number,
        customer:
          transaction?.customer_name ||
          (channel === 'POS'
            ? 'Cliente de mostrador'
            : channel === 'Telefono'
              ? 'Pedido telefónico'
              : 'Cliente tienda en linea'),
        requestedAt: order.created_at,
        requestStatus: requestStatus as PosReturnRequest['requestStatus'],
        paymentStatus: mapPaymentStatus(order.payment_status),
        refundAmount: Number(order.total ?? 0),
        notes: order.notes ?? null,
      }
    })) as PosReturnRequest[]

  const todaysSales = sales.filter(
    // Una venta fiada en caja es una venta del día aunque su pago siga pendiente en Créditos.
    (sale) => isSameLocalDay(sale.createdAt) && sale.status !== 'Cancelado' &&
      (sale.paymentStatus === 'Pagado' || (sale.channel === 'POS' && sale.paymentMethod === 'Credito')),
  )

  const totalSalesToday = todaysSales.reduce((sum, sale) => sum + sale.total, 0)
  const transactionsToday = todaysSales.length
  const posSalesToday = todaysSales.filter((sale) => sale.channel === 'POS').length
  const onlineSalesToday = todaysSales.filter((sale) => sale.channel === 'Online').length
  const pendingOrders = sales.filter((sale) => sale.status === 'Pendiente').length

  return {
    sales,
    summary: {
      totalSalesToday,
      transactionsToday,
      averageTicketToday: transactionsToday > 0 ? totalSalesToday / transactionsToday : 0,
      posSalesToday,
      onlineSalesToday,
      pendingOrders,
    },
    topProducts,
    returnRequests,
  }
}
