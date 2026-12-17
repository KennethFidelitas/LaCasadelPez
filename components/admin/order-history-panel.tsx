'use client'

import { usePagination } from '@/components/admin/use-pagination'
import { normalizeText } from '@/lib/aquarium-data'
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { Printer } from 'lucide-react'
import { toast } from 'sonner'
import { updateOrderStatus } from '@/lib/pos/actions'
import type { PosSaleRecord, PosSalesSummary } from '@/lib/pos/types'
import { formatDateTime, formatPrice } from '@/lib/format'
import { Badge } from '@/components/ui/display/badge'
import { Button } from '@/components/ui/actions/button'
import { Input } from '@/components/ui/forms/input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/display/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/display/table'

const orderStatusOptions = [
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'confirmado', label: 'Confirmado' },
  { value: 'procesando', label: 'En preparación' },
  { value: 'enviado', label: 'Enviado' },
  { value: 'entregado', label: 'Entregado' },
  { value: 'cancelado', label: 'Cancelado' },
  { value: 'reembolsado', label: 'Reembolsado' },
] as const

type OrderStatusValue = typeof orderStatusOptions[number]['value']

interface OrderHistoryPanelProps {
  orders: PosSaleRecord[]
  salesError?: string | null
  summary: PosSalesSummary
  onOrderUpdated: (orderId: string, status: OrderStatusValue, statusLabel: PosSaleRecord['status']) => void
}

export function OrderHistoryPanel({
  orders,
  salesError = null,
  summary,
  onOrderUpdated,
}: OrderHistoryPanelProps) {
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null)
  const [, startTransition] = useTransition()
  const [search, setSearch] = useState('')
  const customerQuery = normalizeText(search).replace(/\s+/g, ' ')
  const query = search.trim().replace(/^(#|tx\s+)/i, '').toLowerCase()
  const matchingOrders = orders.filter((order) =>
    normalizeText(order.customer).replace(/\s+/g, ' ').includes(customerQuery) ||
    [order.orderNumber, order.transactionNumber].some((number) =>
      number?.toLowerCase().includes(query),
    ),
  )

  function handleOrderStatusChange(order: PosSaleRecord, status: OrderStatusValue) {
    if (order.rawStatus === status) return

    setUpdatingOrderId(order.id)

    startTransition(() => {
      void (async () => {
        try {
          const updated = await updateOrderStatus({
            orderId: order.id,
            status,
          })

          onOrderUpdated(order.id, updated.status, updated.statusLabel as PosSaleRecord['status'])

          if (order.customerEmail) {
            const response = await fetch('/api/send-email', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                to: order.customerEmail,
                subject: `Actualización de tu pedido ${order.orderNumber}`,
                body: `Hola ${order.customer}, tu pedido ${order.orderNumber} ahora está en estado: ${updated.statusLabel}.`,
              }),
            })

            if (!response.ok) {
              toast.warning(`Pedido ${order.orderNumber} actualizado, pero no se pudo notificar al cliente.`)
              return
            }

            toast.success(`Pedido ${order.orderNumber} actualizado y cliente notificado.`)
          } else {
            toast.success(`Pedido ${order.orderNumber} actualizado. No hay correo registrado para notificar.`)
          }
        } catch (error) {
          toast.error(error instanceof Error ? error.message : 'No se pudo actualizar el estado del pedido')
        } finally {
          setUpdatingOrderId(null)
        }
      })()
    })
  }

  const history = usePagination(matchingOrders, search)
  return (
    <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
      <Card className="rounded-lg">
        <CardHeader>
          <CardTitle>Historial de ventas</CardTitle>
          <CardDescription>Transacciones reales registradas en el sistema por canal y fecha.</CardDescription>
        </CardHeader>
        <CardContent>
          <Input
            type="search"
            aria-label="Buscar por cliente, pedido o transacción"
            placeholder="Buscar por cliente, pedido o transacción"
            className="mb-4"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {salesError && (
            <div className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
              No se pudo cargar el historial de ventas. Detalle: {salesError}
            </div>
          )}
          {history.top}
          {orders.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
              Aún no hay ventas registradas para mostrar.
            </div>
          ) : matchingOrders.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
              No hay ventas que coincidan con la búsqueda.
            </div>
          ) : (
            <Table className="admin-list">
              <TableHeader>
                <TableRow>
                  <TableHead>Pedido</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Canal</TableHead>
                  <TableHead>Pago</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead className="text-right">Imprimir</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.rows.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell data-label="Pedido">
                      <div className="font-medium">{order.orderNumber}</div>
                      <div className="text-xs text-muted-foreground">
                        {order.transactionNumber ? `Tx ${order.transactionNumber}` : 'Sin transacción POS'}
                      </div>
                    </TableCell>
                    <TableCell data-label="Cliente">
                      <div>{order.customer}</div>
                      <div className="text-xs text-muted-foreground">
                        {order.customerEmail ?? 'Sin correo para notificar'}
                      </div>
                    </TableCell>
                    <TableCell data-label="Canal">{order.channel}</TableCell>
                    <TableCell data-label="Pago">{order.paymentMethod}</TableCell>
                    <TableCell data-label="Total">{formatPrice(order.total)}</TableCell>
                    <TableCell data-label="Estado">
                      <div className="flex min-w-40 flex-col gap-2">
                        <Badge
                          variant={
                            order.status === 'Cancelado' || order.status === 'Reembolsado'
                              ? 'destructive'
                              : order.status === 'Pendiente'
                                ? 'outline'
                                : 'default'
                          }
                        >
                          {order.status}
                        </Badge>
                        <span className="text-xs text-muted-foreground">{order.paymentStatus}</span>
                        {order.productionOrder ? (
                          <span className="text-xs text-muted-foreground">
                            Se maneja desde la orden{' '}
                            <Link
                              href={`/dashboard/ordenes-produccion/${order.productionOrder.id}`}
                              className="font-medium text-primary underline underline-offset-2"
                            >
                              {order.productionOrder.orderNumber}
                            </Link>
                          </span>
                        ) : order.rawStatus === 'cancelado' ? (
                          <span className="text-xs text-muted-foreground">Pedido cancelado</span>
                        ) : (
                          <select
                            value={order.rawStatus}
                            disabled={updatingOrderId === order.id}
                            onChange={(event) =>
                              handleOrderStatusChange(order, event.target.value as OrderStatusValue)
                            }
                            className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground disabled:cursor-not-allowed disabled:opacity-60"
                            aria-label={`Actualizar estado del pedido ${order.orderNumber}`}
                          >
                            {orderStatusOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </TableCell>
                    <TableCell data-label="Fecha">{formatDateTime(order.createdAt)}</TableCell>
                    <TableCell data-label="Imprimir" className="text-right">
                      <Button variant="ghost" size="icon-sm" asChild title="Imprimir orden de pedido">
                        <Link href={`/admin/pedidos/${order.id}/imprimir`} target="_blank">
                          <Printer className="h-4 w-4" />
                          <span className="sr-only">Imprimir orden</span>
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {history.controls}
        </CardContent>
      </Card>

      <Card className="rounded-lg">
        <CardHeader>
          <CardTitle>Análisis rápido</CardTitle>
          <CardDescription>Resumen inmediato para revisar transacciones y comportamiento del día.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <OrderInsight
            title={`Ticket promedio hoy: ${formatPrice(summary.averageTicketToday)}`}
            detail="Promedio calculado sobre las transacciones pagadas del día."
          />
          <OrderInsight
            title={`Ventas POS hoy: ${summary.posSalesToday}`}
            detail="Mide la actividad de mostrador frente al resto de canales."
          />
          <OrderInsight
            title={`Ventas online hoy: ${summary.onlineSalesToday}`}
            detail="Sirve para comparar el aporte del e-commerce en tiempo real."
          />
          <OrderInsight
            title={`Pendientes por revisar: ${summary.pendingOrders}`}
            detail="Pedidos que todavía no están resueltos o entregados."
          />
        </CardContent>
      </Card>
    </div>
  )
}

function OrderInsight({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="rounded-lg border p-4">
      <p className="font-medium text-foreground">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
    </div>
  )
}
