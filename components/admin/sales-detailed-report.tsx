'use client'

import { costaRicaDate, costaRicaDayStart } from '@/lib/costa-rica-time'
import { usePagination } from '@/components/admin/use-pagination'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Download, FileDown, FileText, Printer, Search } from 'lucide-react'
import { Badge } from '@/components/ui/display/badge'
import { Button } from '@/components/ui/actions/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/display/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/display/table'
import { Input } from '@/components/ui/forms/input'
import { Label } from '@/components/ui/forms/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/forms/select'
import { formatDateTime, formatPrice } from '@/lib/format'
import type { PosSaleRecord } from '@/lib/pos/types'

type FilterValue = 'all'
type ChannelFilter = PosSaleRecord['channel'] | FilterValue
type StatusFilter = PosSaleRecord['status'] | FilterValue
type PaymentStatusFilter = PosSaleRecord['paymentStatus'] | FilterValue

interface SalesDetailedReportProps {
  sales: PosSaleRecord[]
}

export function SalesDetailedReport({ sales }: SalesDetailedReportProps) {
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [channel, setChannel] = useState<ChannelFilter>('all')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatusFilter>('all')
  const [paymentMethod, setPaymentMethod] = useState<FilterValue | string>('all')
  const [query, setQuery] = useState('')
  const [generatedAt, setGeneratedAt] = useState<string | null>(null)
  const invalidRange = Boolean(startDate && endDate && startDate > endDate)

  const paymentMethods = useMemo(
    () => Array.from(new Set(sales.map((sale) => sale.paymentMethod).filter(Boolean))).sort(),
    [sales],
  )

  const filteredSales = useMemo(() => {
    if (invalidRange) return []
    const start = startDate ? costaRicaDayStart(startDate) : null
    const end = endDate ? costaRicaDayStart(endDate, 1) : null
    const normalizedQuery = query.trim().toLowerCase()

    return sales.filter((sale) => {
      const createdAt = new Date(sale.createdAt)
      if (start && createdAt < start) return false
      if (end && createdAt >= end) return false
      if (channel !== 'all' && sale.channel !== channel) return false
      if (status !== 'all' && sale.status !== status) return false
      if (paymentStatus !== 'all' && sale.paymentStatus !== paymentStatus) return false
      if (paymentMethod !== 'all' && sale.paymentMethod !== paymentMethod) return false
      if (!normalizedQuery) return true

      const searchable = [
        sale.orderNumber,
        sale.customer,
        sale.transactionNumber ?? '',
        ...(sale.items ?? []).flatMap((item) => [item.name, item.sku]),
      ].join(' ').toLowerCase()

      return searchable.includes(normalizedQuery)
    })
  }, [channel, endDate, invalidRange, paymentMethod, paymentStatus, query, sales, startDate, status])

  const totals = useMemo(() => {
    const paidSales = filteredSales.filter(
      (sale) => sale.paymentStatus === 'Pagado' && sale.status !== 'Cancelado',
    )
    const pendingPaymentSales = filteredSales.filter(
      (sale) => sale.paymentStatus === 'Pendiente' && sale.status !== 'Cancelado',
    )
    const grossSales = filteredSales.reduce((sum, sale) => sum + sale.total, 0)
    const confirmedSales = paidSales.reduce((sum, sale) => sum + sale.total, 0)
    const pendingPaymentAmount = pendingPaymentSales.reduce((sum, sale) => sum + sale.total, 0)
    const itemCount = filteredSales.reduce(
      (sum, sale) => sum + (sale.items ?? []).reduce((itemSum, item) => itemSum + item.quantity, 0),
      0,
    )

    return {
      grossSales,
      confirmedSales,
      pendingPaymentAmount,
      transactions: filteredSales.length,
      paidTransactions: paidSales.length,
      averageTicket: paidSales.length > 0 ? confirmedSales / paidSales.length : 0,
      itemCount,
    }
  }, [filteredSales])

  const commercialBreakdown = useMemo(() => {
    const channelTotals = new Map<string, { count: number; total: number }>()
    const paymentMethodTotals = new Map<string, { count: number; total: number }>()
    const productTotals = new Map<string, { name: string; sku: string | null; quantity: number; total: number }>()

    filteredSales.forEach((sale) => {
      const channelCurrent = channelTotals.get(sale.channel) ?? { count: 0, total: 0 }
      channelTotals.set(sale.channel, {
        count: channelCurrent.count + 1,
        total: channelCurrent.total + sale.total,
      })

      const method = sale.paymentMethod || 'No definido'
      const methodCurrent = paymentMethodTotals.get(method) ?? { count: 0, total: 0 }
      paymentMethodTotals.set(method, {
        count: methodCurrent.count + 1,
        total: methodCurrent.total + sale.total,
      })

      const saleItems = sale.items ?? []
      saleItems.forEach((item) => {
        const key = item.sku || item.name
        const current = productTotals.get(key) ?? {
          name: item.name,
          sku: item.sku,
          quantity: 0,
          total: 0,
        }

        productTotals.set(key, {
          ...current,
          quantity: current.quantity + item.quantity,
          total: current.total + item.total,
        })
      })
    })

    return {
      channels: Array.from(channelTotals.entries())
        .map(([label, value]) => ({ label, ...value }))
        .sort((a, b) => b.total - a.total),
      paymentMethods: Array.from(paymentMethodTotals.entries())
        .map(([label, value]) => ({ label, ...value }))
        .sort((a, b) => b.total - a.total),
      topProducts: Array.from(productTotals.values())
        .sort((a, b) => b.total - a.total)
        .slice(0, 5),
    }
  }, [filteredSales])

  function handleExportCsv() {
    const rows = [
      ['Pedido', 'Fecha', 'Cliente', 'Canal', 'Estado', 'Pago', 'Método', 'Producto', 'SKU', 'Cantidad', 'Precio unitario', 'Total línea', 'Total venta'],
      ...filteredSales.flatMap((sale) => {
        const items = sale.items ?? []
        if (items.length === 0) {
          return [[
            sale.orderNumber,
            formatDateTime(sale.createdAt),
            sale.customer,
            sale.channel,
            sale.status,
            sale.paymentStatus,
            sale.paymentMethod,
            'Sin detalle',
            '',
            '0',
            '0',
            '0',
            String(sale.total),
          ]]
        }

        return items.map((item) => [
          sale.orderNumber,
          formatDateTime(sale.createdAt),
          sale.customer,
          sale.channel,
          sale.status,
          sale.paymentStatus,
          sale.paymentMethod,
          item.name,
          item.sku,
          String(item.quantity),
          String(item.unitPrice),
          String(item.total),
          String(sale.total),
        ])
      }),
    ]

    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `reporte-ventas-${costaRicaDate()}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }


  function handleExportPdf() {
    // RF: Exportar reporte a PDF — usamos una ventana de impresión dedicada
    // con CSS @media print que oculta filtros y controles.
    const generatedDateStr = formatDateTime(new Date())
    const rows = filteredSales.map((sale) => `
      <tr>
        <td>${sale.orderNumber}</td>
        <td>${formatDateTime(sale.createdAt)}</td>
        <td>${sale.customer ?? '—'}</td>
        <td>${sale.channel}</td>
        <td>${sale.status}</td>
        <td>${sale.paymentStatus}</td>
        <td>${sale.paymentMethod ?? '—'}</td>
        <td style="text-align:right;font-family:monospace">${new Intl.NumberFormat('es-CR',{style:'currency',currency:'CRC'}).format(sale.total)}</td>
      </tr>
    `).join('')

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Reporte de Ventas — La Casa del Pez</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 11px; color: #111; padding: 20px; }
    h1 { font-size: 16px; margin-bottom: 2px; }
    .subtitle { color: #666; font-size: 11px; margin-bottom: 12px; }
    .metrics { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; }
    .metric { border: 1px solid #ddd; border-radius: 4px; padding: 8px; }
    .metric .label { font-size: 10px; color: #666; margin-bottom: 2px; }
    .metric .value { font-size: 13px; font-weight: bold; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th { background: #f3f4f6; text-align: left; padding: 6px 8px; font-size: 10px; border-bottom: 2px solid #ddd; }
    td { padding: 5px 8px; border-bottom: 1px solid #eee; vertical-align: top; }
    tr:nth-child(even) td { background: #fafafa; }
    .footer { margin-top: 16px; font-size: 10px; color: #888; text-align: center; }
    @media print {
      body { padding: 0; }
      @page { margin: 15mm; }
    }
  </style>
</head>
<body>
  <h1>La Casa del Pez — Reporte de Ventas</h1>
  <p class="subtitle">Generado el ${generatedDateStr}</p>
  <div class="metrics">
    <div class="metric"><div class="label">Ventas brutas</div><div class="value">${new Intl.NumberFormat('es-CR',{style:'currency',currency:'CRC'}).format(totals.grossSales)}</div></div>
    <div class="metric"><div class="label">Ventas pagadas</div><div class="value">${new Intl.NumberFormat('es-CR',{style:'currency',currency:'CRC'}).format(totals.confirmedSales)}</div></div>
    <div class="metric"><div class="label">Transacciones</div><div class="value">${totals.transactions}</div></div>
    <div class="metric"><div class="label">Ticket promedio</div><div class="value">${new Intl.NumberFormat('es-CR',{style:'currency',currency:'CRC'}).format(totals.averageTicket)}</div></div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Pedido</th><th>Fecha</th><th>Cliente</th><th>Canal</th>
        <th>Estado</th><th>Pago</th><th>Método</th><th>Total</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <p class="footer">La Casa del Pez · ${filteredSales.length} registro(s) · ${generatedDateStr}</p>
</body>
</html>`

    const win = window.open('', '_blank', 'width=900,height=700')
    if (!win) return
    win.document.write(html)
    win.document.close()
    win.focus()
    // Pequeño delay para que el navegador renderice antes de imprimir
    setTimeout(() => {
      win.print()
      win.close()
    }, 400)
  }

  const results = usePagination(filteredSales, JSON.stringify([startDate, endDate, channel, status, paymentStatus, paymentMethod, query]))
  return (
    <section className="grid gap-6">
      <Card className="rounded-lg">
  <CardHeader>
    <CardTitle>Reporte detallado de ventas</CardTitle>
    <CardDescription>Filtra, revisa líneas de venta y exporta el desempeño comercial por periodo.</CardDescription>
  </CardHeader>
  <CardContent className="grid gap-4">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <ReportMetric label="Ventas brutas" value={formatPrice(totals.grossSales)} />
      <ReportMetric label="Ventas pagadas" value={formatPrice(totals.confirmedSales)} />
      <ReportMetric label="Transacciones" value={String(totals.transactions)} />
      <ReportMetric label="Ticket promedio" value={formatPrice(totals.averageTicket)} />
      <ReportMetric label="Unidades vendidas" value={String(totals.itemCount)} />
      <ReportMetric label="Operaciones pagadas" value={String(totals.paidTransactions)} />
      <ReportMetric label="Pendiente de cobro" value={formatPrice(totals.pendingPaymentAmount)} />
      <ReportMetric
        label="Canal principal"
        value={commercialBreakdown.channels[0]?.label ?? 'Sin ventas'}
      />
    </div>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <FilterField label="Desde">
        <Input type="date" value={startDate} aria-invalid={invalidRange} onChange={(event) => setStartDate(event.target.value)} />
      </FilterField>
      <FilterField label="Hasta">
        <Input type="date" value={endDate} aria-invalid={invalidRange} onChange={(event) => setEndDate(event.target.value)} />
      </FilterField>
      {invalidRange && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2 xl:col-span-4">
          La fecha inicial debe ser anterior o igual a la fecha final.
        </p>
      )}
      <FilterField label="Canal">
        <Select value={channel} onValueChange={(value) => setChannel(value as ChannelFilter)}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="POS">POS</SelectItem>
            <SelectItem value="Online">Online</SelectItem>
            <SelectItem value="Telefono">Telefono</SelectItem>
          </SelectContent>
        </Select>
      </FilterField>
      <FilterField label="Estado">
        <Select value={status} onValueChange={(value) => setStatus(value as StatusFilter)}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="Pendiente">Pendiente</SelectItem>
            <SelectItem value="Confirmado">Confirmado</SelectItem>
            <SelectItem value="Preparacion">Preparacion</SelectItem>
            <SelectItem value="Enviado">Enviado</SelectItem>
            <SelectItem value="Entregado">Entregado</SelectItem>
            <SelectItem value="Cancelado">Cancelado</SelectItem>
            <SelectItem value="Reembolsado">Reembolsado</SelectItem>
          </SelectContent>
        </Select>
      </FilterField>
      <FilterField label="Pago">
        <Select value={paymentStatus} onValueChange={(value) => setPaymentStatus(value as PaymentStatusFilter)}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="Pendiente">Pendiente</SelectItem>
            <SelectItem value="Pagado">Pagado</SelectItem>
            <SelectItem value="Fallido">Fallido</SelectItem>
            <SelectItem value="Reembolsado">Reembolsado</SelectItem>
          </SelectContent>
        </Select>
      </FilterField>
      <FilterField label="Método">
        <Select value={paymentMethod} onValueChange={setPaymentMethod}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            {paymentMethods.map((method) => (
              <SelectItem key={method} value={method}>{method}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterField>
      <FilterField label="Buscar">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="pl-8"
            placeholder="Pedido, cliente o producto"
          />
        </div>
      </FilterField>

      <div className="grid grid-cols-2 gap-2 sm:col-span-2 sm:grid-cols-4 xl:col-span-4">
        <Button type="button" className="w-full" disabled={invalidRange} onClick={() => setGeneratedAt(new Date().toISOString())}>
          <FileText className="mr-2 h-4 w-4" />
          Generar
        </Button>
        <Button type="button" variant="outline" className="w-full" onClick={handleExportCsv} disabled={filteredSales.length === 0}>
          <Download className="mr-2 h-4 w-4" />
          Exportar
        </Button>
        <Button type="button" variant="outline" className="w-full" onClick={handleExportPdf} disabled={filteredSales.length === 0}>
          <FileDown className="mr-2 h-4 w-4" />
          PDF
        </Button>
        <Button type="button" variant="outline" className="w-full" onClick={() => window.print()} disabled={filteredSales.length === 0}>
          <Printer className="mr-2 h-4 w-4" />
          Imprimir
        </Button>
      </div>
    </div>
  </CardContent>
</Card>

      <Card className="rounded-lg">
        <CardHeader>
          <CardTitle>Detalle de ventas</CardTitle>
          <CardDescription>
            {totals.itemCount} unidades incluidas en el periodo seleccionado.
            {generatedAt ? ` Generado el ${formatDateTime(generatedAt)}.` : ''}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {results.top}
          {filteredSales.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
              No hay ventas que coincidan con los filtros seleccionados.
            </div>
          ) : (
            <Table className="admin-list">
              <TableHeader>
                <TableRow>
                  <TableHead>Venta</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Canal</TableHead>
                  <TableHead>Pago</TableHead>
                  <TableHead>Productos</TableHead>
                  <TableHead>Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.rows.map((sale) => (
                  <TableRow key={sale.id}>
                    <TableCell data-label="Venta" className="align-top">
                      <div className="font-medium">{sale.orderNumber}</div>
                      <div className="text-xs text-muted-foreground">{formatDateTime(sale.createdAt)}</div>
                      <div className="text-xs text-muted-foreground">{sale.transactionNumber ? `Tx ${sale.transactionNumber}` : 'Sin transacción POS'}</div>
                    </TableCell>
                    <TableCell data-label="Cliente" className="align-top">{sale.customer}</TableCell>
                    <TableCell data-label="Canal" className="align-top">{sale.channel}</TableCell>
                    <TableCell data-label="Pago" className="align-top">
                      <div className="flex flex-col gap-1">
                        <Badge variant={sale.paymentStatus === 'Pagado' ? 'default' : 'outline'}>{sale.paymentStatus}</Badge>
                        <span className="text-xs text-muted-foreground">{sale.paymentMethod}</span>
                        <span className="text-xs text-muted-foreground">{sale.status}</span>
                      </div>
                    </TableCell>
                    <TableCell data-label="Productos" className="min-w-[280px] align-top">
                      <div className="grid gap-2">
                        {(sale.items ?? []).length === 0 ? (
                          <span className="text-xs text-muted-foreground">Sin detalle de productos.</span>
                        ) : (
                          (sale.items ?? []).map((item) => (
                            <div key={item.id} className="rounded-md bg-secondary/60 p-2">
                              <div className="flex items-center justify-between gap-3">
                                <span className="text-sm font-medium text-foreground">{item.name}</span>
                                <span className="font-mono text-xs text-muted-foreground">x{item.quantity}</span>
                              </div>
                              <div className="mt-1 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                                <span>{item.sku}</span>
                                <span>{formatPrice(item.total)}</span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </TableCell>
                    <TableCell data-label="Total" className="align-top font-mono font-semibold">{formatPrice(sale.total)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {results.controls}
        </CardContent>
      </Card>

      <section className="grid gap-6 xl:grid-cols-3">
        <ReportBreakdownCard
          title="Ventas por canal"
          emptyMessage="No hay canales para el filtro actual."
          rows={commercialBreakdown.channels.map((row) => ({
            label: row.label,
            detail: `${row.count} venta(s)`,
            value: formatPrice(row.total),
          }))}
        />
        <ReportBreakdownCard
          title="Métodos de pago"
          emptyMessage="No hay métodos para el filtro actual."
          rows={commercialBreakdown.paymentMethods.map((row) => ({
            label: row.label,
            detail: `${row.count} operación(es)`,
            value: formatPrice(row.total),
          }))}
        />
        <ReportBreakdownCard
          title="Top productos"
          emptyMessage="No hay productos en el filtro actual."
          rows={commercialBreakdown.topProducts.map((row) => ({
            label: row.name,
            detail: `${row.sku ?? 'SIN-SKU'} · ${row.quantity} unidad(es)`,
            value: formatPrice(row.total),
          }))}
        />
      </section>
    </section>
  )
}

function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  )
}

function ReportMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-background p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-mono text-lg font-semibold text-foreground">{value}</p>
    </div>
  )
}

function ReportBreakdownCard({
  title,
  rows,
  emptyMessage,
}: {
  title: string
  rows: Array<{ label: string; detail: string; value: string }>
  emptyMessage: string
}) {
  return (
    <Card className="rounded-lg">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyMessage}</p>
        ) : (
          rows.map((row) => (
            <div key={`${row.label}-${row.detail}`} className="rounded-lg border p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-foreground">{row.label}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{row.detail}</p>
                </div>
                <p className="font-mono text-sm font-semibold">{row.value}</p>
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  )
}
