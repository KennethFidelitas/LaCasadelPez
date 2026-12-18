'use client'

import { costaRicaDate } from '@/lib/costa-rica-time'
import { readAll } from '@/lib/supabase/read-all'
import { usePagination } from '@/components/admin/use-pagination'
import { useCallback, useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import {
  Activity,
  Bell,
  Boxes,
  CalendarClock,
  CheckCircle,
  ChevronRight,
  CreditCard,
  Factory,
  FileText,
  LayoutDashboard,
  Minus,
  Pencil,
  Plus,
  Printer,
  Repeat,
  Search,
  Settings2,
  ShoppingCart,
  Store,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react'
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { CreditManagement } from '@/components/admin/credit-management'
import { CustomerPicker } from '@/components/admin/customer-picker'
import type { CreditCustomerOption } from '@/lib/credits/types'
import { CustomerContactControls } from '@/components/admin/customer-contact-controls'
import { GestionApartados } from '@/components/admin/GestionApartados'
import { DialogoAjusteStock } from '@/components/inventario/dialogo-ajuste-stock'
import { DialogoSelectorTipoAlta } from '@/components/inventario/dialogo-selector-tipo-alta'
import { PaymentProofValidator } from '@/components/admin/PaymentProofValidator'
import { OrderHistoryPanel } from '@/components/admin/order-history-panel'
import { SalesDetailedReport } from '@/components/admin/sales-detailed-report'
import { Button } from '@/components/ui/actions/button'
import { Badge } from '@/components/ui/display/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/display/card'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/overlays/dialog'
import { Progress } from '@/components/ui/display/progress'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/display/table'
import { Input } from '@/components/ui/forms/input'
import { Label } from '@/components/ui/forms/label'
import { Textarea } from '@/components/ui/forms/textarea'
import { Switch } from '@/components/ui/forms/switch'
import { cambiarEstadoArticulo } from '@/lib/inventario/actions'
import { createCustomerContact } from '@/lib/customers/actions'
import type { CustomerContactRecord } from '@/lib/customers/types'
import { crearApartado } from '@/lib/apartados/actions'
import { DashboardAlertConfig } from '@/components/admin/DashboardAlertConfig'
import {
  type AlertConfig,
  type AlertKey,
  DEFAULT_ALERT_CONFIGS,
} from '@/lib/dashboard-alerts-config'
import { loadAlertConfig } from '@/lib/dashboard-alerts-actions'
import { formatDateTime, formatPrice } from '@/lib/format'
import { withInventoryStock } from '@/lib/catalog/inventory'
import { PosSettingsForm } from '@/components/admin/pos-settings'
import { defaults, methods, posTotals, type PosSettings } from '@/lib/pos/settings'
import { loadPosSettings } from '@/lib/pos/settings-actions'
import { createPosSale, getPosCashSession, getPosCreditCustomers, setPosCashSession } from '@/lib/pos/actions'
import type { PosCatalogProduct, PosReturnRequest, PosSaleRecord, PosSalesSummary, PosTopProduct } from '@/lib/pos/types'
import type { ReporteOrdenesProduccion } from '@/lib/ordenes-produccion/report'
import { updateReturnRequestStatus as saveReturnRequestStatus } from '@/lib/returns/actions'

type ModuleKey =
  | 'overview'
  | 'pos'
  | 'apartados'
  | 'inventory'
  | 'orders'
  | 'production'
  | 'customers'
  | 'credits'
  | 'reports'
  | 'returns'
  | 'settings'

type PosProduct = PosCatalogProduct

type CartItem = PosProduct & {
  quantity: number
}

type InventoryItem = {
  id: string
  type: 'animal' | 'product'
  name: string
  sku: string
  category: string
  stock: number
  min: number
  location: string
  cost: number
  active: boolean
}

type ProductionItem = {
  id: string
  client: string
  model: string
  progress: number
  stage: 'Cotizacion' | 'Corte' | 'Pegado' | 'Acabados' | 'Entrega'
}

const modules = [
  { key: 'overview', label: 'Resumen', icon: LayoutDashboard },
  { key: 'pos', label: 'Punto de venta', icon: CreditCard },
  { key: 'apartados', label: 'Apartados', icon: CalendarClock },
  { key: 'inventory', label: 'Inventario', icon: Boxes },
  { key: 'orders', label: 'Pedidos', icon: ShoppingCart },
  { key: 'production', label: 'Producción', icon: Factory },
  { key: 'customers', label: 'Clientes', icon: Users },
  { key: 'credits', label: 'Créditos', icon: Wallet },
  { key: 'reports', label: 'Reportes', icon: FileText },
  { key: 'returns', label: 'Devoluciones', icon: Repeat },
  { key: 'settings', label: 'Configuración', icon: Settings2 },
] as const satisfies ReadonlyArray<{
  key: ModuleKey
  label: string
  icon: React.ComponentType<{ className?: string }>
}>

const productionQueue: ProductionItem[] = [
  { id: 'PEC-220', client: 'Carlos Araya', model: 'Pecera 120x50x60', progress: 25, stage: 'Corte' },
  { id: 'PEC-221', client: 'Daniela Vega', model: 'Pecera 90x45x45', progress: 60, stage: 'Pegado' },
  { id: 'PEC-222', client: 'Hotel Esmeralda', model: 'Muro acuatico lobby', progress: 82, stage: 'Acabados' },
  { id: 'PEC-223', client: 'Andrea Coto', model: 'Nano cube 45x45', progress: 10, stage: 'Cotizacion' },
]

interface AdminDashboardProps {
  adminUserId: string
  posCatalog: PosProduct[]
  posCatalogError?: string | null
  sales: PosSaleRecord[]
  salesError?: string | null
  salesSummary: PosSalesSummary
  topProducts: PosTopProduct[]
  returnRequests: PosReturnRequest[]
  productionReport?: ReporteOrdenesProduccion | null
  customers: CustomerContactRecord[]
  customersError?: string | null
}

const initialCustomerForm = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  notes: '',
}

export function AdminDashboard({
  adminUserId,
  posCatalog: initialPosCatalog,
  posCatalogError = null,
  sales,
  salesError = null,
  salesSummary,
  topProducts = [],
  returnRequests = [],
  productionReport = null,
  customers,
  customersError = null,
}: AdminDashboardProps) {
  const [activeModule, setActiveModule] = useState<ModuleKey>('overview')
  const [activeOrdersTab, setActiveOrdersTab] = useState<'comprobantes' | 'historial'>('comprobantes')
  const [alertConfigs, setAlertConfigs] = useState<AlertConfig[]>(DEFAULT_ALERT_CONFIGS)
  const [alertCounts, setAlertCounts] = useState<{ recentMortality: number | null; expiringReservations: number | null }>()
  const [alertPreferencesReady, setAlertPreferencesReady] = useState(false)

  useEffect(() => {
    let active = true
    void loadAlertConfig().then((result) => {
      if (!active) return
      setAlertCounts(result.counts)
      if (result.ok) {
        setAlertConfigs(result.configs)
        setAlertPreferencesReady(true)
      }
    }).catch(() => { /* Se mantienen los valores por defecto. */ })
    return () => { active = false }
  }, [])

  function isAlertEnabled(key: AlertKey): boolean {
    const cfg = alertConfigs.find(c => c.key === key)
    return cfg ? cfg.enabled : true
  }
  const [cartItems, setCartItems] = useState<CartItem[]>([])

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('modulo')
    if (param && modules.some((m) => m.key === param)) {
      setActiveModule(param as ModuleKey)
    }
  }, [])

  const cargarInventario = useCallback(async () => {
    setInventarioLoading(true)
    setInventoryError(false)
    type CatalogRow = {
      id: string
      name: string
      sku: string
      cost: number | null
      is_active: boolean | null
      category: { name: string } | null
      inventory: { quantity: number; location: string | null; low_stock_threshold: number }[] | null
    }

    const SELECT_CATALOG_ITEM =
      'id, name, sku, cost, is_active, category:categories(name), inventory(quantity, location, low_stock_threshold)'

    function mapCatalogRow(type: InventoryItem['type']) {
      return (row: CatalogRow): InventoryItem => {
        const inventory = row.inventory ?? []
        const { stock_quantity, low_stock_threshold } = withInventoryStock({ inventory, low_stock_threshold: 5 })
        const locations = new Set(inventory.flatMap(({ location }) => location ? [location] : []))
        return {
          id: row.id,
          type,
          name: row.name,
          sku: row.sku,
          category: row.category?.name ?? '—',
          stock: stock_quantity,
          min: low_stock_threshold,
          location: [...locations].join(', ') || '—',
          cost: row.cost ?? 0,
          active: row.is_active === true,
        }
      }
    }

    try {
      const supabase = createClient()
      const [animalsRes, productsRes] = await Promise.all([
        readAll(supabase
          .from('animals')
          .select(SELECT_CATALOG_ITEM)
          .order('name', { ascending: true })),
        readAll(supabase
          .from('products')
          .select(SELECT_CATALOG_ITEM)
          .order('name', { ascending: true })),
      ])

      if (animalsRes.error) throw animalsRes.error
      if (productsRes.error) throw productsRes.error

      const items: InventoryItem[] = [
        ...((animalsRes.data ?? []) as unknown as CatalogRow[]).map(mapCatalogRow('animal')),
        ...((productsRes.data ?? []) as unknown as CatalogRow[]).map(mapCatalogRow('product')),
      ].sort((a, b) => a.name.localeCompare(b.name))

      setInventoryItems(items)
    } catch (err) {
      console.error('Error al cargar inventario:', err)
      setInventoryItems([])
      setInventoryError(true)
    } finally {
      setInventarioLoading(false)
    }
  }, [])

  useEffect(() => {
    cargarInventario()
  }, [cargarInventario])
  const [discount, setDiscount] = useState(0)
  const [posCatalog, setPosCatalog] = useState(initialPosCatalog)
  const [previousPosCatalog, setPreviousPosCatalog] = useState(initialPosCatalog)
  if (initialPosCatalog !== previousPosCatalog) {
    setPreviousPosCatalog(initialPosCatalog)
    setPosCatalog(initialPosCatalog)
  }
  const [lastTransactionId, setLastTransactionId] = useState<string | null>(null)
  const [paymentMethod, setPaymentMethod] = useState<
  'efectivo' | 'tarjeta' | 'credito' | 'mixto'
>('efectivo')
  const [cashReceived, setCashReceived] = useState(0)
  const [cardAmount, setCardAmount] = useState(0)
  const [posCustomers, setPosCustomers] = useState<CreditCustomerOption[] | null>(null)
  const [posCustomersError, setPosCustomersError] = useState<string | null>(null)
  const [posCustomerId, setPosCustomerId] = useState('')
  const [creditDueDate, setCreditDueDate] = useState('')

  // Carga los clientes con cuenta al abrir el módulo de Punto de venta.
  useEffect(() => {
    if (activeModule !== 'pos' || posCustomers !== null) return
    let cancelled = false
    getPosCreditCustomers()
      .then((list) => { if (!cancelled) { setPosCustomers(list); setPosCustomersError(null) } })
      .catch(() => { if (!cancelled) setPosCustomersError('No se pudieron cargar los clientes.') })
    return () => { cancelled = true }
  }, [activeModule, posCustomers])
  const [cashSessionOpen, setCashSessionOpen] = useState(false)
  const [cashSessionLoading, setCashSessionLoading] = useState(true)
  const [isUpdatingCashSession, startCashSessionUpdate] = useTransition()
  const [openingCash, setOpeningCash] = useState(0)
  const [closingCash, setClosingCash] = useState(0)
  const [cashNotes, setCashNotes] = useState("")
  const [apartarDialogOpen, setApartarDialogOpen] = useState(false)
  const [apartarCustomerName, setApartarCustomerName] = useState('')
  const [apartarCustomerPhone, setApartarCustomerPhone] = useState('')
  const [apartarCustomerEmail, setApartarCustomerEmail] = useState('')
  const [apartarDeposit, setApartarDeposit] = useState(0)
  const [apartarDays, setApartarDays] = useState(7)
  const [apartarError, setApartarError] = useState<string | null>(null)
  const [isApartando, startApartando] = useTransition()
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([])
  const [isChangingCatalog, startChangingCatalog] = useTransition()
  const [inventarioLoading, setInventarioLoading] = useState(true)
  const [inventoryError, setInventoryError] = useState(false)
  const [inventorySearch, setInventorySearch] = useState('')
  const [orders, setOrders] = useState(sales)
  const [summary, setSummary] = useState(salesSummary)
  // Cuando el servidor manda datos nuevos (p. ej. tras router.refresh() al validar un
  // comprobante), reemplazamos la copia local. Entre una carga y otra, los cambios
  // locales (venta POS, cambio de estado a mano) siguen funcionando como antes.
  const [prevSales, setPrevSales] = useState(sales)
  const [prevSalesSummary, setPrevSalesSummary] = useState(salesSummary)
  if (sales !== prevSales) {
    setPrevSales(sales)
    setOrders(sales)
  }
  if (salesSummary !== prevSalesSummary) {
    setPrevSalesSummary(salesSummary)
    setSummary(salesSummary)
  }
  const [topSellingProducts, setTopSellingProducts] = useState<PosTopProduct[]>(topProducts ?? [])
  const [returnRequestsList, setReturnRequestsList] = useState<PosReturnRequest[]>(returnRequests ?? [])
  const [customerRecords, setCustomerRecords] = useState(customers)
  const [customerForm, setCustomerForm] = useState(initialCustomerForm)
  const [isPending, startSavingSale] = useTransition()
  const [isSavingCustomer, startSavingCustomer] = useTransition()

  const subtotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [cartItems],
  )
  const [settings, setSettings] = useState(defaults)
  const [settingsReady, setSettingsReady] = useState<boolean | null>(null)
  const { tax, total, limit } = posTotals(subtotal, discount, settings)
  const invalidDiscount = discount < 0 || discount > limit

  function applySettings(next: PosSettings) {
    setSettings(next)
    if (!cashSessionOpen) setOpeningCash(next.openingCash)
    if (!next.methods.includes(paymentMethod)) {
      setPaymentMethod(next.methods[0])
      setCashReceived(0)
      setCardAmount(0)
    }
  }

  const cashSalesAmount =
    paymentMethod === 'efectivo'
      ? total
      : paymentMethod === 'mixto' || paymentMethod === 'credito'
        ? cashReceived
        : 0

  // En crédito, lo fiado es lo que falta después del adelanto en efectivo.
  const creditAmount = paymentMethod === 'credito'
    ? Math.max(0, Math.round((total - cashReceived) * 100) / 100)
    : 0

  const expectedCash = openingCash + cashSalesAmount

  const cashDifference = closingCash > 0 ? closingCash - expectedCash : 0

  const cashChange =
    paymentMethod === 'efectivo' || paymentMethod === 'mixto'
      ? Math.max(0, cashReceived - (total - (paymentMethod === 'mixto' ? cardAmount : 0)))
      : 0

  const getPaymentMethodLabel = (method: string) => {
    if (method === 'efectivo') return 'Efectivo'
    if (method === 'tarjeta') return 'Tarjeta'
    if (method === 'credito') return 'Crédito'
    if (method === 'mixto') return 'Mixto'
    return method
  }  

  useEffect(() => {
    let active = true
    Promise.all([getPosCashSession(), loadPosSettings()])
      .then(([session, config]) => {
        if (!active) return
        setSettings(config.settings)
        setSettingsReady(config.ready)
        setPaymentMethod(current => config.settings.methods.includes(current) ? current : config.settings.methods[0])
        setCashSessionOpen(Boolean(session))
        setOpeningCash(session?.openingCash ?? config.settings.openingCash)
      })
      .catch(() => {
        if (active) {
          setSettingsReady(false)
          toast.error('No se pudo consultar el estado de la caja.')
        }
      })
      .finally(() => { if (active) setCashSessionLoading(false) })
    return () => { active = false }
  }, [])

  function handleChangeCashSession() {
    startCashSessionUpdate(async () => {
      try {
        const session = await setPosCashSession(cashSessionOpen
          ? { action: 'close', amount: closingCash, notes: cashNotes }
          : { action: 'open', amount: openingCash })
        if (session && 'error' in session) {
          toast.error(session.error)
          return
        }
        setCashSessionOpen(Boolean(session))
        if (!session) setOpeningCash(settings.openingCash)
        if (session) {
          setOpeningCash(session.openingCash)
          setClosingCash(0)
          setCashNotes('')
        }
      } catch (error) {
        toast.error('No se pudo actualizar la caja.')
      }
    })
  }
  const filteredInventory = useMemo(() => {
    const term = inventorySearch.toLowerCase()
    return inventoryItems.filter(
      (item) =>
        item.name.toLowerCase().includes(term) ||
        item.sku.toLowerCase().includes(term) ||
        item.category.toLowerCase().includes(term),
    )
  }, [inventoryItems, inventorySearch])

  const salesTimeline = useMemo(() => {
    const grouped: Record<string, number> = {}

    sales.forEach((sale) => {
      const date = costaRicaDate(sale.createdAt)
      grouped[date] = (grouped[date] ?? 0) + sale.total
    })

    return Object.entries(grouped)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([date, total]) => ({ date, total }))
  }, [sales])

  const salesByChannel = useMemo(() => {
    const grouped: Record<string, number> = {}

    sales.forEach((sale) => {
      grouped[sale.channel] = (grouped[sale.channel] ?? 0) + sale.total
    })

    return Object.entries(grouped).map(([channel, total]) => ({ channel, total }))
  }, [sales])

  const customerSuggestions = useMemo(
    () => customerRecords.map((customer) => customer.fullName).filter(Boolean),
    [customerRecords],
  )

  const returnSummary = useMemo(() => {
    const pending = returnRequestsList.filter((request) => request.requestStatus === 'Pendiente').length
    const approved = returnRequestsList.filter((request) => request.requestStatus === 'Aprobada').length
    const rejected = returnRequestsList.filter((request) => request.requestStatus === 'Rechazada').length
    const totalRefund = returnRequestsList.reduce((sum, request) => sum + request.refundAmount, 0)

    return { pending, approved, rejected, totalRefund }
  }, [returnRequestsList])

  const businessKpis = useMemo(() => {
    const lowStockItems = inventoryItems.filter((item) => item.active && item.stock <= item.min)
    const inventoryValue = inventoryItems.reduce(
      (sum, item) => sum + item.stock * item.cost,
      0,
    )
    const activeProduction = productionReport?.resumen.activas ?? 0
    const readyProduction = productionReport?.resumen.listasParaEntrega ?? 0
    const productionBalance = productionReport?.resumen.saldosPendientes ?? 0
    const pendingReturns = returnSummary.pending

    const attentionItems =
      summary.pendingOrders + lowStockItems.length + readyProduction + pendingReturns

    return {
      lowStockItems,
      inventoryValue,
      activeProduction,
      readyProduction,
      productionBalance,
      pendingReturns,
      attentionItems,
      customersCount: customerRecords.length,
    }
  }, [customerRecords.length, inventoryItems, orders, productionReport, returnSummary.pending, summary.pendingOrders])

  function updateReturnRequestStatus(id: string, status: 'Aprobada' | 'Rechazada') {
    startSavingSale(() => {
      void (async () => {
        try {
          const updated = await saveReturnRequestStatus({
            requestId: id,
            status: status === 'Aprobada' ? 'aprobada' : 'rechazada',
          })

          setReturnRequestsList((current) =>
            current.map((request) =>
              request.id === id ? { ...request, requestStatus: updated.status } : request,
            ),
          )
          toast.success(`Solicitud ${status.toLowerCase()} correctamente.`)
        } catch (error) {
          toast.error(error instanceof Error ? error.message : 'No se pudo actualizar la solicitud.')
        }
      })()
    })
  }

  function addToCart(product: PosProduct) {
    setCartItems((current) => {
      const existing = current.find((item) => item.id === product.id)
      if (existing) {
        if (existing.quantity >= product.stock) return current
        return current.map((item) =>
          item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item,
        )
      }
      return [...current, { ...product, quantity: 1 }]
    })
  }

  function updateCartQuantity(id: string, delta: number) {
    setCartItems((current) =>
      current
        .map((item) =>
          item.id === id
            ? {
                ...item,
                quantity: Math.max(0, Math.min(item.stock, item.quantity + delta)),
              }
            : item,
        )
        .filter((item) => item.quantity > 0),
    )
  }

  function handleConfirmSale() {
    if (!cashSessionOpen) {
      toast.error('Debes tener la caja abierta para completar la venta.')
      return
    }

    if (cartItems.length === 0) {
      toast.error('Agrega al menos un producto antes de confirmar la venta.')
      return
    }

    if (invalidDiscount) {
      toast.error('El descuento supera el límite permitido.')
      return
    }

    if (paymentMethod === 'credito' && !posCustomerId) {
      toast.error('Seleccioná el cliente al que se le da el crédito.')
      return
    }

    if (paymentMethod === 'credito' && creditAmount <= 0) {
      toast.error('El adelanto cubre el total de la venta. Usá la forma de pago Efectivo.')
      return
    }

    if (paymentMethod === 'credito' && !creditDueDate) {
      toast.error('Ingresá la fecha de vencimiento del crédito.')
      return
    }

    startSavingSale(async () => {
      try {
        const sale = await createPosSale({
          items: cartItems,
          expectedTotal: total,
          discount,
          paymentMethod: getPaymentMethodLabel(paymentMethod),
          cashReceived,
          cardAmount,
          creditAmount,
          customerId: posCustomerId || null,
          creditDueDate: paymentMethod === 'credito' ? creditDueDate : null,
        })

        if ('error' in sale) {
          if (paymentMethod === 'credito') {
            setPosCustomers(null)
            setPosCustomerId('')
          }
          toast.error(sale.error)
          return
        }
        setLastTransactionId(sale.transactionId)
        setPosCatalog((current) => current.map((product) => ({
          ...product,
          stock: sale.stockByProduct[product.id] ?? product.stock,
        })))
        void cargarInventario()
        setOrders((current) => [
          {
            id: sale.orderId,
            orderNumber: sale.orderNumber,
            customer: sale.customerName ?? 'Cliente de mostrador',
            customerEmail: sale.customerEmail,
            channel: 'POS',
            total: sale.total,
            status: 'Confirmado',
            rawStatus: 'confirmado',
            paymentStatus: sale.paymentStatus === 'pendiente' ? 'Pendiente' : 'Pagado',
            paymentMethod,
            createdAt: new Date().toISOString(),
            transactionNumber: sale.transactionNumber,
          },
          ...current,
        ])
        setSummary((current) => {
          const transactionsToday = current.transactionsToday + 1
          const totalSalesToday = current.totalSalesToday + sale.total

          return {
            ...current,
            totalSalesToday,
            transactionsToday,
            averageTicketToday: totalSalesToday / transactionsToday,
            posSalesToday: current.posSalesToday + 1,
          }
        })

        setCartItems([])
        setDiscount(0)
        setCashReceived(0)
        setCardAmount(0)
        setPosCustomerId('')
        setCreditDueDate('')
        toast.success(
          sale.paymentStatus === 'pendiente' && sale.customerName
            ? `Venta ${sale.transactionNumber} registrada. Crédito creado a nombre de ${sale.customerName}.`
            : `Venta ${sale.transactionNumber} registrada correctamente`,
        )
      } catch (error) {
        toast.error('No se pudo completar la venta. Revisá el historial antes de reintentar.')
      }
    })
  }

  function handleInventoryVisibility(item: InventoryItem, active: boolean) {
    startChangingCatalog(async () => {
      try {
        const result = await cambiarEstadoArticulo({ id: item.id, type: item.type, active })
        if ('error' in result) {
          toast.error(result.error)
          return
        }
        setInventoryItems((current) => current.map((row) =>
          row.id === item.id && row.type === item.type ? { ...row, active } : row,
        ))
        if (!active && item.type === 'product') {
          setPosCatalog((current) => current.filter((product) => product.id !== item.id))
          setCartItems((current) => current.filter((product) => product.id !== item.id))
        }
        toast.success(active ? 'Artículo activado.' : 'Artículo desactivado.')
      } catch {
        toast.error('No se pudo actualizar el estado del artículo.')
      }
    })
  }

  function handleApartarCart() {
    setApartarError(null)

    if (cartItems.length !== 1) {
      setApartarError('Apartar solo admite un producto por apartado. Vendé o apartá los demás por separado.')
      return
    }
    if (!apartarCustomerName.trim() || !apartarCustomerPhone.trim()) {
      setApartarError('Nombre y teléfono del cliente son obligatorios.')
      return
    }
    if (apartarDeposit <= 0 || apartarDeposit > subtotal) {
      setApartarError('El anticipo debe ser mayor a cero y no puede superar el total.')
      return
    }

    const [item] = cartItems

    startApartando(async () => {
      try {
        const result = await crearApartado({
          customer_name: apartarCustomerName.trim(),
          customer_phone: apartarCustomerPhone.trim(),
          customer_email: apartarCustomerEmail.trim() || undefined,
          item_type: 'product',
          product_id: item.id,
          quantity: item.quantity,
          total_price: subtotal,
          deposit_amount: apartarDeposit,
          expires_days: apartarDays,
          created_by: adminUserId,
        })
        if ('error' in result) {
          setApartarError(result.error)
          return
        }

        setCartItems([])
        setApartarDialogOpen(false)
        setApartarCustomerName('')
        setApartarCustomerPhone('')
        setApartarCustomerEmail('')
        setApartarDeposit(0)
        setApartarDays(7)
        toast.success('Apartado creado correctamente')
      } catch (error) {
        setApartarError('No se pudo crear el apartado. Revisá el historial antes de reintentar.')
      }
    })
  }

  function handleCustomerFieldChange(field: keyof typeof initialCustomerForm, value: string) {
    setCustomerForm((current) => ({ ...current, [field]: value }))
  }

  function handleCreateCustomer() {
    startSavingCustomer(async () => {
      try {
        const result = await createCustomerContact(customerForm)
        if (!result.ok) {
          toast.error(result.message)
          return
        }
        setCustomerSearch('')
        clients.reset()
        setCustomerRecords((current) => [result.customer, ...current])
        setPosCustomers(null)
        setCustomerForm(initialCustomerForm)
        if (result.emailFailed) {
          toast.warning(result.message)
        } else {
          toast.success(result.message)
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'No se pudo registrar el cliente')
      }
    })
  }

  function handleOrderUpdated(
    orderId: string,
    rawStatus: PosSaleRecord['rawStatus'],
    status: PosSaleRecord['status'],
  ) {
    const previousStatus = orders.find((order) => order.id === orderId)?.rawStatus ?? null

    // Al cancelar, el stock vuelve al inventario: se recarga la lista de Inventario.
    if (rawStatus === 'cancelado') void cargarInventario()

    setOrders((current) =>
      current.map((order) =>
        order.id === orderId ? { ...order, rawStatus, status } : order,
      ),
    )

    setSummary((current) => {
      const wasPending = previousStatus === 'pendiente'
      const isPending = rawStatus === 'pendiente'
      if (wasPending === isPending) return current

      return {
        ...current,
        pendingOrders: Math.max(0, current.pendingOrders + (isPending ? 1 : -1)),
      }
    })
  }

  const inventory = usePagination(filteredInventory, inventorySearch)
  const returns = usePagination(returnRequestsList)
  const [customerSearch, setCustomerSearch] = useState('')
  const [catalogSearch, setCatalogSearch] = useState('')
  const matchingCustomers = customerRecords.filter(customer =>
    [customer.fullName, customer.email, customer.phone].some(value =>
      value.toLowerCase().includes(customerSearch.trim().toLowerCase())))
  const matchingProducts = posCatalog.filter(product =>
    [product.name, product.sku, product.category].some(value =>
      value.toLowerCase().includes(catalogSearch.trim().toLowerCase())))

  const catalog = usePagination(matchingProducts, catalogSearch)
  const clients = usePagination(matchingCustomers, customerSearch)
  return (
    <div className="min-h-screen bg-[#f4f7fb]">
      <div className="mx-auto flex max-w-[1600px] flex-col lg:min-h-screen lg:flex-row">
        <div className="border-b bg-background px-4 py-3 lg:hidden">
          <label htmlFor="admin-section" className="mb-1 block text-sm font-medium">Administración</label>
          <select id="admin-section" value={activeModule}
            className="h-11 w-full rounded-lg border bg-background px-3 text-base"
            onChange={event => setActiveModule(event.target.value as ModuleKey)}>
            {modules.map(module => <option key={module.key} value={module.key}>{module.label}</option>)}
          </select>
          <p className="mt-2 text-sm text-muted-foreground">Caja {cashSessionOpen ? 'abierta' : 'cerrada'}</p>
        </div>
        <aside className="hidden w-72 shrink-0 border-r bg-background lg:block">
          <div className="px-4 py-5 md:px-5">
            <Badge variant="outline">Administración</Badge>
            <h1 className="mt-3 text-2xl font-semibold text-foreground">La Casa del Pez</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Panel operativo frontend basado en requerimientos funcionales.
            </p>
          </div>

          <nav className="grid gap-1 px-3 pb-4">
            {modules.map((module) => (
              <button
                key={module.key}
                type="button"
                onClick={() => setActiveModule(module.key)}
                className={[
                  'flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors',
                  activeModule === module.key
                    ? 'bg-primary text-primary-foreground'
                    : 'text-foreground hover:bg-muted',
                ].join(' ')}
              >
                <span className="flex items-center gap-3">
                  <module.icon className="h-4 w-4" />
                  {module.label}
                </span>
                <ChevronRight className="h-4 w-4" />
              </button>
            ))}
          </nav>

          <div className="border-t px-4 py-4">
            <Card className="rounded-lg border-none shadow-none">
              <CardContent className="px-0 pb-0 pt-0">
                <div className="rounded-lg bg-muted p-4">
                  <p className="text-sm font-medium text-foreground">Estado de caja</p>
                  <p className="mt-2 text-2xl font-semibold">{cashSessionOpen ? 'Abierta' : 'Cerrada'}</p>
                  <p className="mt-1 text-sm text-muted-foreground">Monto inicial CRC 120.000</p>
                </div>
              </CardContent>
            </Card>
          </div>
        </aside>

        <main className="admin-panel min-w-0 flex-1">
          <section className="border-b bg-background">
            <div className="flex flex-col gap-4 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-2xl font-semibold text-foreground">{getModuleTitle(activeModule)}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{getModuleDescription(activeModule)}</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Button variant="outline" asChild>
                  <Link href="/tienda">Ver tienda</Link>
                </Button>              
                <Button asChild>
                  <Link href="/auth/login">Acceso</Link>
                </Button>
              </div>
            </div>
          </section>

          <div className="grid gap-6 px-4 py-6 sm:px-6">
            {activeModule === 'overview' && (
              <>
                <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <OverviewCard
                    title="Ventas hoy"
                    value={formatPrice(summary.totalSalesToday)}
                    icon={Wallet}
                    detail={`${summary.transactionsToday} transacciones · ticket promedio ${formatPrice(summary.averageTicketToday)}`}
                  />
                  <OverviewCard
                    title="Atención requerida"
                    value={String(businessKpis.attentionItems)}
                    icon={Bell}
                    detail="Pedidos, stock, producción y devoluciones por revisar"
                  />
                  <OverviewCard
                    title="Inventario bajo"
                    value={inventoryError || inventarioLoading ? '—' : String(businessKpis.lowStockItems.length)}
                    icon={Boxes}
                    detail={inventoryError ? 'No se pudo cargar el inventario.' : `${formatPrice(businessKpis.inventoryValue)} en valor de inventario visible`}
                  />
                  <OverviewCard
                    title="Producción activa"
                    value={String(businessKpis.activeProduction)}
                    icon={Factory}
                    detail={`${businessKpis.readyProduction} listas · ${formatPrice(businessKpis.productionBalance)} por cobrar`}
                  />
                </section>

                <section className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
                  <Card className="rounded-lg">
                    <CardHeader>
                      <CardTitle>Estado del negocio</CardTitle>
                      <CardDescription>Lectura rápida por área operativa con datos actuales.</CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-4">
                      <FlowRow
                        icon={CreditCard}
                        title="Ventas"
                        description={`${summary.posSalesToday} POS y ${summary.onlineSalesToday} online pagadas hoy.`}
                        progress={Math.min(100, summary.transactionsToday * 12)}
                      />
                      <FlowRow
                        icon={Boxes}
                        title="Inventario"
                        description={
                          businessKpis.lowStockItems.length > 0
                            ? `${businessKpis.lowStockItems.length} artículos están en mínimo o por debajo.`
                            : 'Sin artículos por debajo del mínimo configurado.'
                        }
                        progress={
                          inventoryItems.length === 0
                            ? 0
                            : Math.max(
                                0,
                                Math.round(
                                  ((inventoryItems.length - businessKpis.lowStockItems.length) /
                                    inventoryItems.length) *
                                    100,
                                ),
                              )
                        }
                      />
                      <FlowRow
                        icon={ShoppingCart}
                        title="Pedidos"
                        description={`${summary.pendingOrders} pedidos pendientes de seguimiento.`}
                        progress={summary.pendingOrders === 0 ? 100 : Math.max(10, 100 - summary.pendingOrders * 12)}
                      />
                      <FlowRow
                        icon={Factory}
                        title="Producción"
                        description={`${businessKpis.activeProduction} ordenes activas y ${businessKpis.readyProduction} listas para entrega.`}
                        progress={
                          businessKpis.activeProduction === 0
                            ? 100
                            : Math.round(
                                ((businessKpis.activeProduction - businessKpis.readyProduction) /
                                  businessKpis.activeProduction) *
                                  100,
                              )
                        }
                      />
                    </CardContent>
                  </Card>

                  <Card className="rounded-lg">
                    <CardHeader>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <CardTitle>Alertas de hoy</CardTitle>
                          <CardDescription>Lo que el administrador deberia revisar primero.</CardDescription>
                        </div>
                        <DashboardAlertConfig value={alertConfigs} onConfigChange={setAlertConfigs} disabled={!alertPreferencesReady} />
                      </div>
                    </CardHeader>
                    <CardContent className="grid gap-3">
                      {isAlertEnabled('caja_abierta') && (
                        <AlertRow
                          title={`${settings.terminal} ${cashSessionOpen ? 'abierta' : 'cerrada'}`}
                          detail={`Monto inicial ${formatPrice(openingCash)} · efectivo esperado ${formatPrice(expectedCash)}`}
                        />
                      )}
                      {isAlertEnabled('pedidos_pendientes') && (
                        <AlertRow
                          title={`${summary.pendingOrders} pedidos pendientes`}
                          detail="Revisar pagos, inventario y tiempos de entrega."
                        />
                      )}
                      {isAlertEnabled('transacciones_hoy') && (
                        <AlertRow
                          title={`${summary.transactionsToday} transacciones confirmadas hoy`}
                          detail="Incluye ventas POS y online con pago registrado."
                        />
                      )}
                      {isAlertEnabled('produccion_lista') && (
                        <AlertRow
                          title={`${businessKpis.readyProduction} órdenes de producción listas`}
                          detail={`${formatPrice(businessKpis.productionBalance)} pendiente de cobrar en producción activa.`}
                        />
                      )}
                      {isAlertEnabled('stock_minimo') && !inventoryError && !inventarioLoading && (
                        <AlertRow
                          title={`${businessKpis.lowStockItems.length} artículos con stock bajo`}
                          detail={
                            businessKpis.lowStockItems.length > 0
                              ? businessKpis.lowStockItems.slice(0, 3).map((item) => item.name).join(', ')
                              : 'No hay artículos por debajo del mínimo.'
                          }
                        />
                      )}
                      {isAlertEnabled('apartados_vencen') && alertCounts && (
                        <AlertRow
                          title={alertCounts.expiringReservations === null ? 'Apartados por vencer' : `Apartados por vencer: ${alertCounts.expiringReservations}`}
                          detail={alertCounts.expiringReservations === null ? 'No se pudieron cargar los apartados.' : 'Apartados activos con vencimiento en los próximos tres días.'}
                        />
                      )}
                      {isAlertEnabled('mortalidad_reciente') && alertCounts && (
                        <AlertRow
                          title={alertCounts.recentMortality === null ? 'Mortalidad reciente' : `Registros de mortalidad: ${alertCounts.recentMortality}`}
                          detail={alertCounts.recentMortality === null ? 'No se pudieron cargar los registros.' : 'Bajas registradas durante las últimas 24 horas.'}
                        />
                      )}
                      {alertConfigs.length > 0 && alertConfigs.every(c => !c.enabled) && (
                        <p className="text-sm text-muted-foreground py-2">
                          Todas las alertas están desactivadas. Configurá cuáles querés ver.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                </section>
              </>
            )}

            {activeModule === 'pos' && (
              <section className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
                <a href="#current-sale" className="rounded-lg border bg-background p-3 text-center font-medium xl:hidden">
                  Ver venta actual ({cartItems.length})
                </a>
                <Card className="rounded-lg">
                  <CardHeader>
                    <CardTitle>Catálogo rápido POS</CardTitle>
                    <CardDescription>Agregar productos al carrito y simular una venta en mostrador.</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-3">
                      {posCatalogError && (
                        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
                          No se pudo cargar el catálogo POS desde Supabase. Detalle: {posCatalogError}
                        </div>
                      )}
                      <Input aria-label="Buscar productos" placeholder="Nombre, SKU o categoría" value={catalogSearch}
                        onChange={event => setCatalogSearch(event.target.value)} />
                      {catalog.top}
                      {matchingProducts.length === 0 ? (
                        <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
                          No se encontraron productos.
                        </div>
                      ) : (
                        catalog.rows.map((product) => (
                          <div key={product.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
                            <div>
                              <div className="flex items-center gap-2">
                                <p className="font-medium text-foreground">{product.name}</p>
                                <Badge variant="outline">{product.category}</Badge>
                              </div>
                              <p className="mt-1 text-sm text-muted-foreground">
                                {product.sku} · Stock {product.stock}
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              <p className="font-semibold">{formatPrice(product.price)}</p>
                              <Button size="sm" onClick={() => addToCart(product)} disabled={product.stock <= 0}>
                                <Plus className="h-4 w-4" />
                                Agregar
                              </Button>
                            </div>
                          </div>
                        ))
                      )}
                      {catalog.controls}
                  </CardContent>
                </Card>

                <Card className="rounded-lg">
                  <CardHeader>
                    <CardTitle id="current-sale" className="scroll-mt-24">Venta actual</CardTitle>
                    <CardDescription>Carrito, descuentos, caja y formas de pago.</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-5">
                    <div className="grid gap-3">
                      <div className="flex flex-wrap gap-2">
                      {lastTransactionId ? (
                        <Button variant="outline" asChild>
                          <Link href={`/ventas/imprimir-venta/${lastTransactionId}`} target="_blank">
                            Imprimir factura
                          </Link>
                        </Button>
                      ) : (
                        <Button variant="outline" disabled>Imprimir factura</Button>
                      )}
                      <Button
                        variant={cashSessionOpen ? 'destructive' : 'default'}
                        size="sm"
                        onClick={handleChangeCashSession}
                        disabled={cashSessionLoading || isUpdatingCashSession || isPending}
                      >
                        {cashSessionOpen ? 'Cerrar caja' : 'Abrir caja'}
                      </Button>
                        {settings.methods.map(method => (
                          <Button
                            key={method}
                            variant={paymentMethod === method ? 'default' : 'outline'}
                            size="sm"
                            onClick={() => {
                              setPaymentMethod(method)
                              setCashReceived(0)
                              setCardAmount(0)
                            }}
                          >
                            {methods[method]}
                          </Button>
                        ))}
                      </div>

                      {cartItems.length === 0 ? (
                        <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
                          El carrito POS está vacío.
                        </div>
                      ) : (
                        cartItems.map((item) => (
                          <div key={item.id} className="rounded-lg border p-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <p className="font-medium text-foreground">{item.name}</p>
                                <p className="text-sm text-muted-foreground">{formatPrice(item.price)} c/u</p>
                              </div>
                              <div className="flex items-center gap-2">
                                <Button size="icon-sm" variant="outline" onClick={() => updateCartQuantity(item.id, -1)}>
                                  <Minus className="h-4 w-4" />
                                </Button>
                                <span className="w-6 text-center text-sm font-medium">{item.quantity}</span>
                                <Button
                                  size="icon-sm"
                                  variant="outline"
                                  onClick={() => updateCartQuantity(item.id, 1)}
                                  disabled={item.quantity >= item.stock}
                                >
                                  <Plus className="h-4 w-4" />
                                </Button>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="rounded-lg border p-4">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Subtotal</span>
                        <span>{formatPrice(subtotal)}</span>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        <span className="text-sm text-muted-foreground">Descuento</span>
                        <div className="flex items-center gap-2">
                          <Button size="icon-sm" variant="outline" onClick={() => setDiscount((current) => Math.max(0, current - 5000))}>
                            <Minus className="h-4 w-4" />
                          </Button>
                          <span className="min-w-24 text-right text-sm font-medium">{formatPrice(discount)}</span>
                          <Button size="icon-sm" variant="outline" disabled={discount >= limit} onClick={() => setDiscount((current) => Math.min(limit, current + 5000))}>
                            <Plus className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      <div className="mt-3 flex justify-between text-sm">
                        <span>Impuesto ({settings.taxRate}%)</span><span>{formatPrice(tax)}</span>
                      </div>
                      {invalidDiscount && <p role="alert" className="mt-2 text-sm text-destructive">El descuento supera el límite permitido.</p>}
                      <div className="mt-4 flex items-center justify-between border-t pt-4">
                        <span className="font-medium text-foreground">Total</span>
                        <span className="text-xl font-semibold text-foreground">{formatPrice(total)}</span>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border p-4">
                        <p className="text-sm text-muted-foreground">Método de pago</p>
                        <p className="mt-1 font-semibold">
                          {getPaymentMethodLabel(paymentMethod)}
                        </p>
                      </div>

                      <div className="rounded-lg border p-4">
                        <p className="text-sm text-muted-foreground">Apartado</p>
                        <Dialog
                          open={apartarDialogOpen}
                          onOpenChange={(open) => { setApartarDialogOpen(open); setApartarError(null) }}
                        >
                          <DialogTrigger asChild>
                            <Button
                              variant="outline"
                              size="sm"
                              className="mt-1"
                              disabled={cartItems.length === 0}
                            >
                              Apartar con anticipo
                            </Button>
                          </DialogTrigger>
                          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
                            <DialogHeader>
                              <DialogTitle>Apartar producto</DialogTitle>
                              <DialogDescription>
                                {cartItems.length === 1
                                  ? `${cartItems[0].name} · Total ${formatPrice(subtotal)}`
                                  : 'Apartar solo admite un producto por apartado.'}
                              </DialogDescription>
                            </DialogHeader>
                            <div className="grid gap-4 py-2">
                              <div className="grid gap-2">
                                <label className="text-sm font-medium text-foreground">Nombre del cliente *</label>
                                <Input
                                  value={apartarCustomerName}
                                  onChange={(event) => setApartarCustomerName(event.target.value)}
                                  placeholder="Nombre completo"
                                />
                              </div>
                              <div className="grid gap-2">
                                <label className="text-sm font-medium text-foreground">Teléfono *</label>
                                <Input
                                  value={apartarCustomerPhone}
                                  onChange={(event) => setApartarCustomerPhone(event.target.value)}
                                  placeholder="Ej: 8888-8888"
                                />
                              </div>
                              <div className="grid gap-2">
                                <label className="text-sm font-medium text-foreground">Correo (opcional)</label>
                                <Input
                                  type="email"
                                  value={apartarCustomerEmail}
                                  onChange={(event) => setApartarCustomerEmail(event.target.value)}
                                  placeholder="cliente@correo.com"
                                />
                              </div>
                              <div className="grid gap-4 sm:grid-cols-2">
                                <div className="grid gap-2">
                                  <label className="text-sm font-medium text-foreground">Anticipo *</label>
                                  <Input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={apartarDeposit}
                                    onChange={(event) => setApartarDeposit(Number(event.target.value))}
                                    placeholder="0.00"
                                  />
                                </div>
                                <div className="grid gap-2">
                                  <label className="text-sm font-medium text-foreground">Días de vigencia</label>
                                  <Input
                                    type="number"
                                    min="1"
                                    value={apartarDays}
                                    onChange={(event) => setApartarDays(Number(event.target.value))}
                                  />
                                </div>
                              </div>
                              {apartarError && (
                                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                                  {apartarError}
                                </div>
                              )}
                            </div>
                            <DialogFooter>
                              <Button variant="outline" onClick={() => { setApartarError(null); setApartarDialogOpen(false) }} disabled={isApartando}>
                                Cancelar
                              </Button>
                              <Button onClick={handleApartarCart} disabled={isApartando}>
                                {isApartando ? 'Guardando...' : 'Confirmar apartado'}
                              </Button>
                            </DialogFooter>
                          </DialogContent>
                        </Dialog>
                      </div>
                    </div>

                    <div className="rounded-lg border p-4">
                      <p className="font-medium text-foreground">Detalle del pago</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Registra el monto según la forma de pago seleccionada.
                      </p>

                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                          <div className="flex items-center justify-between gap-2">
                            <label htmlFor="pos-customer" className="text-sm text-muted-foreground">
                              {paymentMethod === 'credito' ? 'Cliente (obligatorio)' : 'Cliente (opcional)'}
                            </label>
                            {posCustomerId && (
                              <Button type="button" variant="ghost" size="sm" onClick={() => setPosCustomerId('')}>
                                Quitar cliente
                              </Button>
                            )}
                          </div>
                          <div className="mt-1">
                            <CustomerPicker
                              id="pos-customer"
                              customers={posCustomers ?? []}
                              value={posCustomerId}
                              onChange={setPosCustomerId}
                              loading={posCustomers === null && !posCustomersError}
                              error={posCustomersError}
                            />
                          </div>
                          {posCustomersError && <p className="mt-1 text-xs text-destructive">{posCustomersError}</p>}
                          {paymentMethod === 'credito' && posCustomers?.length === 0 && (
                            <p className="mt-1 text-xs text-muted-foreground">
                              Creá el acceso del cliente en Clientes para registrar la venta a crédito.
                            </p>
                          )}
                        </div>

                        {(paymentMethod === 'efectivo' || paymentMethod === 'mixto') && (
                          <>
                            <div>
                              <label className="text-sm text-muted-foreground">
                                Efectivo recibido
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={cashReceived}
                                onChange={(event) => setCashReceived(Number(event.target.value))}
                                className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
                                placeholder="Ej: 30000"
                              />
                            </div>

                            <div>
                              <p className="text-sm text-muted-foreground">Cambio</p>
                              <p className="mt-2 font-semibold">
                                {formatPrice(cashChange)}
                              </p>
                            </div>
                          </>
                        )}

                        {(paymentMethod === 'tarjeta' || paymentMethod === 'mixto') && (
                          <div>
                            <label className="text-sm text-muted-foreground">
                              Monto tarjeta
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={cardAmount}
                              onChange={(event) => setCardAmount(Number(event.target.value))}
                              className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
                              placeholder="Ej: 24000"
                            />
                          </div>
                        )}

                        {paymentMethod === 'credito' && (
                          <>
                            <div>
                              <label htmlFor="pos-credit-down-payment" className="text-sm text-muted-foreground">
                                Adelanto en efectivo
                              </label>
                              <input
                                id="pos-credit-down-payment"
                                type="number"
                                min="0"
                                max={total}
                                value={cashReceived}
                                onChange={(event) => setCashReceived(Number(event.target.value))}
                                className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
                                placeholder="0 si no paga nada hoy"
                              />
                              {cashReceived >= total && total > 0 && (
                                <p className="mt-1 text-xs text-destructive">
                                  El adelanto cubre el total. Usá la forma de pago Efectivo.
                                </p>
                              )}
                            </div>
                            <div>
                              <p className="text-sm text-muted-foreground">Monto a crédito</p>
                              <p className="mt-2 text-lg font-semibold">{formatPrice(creditAmount)}</p>
                              <p className="text-xs text-muted-foreground">Total menos el adelanto.</p>
                            </div>
                            <div>
                              <label htmlFor="pos-credit-due" className="text-sm text-muted-foreground">
                                Vence el
                              </label>
                              <input
                                id="pos-credit-due"
                                type="date"
                                min={costaRicaDate()}
                                value={creditDueDate}
                                onChange={(event) => setCreditDueDate(event.target.value)}
                                className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
                              />
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="rounded-lg border p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-medium text-foreground">{settings.terminal}</p>
                          <p className="mt-1 text-sm text-muted-foreground">
                            Controla apertura, efectivo esperado y cierre de caja.
                          </p>
                        </div>

                        <Badge variant={cashSessionOpen ? 'secondary' : 'outline'}>
                          {cashSessionOpen ? 'Caja abierta' : 'Caja cerrada'}
                        </Badge>
                      </div>

                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="text-sm text-muted-foreground">
                            Monto inicial
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={openingCash}
                            disabled={cashSessionOpen}
                            onChange={(event) => setOpeningCash(Number(event.target.value))}
                            className="mt-1 w-full rounded-md border px-3 py-2 text-sm disabled:bg-muted"
                            placeholder="Ej: 120000"
                          />
                        </div>

                        <div>
                          <p className="text-sm text-muted-foreground">Ventas en efectivo</p>
                          <p className="mt-2 font-semibold">
                            {formatPrice(cashSalesAmount)}
                          </p>
                        </div>

                        <div>
                          <p className="text-sm text-muted-foreground">Efectivo esperado</p>
                          <p className="mt-2 font-semibold">
                            {formatPrice(expectedCash)}
                          </p>
                        </div>

                        <div>
                          <label className="text-sm text-muted-foreground">
                            Efectivo contado al cierre
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={closingCash}
                            onChange={(event) => setClosingCash(Number(event.target.value))}
                            className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
                            placeholder="Ej: 125000"
                          />
                        </div>
                      </div>

                      <div className="mt-4 rounded-md bg-muted p-3">
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Diferencia de caja</span>
                          <span
                            className={
                              cashDifference === 0
                                ? 'font-semibold text-foreground'
                                : cashDifference > 0
                                  ? 'font-semibold text-emerald-600'
                                  : 'font-semibold text-red-600'
                            }
                          >
                            {formatPrice(cashDifference)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-4">
                        <label className="text-sm text-muted-foreground">
                          Observaciones
                        </label>
                        <textarea
                          value={cashNotes}
                          onChange={(event) => setCashNotes(event.target.value)}
                          className="mt-1 min-h-20 w-full rounded-md border px-3 py-2 text-sm"
                          placeholder="Ej: Diferencia por cambio pendiente, billete dañado, arqueo correcto..."
                        />
                      </div>
                    </div>

                    <Button
                      className="w-full"
                      onClick={handleConfirmSale}
                      disabled={isPending || isUpdatingCashSession || !cashSessionOpen || invalidDiscount || cartItems.length === 0}
                    >
                      <CreditCard className="h-4 w-4" />
                      {isPending ? 'Guardando venta...' : 'Confirmar venta'}
                    </Button>
                    {!cashSessionLoading && !cashSessionOpen && (
                      <p role="status" className="text-center text-sm text-muted-foreground">
                        Debes abrir la caja antes de confirmar una venta.
                      </p>
                    )}
                  </CardContent>
                </Card>
              </section>
            )}

            {activeModule === 'apartados' && (
              <GestionApartados adminUserId={adminUserId} />
            )}

            {activeModule === 'inventory' && (
              <section className="grid gap-6">
                <Card className="rounded-lg">
                  <CardHeader>
                    <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <CardTitle>Control de inventario</CardTitle>
                      <CardDescription>Búsqueda, alertas y ajustes rápidos de stock.</CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <Button variant="outline" asChild>
                        <Link href="/stock-minimo">Stock mínimo</Link>
                      </Button>
                    </div>
                  </div>                  
                  </CardHeader>
                  <CardContent>
                    <div className="mb-4 flex flex-wrap items-center gap-3">
                      <div className="relative w-full max-w-md">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          value={inventorySearch}
                          onChange={(event) => setInventorySearch(event.target.value)}
                          placeholder="Buscar por nombre, SKU o categoría"
                          className="pl-9"
                        />
                      </div>
                      <DialogoSelectorTipoAlta />
                    </div>

                    {inventory.top}
                    <Table className="admin-list">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Artículo</TableHead>
                          <TableHead>Categoría</TableHead>
                          <TableHead>Ubicación</TableHead>
                          <TableHead>Stock</TableHead>
                          <TableHead>Mínimo</TableHead>
                          <TableHead>Costo</TableHead>
                          <TableHead>Ajuste</TableHead>
                          <TableHead>Editar y estado</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {inventarioLoading ? (
                          <TableRow>
                            <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                              Cargando inventario…
                            </TableCell>
                          </TableRow>
                        ) : inventoryError ? (
                          <TableRow>
                            <TableCell colSpan={8} className="py-8 text-center">
                              <p role="alert" className="text-sm">No se pudo cargar el inventario.</p>
                              <Button variant="outline" size="sm" className="mt-3" onClick={cargarInventario}>Reintentar</Button>
                            </TableCell>
                          </TableRow>
                        ) : filteredInventory.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                              {inventorySearch ? 'Sin resultados para la búsqueda.' : 'No hay artículos en inventario.'}
                            </TableCell>
                          </TableRow>
                        ) : inventory.rows.map((item) => (
                          <TableRow key={`${item.type}:${item.id}`}>
                            <TableCell data-label="Artículo">
                              <div className="font-medium">{item.name}</div>
                              <div className="text-xs text-muted-foreground">{item.sku}</div>
                            </TableCell>
                            <TableCell data-label="Categoría">{item.category}</TableCell>
                            <TableCell data-label="Ubicación">{item.location}</TableCell>
                            <TableCell data-label="Stock">
                              <Badge variant={item.stock <= item.min ? 'destructive' : 'secondary'}>
                                {item.stock}
                              </Badge>
                            </TableCell>
                            <TableCell data-label="Mínimo">{item.min}</TableCell>
                            <TableCell data-label="Costo">{formatPrice(item.cost)}</TableCell>
                            <TableCell data-label="Ajuste">
                              <DialogoAjusteStock
                                item={{
                                  id: item.id,
                                  type: item.type,
                                  name: item.name,
                                  sku: item.sku,
                                  stock: item.stock,
                                }}
                                onAjusteRealizado={cargarInventario}
                              />
                            </TableCell>
                            <TableCell data-label="Editar y estado">
                              <div className="flex flex-wrap items-center gap-2">
                                <Button size="icon-sm" variant="outline" asChild>
                                  <Link
                                    aria-label={`Editar ${item.name}`}
                                    href={item.type === 'animal'
                                      ? `/inventario/modificar-lote/${item.id}`
                                      : `/inventario/editar-producto/${item.id}`}
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Link>
                                </Button>
                                <Switch
                                  aria-label={`Disponibilidad de ${item.name}`}
                                  checked={item.active}
                                  disabled={isChangingCatalog}
                                  onCheckedChange={(active) => handleInventoryVisibility(item, active)}
                                />
                                <span className="text-xs text-muted-foreground">{item.active ? 'Activo' : 'Inactivo'}</span>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    {inventory.controls}
                  </CardContent>
                </Card>
              </section>
            )}

            {activeModule === 'orders' && (
              <section className="grid gap-6">
                {/* Tabs */}
                <div className="flex gap-2 border-b pb-1">
                  <button
                    type="button"
                    onClick={() => setActiveOrdersTab('comprobantes')}
                    className={[
                      'relative px-4 py-2 text-sm font-medium transition-colors',
                      activeOrdersTab === 'comprobantes'
                        ? 'border-b-2 border-primary text-primary'
                        : 'text-muted-foreground hover:text-foreground',
                    ].join(' ')}
                  >
                    Comprobantes de pago
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveOrdersTab('historial')}
                    className={[
                      'px-4 py-2 text-sm font-medium transition-colors',
                      activeOrdersTab === 'historial'
                        ? 'border-b-2 border-primary text-primary'
                        : 'text-muted-foreground hover:text-foreground',
                    ].join(' ')}
                  >
                    Historial de ventas
                  </button>
                </div>

                {/* Tab: Comprobantes de pago */}
                {activeOrdersTab === 'comprobantes' && (
                  <PaymentProofValidator adminUserId={adminUserId} />
                )}

                {/* Tab: Historial de ventas */}
                {activeOrdersTab === 'historial' && (
                  <OrderHistoryPanel
                    orders={orders}
                    salesError={salesError}
                    summary={summary}
                    onOrderUpdated={handleOrderUpdated}
                  />
                )}
              </section>
            )}

            {activeModule === 'returns' && (
              <section className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
                <Card className="rounded-lg">
                  <CardHeader>
                    <CardTitle>Solicitudes de devolución</CardTitle>
                    <CardDescription>Revisa solicitudes y actualiza el estado de reembolso.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {returns.top}
                    {returnRequestsList.length === 0 ? (
                      <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
                        No hay solicitudes de devolución pendientes o aprobadas.
                      </div>
                    ) : (
                      <Table className="admin-list">
                        <TableHeader>
                          <TableRow>
                            <TableHead>Pedido</TableHead>
                            <TableHead>Cliente</TableHead>
                            <TableHead>Solicitado</TableHead>
                            <TableHead>Monto</TableHead>
                            <TableHead>Estado</TableHead>
                            <TableHead>Pago</TableHead>
                            <TableHead>Acción</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {returns.rows.map((request) => (
                            <TableRow key={request.id}>
                              <TableCell data-label="Pedido">
                                <div className="font-medium">{request.orderNumber}</div>
                                <div className="text-xs text-muted-foreground">{request.customer}</div>
                              </TableCell>
                              <TableCell data-label="Cliente">{request.customer}</TableCell>
                              <TableCell data-label="Solicitado">{formatDateTime(request.requestedAt)}</TableCell>
                              <TableCell data-label="Monto">{formatPrice(request.refundAmount)}</TableCell>
                              <TableCell data-label="Estado">
                                <Badge
                                  variant={
                                    request.requestStatus === 'Aprobada'
                                      ? 'secondary'
                                      : request.requestStatus === 'Rechazada'
                                        ? 'destructive'
                                        : 'outline'
                                  }
                                >
                                  {request.requestStatus}
                                </Badge>
                              </TableCell>
                              <TableCell data-label="Pago">{request.paymentStatus}</TableCell>
                              <TableCell data-label="Acción">
                                <div className="flex flex-wrap gap-2">
                                  {request.requestStatus === 'Pendiente' && (
                                    <>
                                      <Button size="sm" onClick={() => updateReturnRequestStatus(request.id, 'Aprobada')}>
                                        Aprobar
                                      </Button>
                                      <Button size="sm" variant="destructive" onClick={() => updateReturnRequestStatus(request.id, 'Rechazada')}>
                                        Rechazar
                                      </Button>
                                    </>
                                  )}
                                  {request.requestStatus !== 'Pendiente' && (
                                    <span className="text-xs text-muted-foreground">Sin acciones disponibles</span>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                    {returns.controls}
                  </CardContent>
                </Card>

                <Card className="rounded-lg">
                  <CardHeader>
                    <CardTitle>Resumen de devoluciones</CardTitle>
                    <CardDescription>Indicadores de solicitudes por estado y monto de reembolsos.</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-4">
                    <OverviewCard
                      title="Pendientes"
                      value={String(returnSummary.pending)}
                      icon={Repeat}
                      detail="Solicitudes que requieren revisión."
                    />
                    <OverviewCard
                      title="Aprobadas"
                      value={String(returnSummary.approved)}
                      icon={CheckCircle}
                      detail="Reembolsos ya procesados."
                    />
                    <OverviewCard
                      title="Rechazadas"
                      value={String(returnSummary.rejected)}
                      icon={XCircle}
                      detail="Solicitudes que no proceden."
                    />
                    <MetricCard
                      title="Total reembolsado"
                      value={formatPrice(returnSummary.totalRefund)}
                      detail="Monto acumulado en devoluciones."
                    />
                  </CardContent>
                </Card>
              </section>
            )}

            {activeModule === 'production' && (
              <section className="grid gap-6">
                <Card className="rounded-lg">
                  <CardHeader>
                    <CardTitle>Órdenes de producción</CardTitle>
                    <CardDescription>
                      Gestión completa de peceras personalizadas: cotizaciones, fabricación y entregas.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-lg border p-4">
                        <p className="text-sm text-muted-foreground">En producción</p>
                        <p className="mt-2 text-2xl font-semibold">
                          {productionReport?.resumen.enProduccion ?? 0}
                        </p>
                      </div>
                      <div className="rounded-lg border p-4">
                        <p className="text-sm text-muted-foreground">Listas para entrega</p>
                        <p className="mt-2 text-2xl font-semibold">
                          {productionReport?.resumen.listasParaEntrega ?? 0}
                        </p>
                      </div>
                      <div className="rounded-lg border p-4">
                        <p className="text-sm text-muted-foreground">Cotizaciones abiertas</p>
                        <p className="mt-2 text-2xl font-semibold">
                          {productionReport?.resumen.cotizacionesAbiertas ?? 0}
                        </p>
                      </div>
                    </div>
                    <Button asChild className="w-full sm:w-auto">
                      <Link href="/dashboard/ordenes-produccion">
                        <Factory className="h-4 w-4" />
                        Ver todas las órdenes de producción
                      </Link>
                    </Button>
                    <Button variant="outline" asChild className="w-full sm:w-auto">
                      <Link href="/dashboard/ordenes-produccion/reporte">
                        <FileText className="h-4 w-4" />
                        Ver reporte de producción
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              </section>
            )}

            {activeModule === 'customers' && (
              <section className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
                <Card className="rounded-lg">
                  <CardHeader>
                    <CardTitle>Clientes</CardTitle>
                    <CardDescription>Base de datos real de clientes registrados desde mostrador o panel interno.</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-3">
                    {customersError && (
                      <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
                        No se pudo cargar la base de clientes. Detalle: {customersError}
                      </div>
                    )}
                    <Input aria-label="Buscar clientes" placeholder="Nombre, correo o teléfono" value={customerSearch}
                      onChange={event => setCustomerSearch(event.target.value)} />
                    {clients.top}
                    {matchingCustomers.length === 0 ? (
                      <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
                        {customerSearch ? 'Sin coincidencias.' : 'Aún no hay clientes registrados en la base interna.'}
                      </div>
                    ) : (
                      clients.rows.map((customer) => (
                        <div key={customer.id} className="rounded-lg border p-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-medium text-foreground">{customer.fullName}</p>
                            <Badge variant={customer.suspendedAt ? 'destructive' : 'secondary'}>{customer.suspendedAt ? 'Suspendido' : 'Cliente'}</Badge>
                          </div>
                          <div className="mt-2 grid gap-1 text-sm text-muted-foreground">
                            <p>{customer.email || 'Sin correo registrado'}</p>
                            <p>{customer.phone || 'Sin teléfono registrado'}</p>
                            <p>Creado: {formatDateTime(customer.createdAt)}</p>
                            {customer.notes && <p>Nota: {customer.notes}</p>}
                          </div>
                          <CustomerContactControls customer={customer} onChange={(updated) => {
                            setCustomerRecords((records) => records.map((record) => record.id === updated.id ? updated : record))
                            setPosCustomers(null)
                            setPosCustomerId('')
                          }} />
                        </div>
                      ))
                    )}
                    {clients.controls}
                  </CardContent>
                </Card>

                <Card className="rounded-lg">
                  <CardHeader>
                    <CardTitle>Registrar nuevo cliente</CardTitle>
                    <CardDescription>Captura datos personales y de contacto para futuras ventas y seguimiento.</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="grid gap-2">
                        <Label htmlFor="customer-first-name">Nombre</Label>
                        <Input
                          id="customer-first-name"
                          value={customerForm.firstName}
                          onChange={(event) => handleCustomerFieldChange('firstName', event.target.value)}
                          placeholder="Adrian"
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="customer-last-name">Apellido</Label>
                        <Input
                          id="customer-last-name"
                          value={customerForm.lastName}
                          onChange={(event) => handleCustomerFieldChange('lastName', event.target.value)}
                          placeholder="Avillalobos"
                        />
                      </div>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="grid gap-2">
                        <Label htmlFor="customer-email">Correo</Label>
                        <Input
                          id="customer-email"
                          type="email"
                          value={customerForm.email}
                          onChange={(event) => handleCustomerFieldChange('email', event.target.value)}
                          placeholder="cliente@ejemplo.com"
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="customer-phone">Teléfono</Label>
                        <Input
                          id="customer-phone"
                          value={customerForm.phone}
                          onChange={(event) => handleCustomerFieldChange('phone', event.target.value)}
                          placeholder="8888-8888"
                        />
                      </div>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="customer-notes">Notas</Label>
                      <Textarea
                        id="customer-notes"
                        value={customerForm.notes}
                        onChange={(event) => handleCustomerFieldChange('notes', event.target.value)}
                        placeholder="Preferencias, observaciones o contexto comercial..."
                      />
                    </div>
                    {customerSuggestions.length > 0 && (
                      <div className="rounded-lg border p-4 text-sm text-muted-foreground">
                        Clientes registrados: {customerSuggestions.slice(0, 4).join(', ')}
                      </div>
                    )}
                    <Button onClick={handleCreateCustomer} disabled={isSavingCustomer}>
                      <Users className="h-4 w-4" />
                      {isSavingCustomer ? 'Guardando cliente...' : 'Guardar ficha de cliente'}
                    </Button>
                    <ActionRow icon={Users} title="Crear ficha de cliente" detail="Registro real desde el panel del vendedor." />
                    <Link href="/credito">
                      <ActionRow
                        icon={Wallet}
                        title="Consultar crédito"
                        detail="Buscar cliente y revisar saldo pendiente."
                      />
                    </Link>
                    <ActionRow icon={Store} title="Registrar apartado" detail="Separar producto con anticipo." />
                    <ActionRow icon={Activity} title="Seguimiento" detail="Clientes con cotizacion o recompra." />
                  </CardContent>
                </Card>
              </section>
            )}

            {activeModule === 'credits' && (
              <CreditManagement />
            )}

            {activeModule === 'reports' && (
              <section className="grid gap-6">
                <Card className="rounded-lg">
                  <CardHeader>
                    <CardTitle>Generar reportes</CardTitle>
                    <CardDescription>Accede a reportes importantes de crédito, mortalidad e inventario.</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    <Button asChild>
                      <Link href="/credito" className="w-full justify-center">
                        <Wallet className="mr-2 h-4 w-4" />
                        Ver reporte de crédito
                      </Link>
                    </Button>
                    <Button variant="outline" asChild>
                      <Link href="/reporte-mortalidad" className="w-full justify-center">
                        <FileText className="mr-2 h-4 w-4" />
                        Reporte mortalidad
                      </Link>
                    </Button>
                    <Button variant="outline" asChild>
                      <Link href="/mortalidad" className="w-full justify-center">
                        <Activity className="mr-2 h-4 w-4" />
                        Gráficos mortalidad
                      </Link>
                    </Button>
                    <Button variant="outline" asChild>
                      <Link href="/inventario/imprimir-reporte" className="w-full justify-center">
                        <Printer className="mr-2 h-4 w-4" />
                        Imprimir reporte de inventario
                      </Link>
                    </Button>
                    <Button variant="outline" asChild>
                      <Link href="/dashboard/ordenes-produccion/reporte" className="w-full justify-center">
                        <Factory className="mr-2 h-4 w-4" />
                        Reporte de producción
                      </Link>
                    </Button>
                  </CardContent>
                </Card>

                <SalesDetailedReport sales={orders} />

                <div className="grid gap-6 xl:grid-cols-2">
                  <Card className="rounded-lg">
                    <CardHeader>
                      <CardTitle>Ventas por fecha</CardTitle>
                      <CardDescription>Identifica tendencias de ingresos en periodos recientes.</CardDescription>
                    </CardHeader>
                    <CardContent className="h-[320px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={salesTimeline} margin={{ top: 16, right: 12, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="date" tickFormatter={(date: string) => date.slice(5).split('-').reverse().join('/')} tick={{ fill: '#64748b', fontSize: 12 }} />
                          <YAxis tick={{ fill: '#64748b', fontSize: 12 }} />
                          <Tooltip
                            contentStyle={{ borderRadius: 12, borderColor: '#cbd5e1', backgroundColor: '#ffffff' }}
                          />
                          <Line type="monotone" dataKey="total" stroke="#0f766e" strokeWidth={3} dot={{ r: 3, strokeWidth: 2, fill: '#0f766e' }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </CardContent>
                  </Card>

                  <Card className="rounded-lg">
                    <CardHeader>
                      <CardTitle>Ventas por canal</CardTitle>
                      <CardDescription>Distribución de facturación entre POS, online y teléfono.</CardDescription>
                    </CardHeader>
                    <CardContent className="h-[320px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={salesByChannel} margin={{ top: 16, right: 12, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="channel" tick={{ fill: '#64748b', fontSize: 12 }} />
                          <YAxis tick={{ fill: '#64748b', fontSize: 12 }} />
                          <Tooltip
                            contentStyle={{ borderRadius: 12, borderColor: '#cbd5e1', backgroundColor: '#ffffff' }}
                          />
                          <Bar dataKey="total" fill="#2563eb" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </CardContent>
                  </Card>
                </div>

                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <MetricCard
                    title="Ventas del día"
                    value={formatPrice(summary.totalSalesToday)}
                    detail={`${summary.transactionsToday} transacciones pagadas`}
                  />
                  <MetricCard
                    title="Ticket promedio"
                    value={formatPrice(summary.averageTicketToday)}
                    detail="Promedio de compra del día"
                  />
                  <MetricCard
                    title="Canal POS"
                    value={String(summary.posSalesToday)}
                    detail="Ventas en mostrador hoy"
                  />
                  <MetricCard
                    title="Canal online"
                    value={String(summary.onlineSalesToday)}
                    detail="Ventas e-commerce hoy"
                  />
                </div>

                <Card className="rounded-lg">
                  <CardHeader>
                    <CardTitle>Productos más vendidos</CardTitle>
                    <CardDescription>Optimiza inventario y promociones con los artículos que más se venden.</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-3">
                    {topSellingProducts.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No hay datos de productos vendidos.</p>
                    ) : (
                      <div className="space-y-3">
                        {topSellingProducts.map((product, index) => (
                          <div key={product.productId} className="flex items-center justify-between rounded-lg border p-3">
                            <div>
                              <p className="font-medium text-foreground">{index + 1}. {product.name}</p>
                              <p className="text-xs text-muted-foreground">{product.sku}</p>
                            </div>
                            <div className="text-right">
                              <p className="font-semibold text-foreground">{product.soldQuantity} unidades</p>
                              <p className="text-xs text-muted-foreground">{formatPrice(product.revenue)}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
                <Card className="rounded-lg">
                  <CardHeader>
                    <CardTitle>Indicadores del sistema</CardTitle>
                    <CardDescription>Vista resumida para toma de decisiones administrativas.</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-3 md:grid-cols-2">
                    <ReportLine title="Ventas POS vs online" value={`${summary.posSalesToday} / ${summary.onlineSalesToday}`} />
                    <ReportLine title="Pendientes" value={`${summary.pendingOrders} pedidos requieren seguimiento`} />
                    <ReportLine title="Ticket promedio" value={formatPrice(summary.averageTicketToday)} />
                    <ReportLine title="Ventas confirmadas hoy" value={`${summary.transactionsToday} operaciones registradas`} />
                  </CardContent>
                </Card>
              </section>
            )}

            {activeModule === 'settings' && (
              <section className="grid gap-6 lg:grid-cols-2">
                <Card className="rounded-lg">
                  <CardHeader>
                    <CardTitle>Configuración operativa</CardTitle>
                    <CardDescription>
                      Al guardar, ambas pantallas de POS usarán el mismo impuesto. Revisá el porcentaje antes de confirmar. El monto sugerido rige desde la próxima apertura.
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="grid gap-3">
                    {settingsReady === null ? <p>Cargando configuración…</p> : settingsReady
                      ? <PosSettingsForm initial={settings} onSaved={applySettings} />
                      : <p role="alert">No se pudo cargar la configuración. Verificá la conexión y la migración 023.</p>}
                    <div className="pt-2">
                      <Button variant="outline" asChild>
                        <Link href="/admin/marketing">
                          Marketing Digital
                        </Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>

              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}

function getModuleTitle(module: ModuleKey) {
  const titles: Record<ModuleKey, string> = {
    overview: 'Centro de administración',
    pos: 'Punto de venta',
    apartados: 'Apartados',
    inventory: 'Inventario y catálogo',
    orders: 'Pedidos y operación e-commerce',
    returns: 'Devoluciones y reembolsos',
    production: 'Producción de peceras',
    customers: 'Clientes y créditos',
    credits: 'Gestión crediticia',
    reports: 'Reportes y control',
    settings: 'Configuración del sistema',
  }

  return titles[module]
}

function getModuleDescription(module: ModuleKey) {
  const descriptions: Record<ModuleKey, string> = {
    overview: 'Vista principal del sistema con alertas, prioridades y estado operativo.',
    pos: 'Frontend para caja, carrito del vendedor, descuentos, apartados y pagos.',
    apartados: 'Crear, consultar, cobrar y cancelar apartados; alertas de vencimiento y comprobantes.',
    inventory: 'Módulo de control de stock, costos, alertas y ajustes manuales.',
    orders: 'Seguimiento de pedidos por canal, estados y cumplimiento.',
    returns: 'Gestiona solicitudes de devolución y el estado de reembolso.',
    production: 'Tablero de fabricación y avances de proyectos personalizados.',
    customers: 'Panel para perfiles, segmentación, saldos y seguimiento.',
    credits: 'Registro, edición, eliminación y consulta de créditos para clientes.',
    reports: 'KPIs y tendencias para decidir rápido.',
    settings: 'Parámetros necesarios para convertir esta demo en sistema real.',
  }

  return descriptions[module]
}

function OverviewCard({
  title,
  value,
  detail,
  icon: Icon,
}: {
  title: string
  value: string
  detail: string
  icon: React.ComponentType<{ className?: string }>
}) {
  return (
    <Card className="rounded-lg">
      <CardHeader className="flex-row items-start justify-between space-y-0">
        <div>
          <CardDescription>{title}</CardDescription>
          <CardTitle className="mt-2 text-2xl">{value}</CardTitle>
        </div>
        <div className="rounded-lg bg-primary/10 p-2 text-primary">
          <Icon className="h-5 w-5" />
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  )
}

function MetricCard({ title, value, detail }: { title: string; value: string; detail: string }) {
  return (
    <Card className="rounded-lg">
      <CardHeader>
        <CardDescription>{title}</CardDescription>
        <CardTitle className="text-2xl">{value}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  )
}

function FlowRow({
  icon: Icon,
  title,
  description,
  progress,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  description: string
  progress: number
}) {
  return (
    <div className="rounded-lg border p-4">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-secondary p-2 text-secondary-foreground">
          <Icon className="h-5 w-5" />
        </div>
        <div className="flex-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-medium text-foreground">{title}</h3>
            <Badge variant="outline">{progress}%</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          <div className="mt-3">
            <Progress value={progress} />
          </div>
        </div>
      </div>
    </div>
  )
}

function AlertRow({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="rounded-lg border p-4">
      <p className="font-medium text-foreground">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
    </div>
  )
}

function ActionRow({
  icon: Icon,
  title,
  detail,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  detail: string
}) {
  return (
    <div className="flex items-start gap-3 rounded-lg border p-4">
      <div className="rounded-lg bg-muted p-2 text-foreground">
        <Icon className="h-4 w-4" />
      </div>
      <div>
        <p className="font-medium text-foreground">{title}</p>
        <p className="text-sm text-muted-foreground">{detail}</p>
      </div>
    </div>
  )
}

function ReportLine({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-lg border p-4">
      <p className="text-sm text-muted-foreground">{title}</p>
      <p className="mt-2 font-medium text-foreground">{value}</p>
    </div>
  )
}
