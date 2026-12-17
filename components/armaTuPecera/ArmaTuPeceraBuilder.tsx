'use client'

import { formatDate } from '@/lib/format'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle, Droplet, Package, Settings, Waves } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/actions/button'
import { TANK_SIZES } from '@/lib/aquarium-data'
import type { AquariumSelection } from '@/lib/aquarium-quote'
import { useCart } from '@/lib/cart-context'
import { StepSection } from './StepSection'
import { CatalogStep } from './CatalogStep'
import { FishCard, ProductCard } from './cards'
import { ResumenSidebar } from './ResumenSidebar'
import { VistaPecera3D } from './VistaPecera3D'
import { CustomPeceraCard } from './CustomPeceraCard'
import {
  CUSTOM_PECERA_ID,
  CUSTOM_PRICE_NOTE,
  customTankOnly,
  DEFAULT_CUSTOM_DIMENSIONS,
  DEFAULT_CUSTOM_GLASS_TYPE,
  accessoryAvailability,
  buildAquariumBudget,
  customPecera,
  equipmentAvailability,
  fishAvailability,
  fishLimit,
  lightAvailability,
  litersUsed,
  tankAvailability,
  type FishSelection,
} from './rules'
import { formatColones } from './data'
import type {
  AquariumCatalog,
  AquariumMode,
  ArmaTuPeceraState,
  CustomPeceraDimensions,
  Equipo,
  Fish,
  Iluminacion,
  Pecera,
  WaterType,
} from './types'

const DRAFT_STORAGE_KEY = 'arma-tu-pecera-draft'

const INITIAL_STATE: ArmaTuPeceraState = {
  mode: null,
  waterType: null,
  selectedPeceraId: null,
  selectedFiltroId: null,
  selectedIluminacionId: null,
  accesoriosSeleccionados: {},
  fishQuantities: {},
}

function selectedFish(quantities: Record<string, number>, peces: Fish[]): FishSelection[] {
  return Object.entries(quantities).flatMap(([id, quantity]) => {
    const fish = peces.find(item => item.id === id)
    return fish && quantity > 0 ? [{ fish, quantity }] : []
  })
}

/** Recupera un borrador y descarta lo que ya no se ofrece o no tiene existencias. */
function restoreDraft(draft: Partial<ArmaTuPeceraState>, catalog: AquariumCatalog) {
  const available = (id: string | null | undefined, items: { id: string; stock: number }[]) =>
    id && items.some(item => item.id === id && item.stock > 0) ? id : null

  const isCustom = draft.selectedPeceraId === CUSTOM_PECERA_ID
  const peceraId = isCustom
    ? CUSTOM_PECERA_ID
    : available(draft.selectedPeceraId, draft.mode === 'prediseno' ? catalog.kits : catalog.peceras)
  const accesorios = Object.keys(draft.accesoriosSeleccionados ?? {}).filter(id => draft.accesoriosSeleccionados?.[id])
  const peces = Object.entries(draft.fishQuantities ?? {})

  const state: ArmaTuPeceraState = { ...INITIAL_STATE, ...draft, selectedPeceraId: peceraId }
  // Sin pecera no se puede revisar la compatibilidad de lo demás.
  state.selectedFiltroId = peceraId && available(draft.selectedFiltroId, catalog.filtros)
  state.selectedIluminacionId = peceraId && available(draft.selectedIluminacionId, catalog.luces)
  state.accesoriosSeleccionados = Object.fromEntries(
    accesorios.filter(id => peceraId && available(id, catalog.accesorios)).map(id => [id, true]),
  )
  state.fishQuantities = Object.fromEntries(peces.flatMap(([id, quantity]) => {
    const stock = peceraId ? catalog.peces.find(fish => fish.id === id)?.stock ?? 0 : 0
    return stock > 0 ? [[id, Math.min(quantity, stock)]] : []
  }))

  const adjusted = state.selectedPeceraId !== (draft.selectedPeceraId ?? null) ||
    state.selectedFiltroId !== (draft.selectedFiltroId ?? null) ||
    state.selectedIluminacionId !== (draft.selectedIluminacionId ?? null) ||
    Object.keys(state.accesoriosSeleccionados).length !== accesorios.length ||
    peces.some(([id, quantity]) => state.fishQuantities[id] !== quantity)

  return { state, adjusted }
}

const DRAFT_ADJUSTED = 'Quitamos de tu configuración lo que ya no está disponible.'

/** Pasos que se pliegan. El de modo queda siempre abierto. */
type StepKey = 'agua' | 'pecera' | 'filtro' | 'luz' | 'accesorios' | 'peces'
/** Qué paso abrir después del próximo render, cuando el estado ya está al día. */
type StepNav = { after: StepKey } | { first: true }

const stepDomId = (key: StepKey) => `paso-${key}`
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

export function ArmaTuPeceraBuilder({ catalog }: { catalog: AquariumCatalog }) {
  const { items: cartItems, addItem, addAquariumQuote, openCart } = useCart()
  const [state, setState] = useState<ArmaTuPeceraState>(INITIAL_STATE)
  const [hasDraft, setHasDraft] = useState(false)
  // Solo un paso abierto a la vez.
  const [openStep, setOpenStep] = useState<StepKey | null>(null)
  const [stepNav, setStepNav] = useState<StepNav | null>(null)
  // Paso al que bajar cuando termine de abrirse.
  const pendingScroll = useRef<{ key: StepKey; onlyIfHidden: boolean } | null>(null)

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY)
      if (!saved) return

      const draft = JSON.parse(saved) as Partial<ArmaTuPeceraState>
      if (!draft || typeof draft !== 'object') return

      const restored = restoreDraft(draft, catalog)
      setState(restored.state)
      setStepNav({ first: true })
      setHasDraft(true)
      // El <Toaster> del layout se monta después de este efecto.
      const timer = setTimeout(() => {
        toast.success('Se cargó tu última configuración guardada.')
        if (restored.adjusted) toast.warning(DRAFT_ADJUSTED)
      }, 0)
      return () => clearTimeout(timer)
    } catch {
      localStorage.removeItem(DRAFT_STORAGE_KEY)
    }
    // Solo al entrar: si el catálogo se refresca, no debe pisar lo que el cliente está armando.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const customDimensions = state.customDimensions ?? DEFAULT_CUSTOM_DIMENSIONS
  const customGlassType = state.customGlassType ?? DEFAULT_CUSTOM_GLASS_TYPE
  const customAquarium = useMemo(
    () => customPecera(customDimensions, customGlassType),
    [customDimensions, customGlassType],
  )
  const { waterType } = state
  const isKit = state.mode === 'prediseno'
  const isCustom = state.selectedPeceraId === CUSTOM_PECERA_ID
  const selectedPecera = isCustom
    ? customAquarium
    : (isKit ? catalog.kits : catalog.peceras).find(item => item.id === state.selectedPeceraId) ?? null
  const selectedFiltro = catalog.filtros.find(item => item.id === state.selectedFiltroId) ?? null
  const selectedIluminacion = catalog.luces.find(item => item.id === state.selectedIluminacionId) ?? null
  const accesoriosActivos = catalog.accesorios.filter(item => state.accesoriosSeleccionados[item.id])
  const availableFish = useMemo(
    () => catalog.peces.filter(fish => fish.waterType === waterType),
    [catalog.peces, waterType],
  )
  const fishItems = useMemo(
    () => selectedFish(state.fishQuantities, catalog.peces),
    [catalog.peces, state.fishQuantities],
  )

  const litrosBase = selectedPecera?.litros ?? 0
  const litrosUsados = litersUsed(fishItems)
  const totalPeces = fishItems.reduce((sum, item) => sum + item.quantity, 0)
  const total = [selectedPecera, selectedFiltro, selectedIluminacion, ...accesoriosActivos]
    .reduce((sum, item) => sum + (item?.price ?? 0), 0) +
    fishItems.reduce((sum, { fish, quantity }) => sum + fish.price * quantity, 0)
  const faltaFiltro = !isKit && !selectedFiltro && totalPeces > 0

  const handleSaveDraft = useCallback(() => {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(state))
      setHasDraft(true)
      toast.success('Configuración guardada. Puedes completarla después.')
    } catch {
      toast.error('No se pudo guardar la configuración.')
    }
  }, [state])

  const handleLoadDraft = useCallback(() => {
    try {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY)
      if (!saved) {
        setHasDraft(false)
        toast.error('No hay configuración guardada.')
        return
      }

      const draft = JSON.parse(saved) as Partial<ArmaTuPeceraState>
      const restored = restoreDraft(draft, catalog)
      setState(restored.state)
      setStepNav({ first: true })
      setHasDraft(true)
      toast.success('Configuración guardada cargada correctamente.')
      if (restored.adjusted) toast.warning(DRAFT_ADJUSTED)
    } catch {
      localStorage.removeItem(DRAFT_STORAGE_KEY)
      setHasDraft(false)
      toast.error('No se pudo cargar la configuración guardada.')
    }
  }, [catalog])

  const handleClearDraft = useCallback(() => {
    localStorage.removeItem(DRAFT_STORAGE_KEY)
    setHasDraft(false)
    toast.success('Se borró la configuración guardada.')
  }, [])

  /** Cierra el paso; después del render se abre el siguiente que no esté bloqueado. */
  const closeStep = (key: StepKey) => {
    setOpenStep(null)
    setStepNav({ after: key })
  }

  /** Abre o cierra un paso a mano (la línea del paso cerrado o el título del abierto). */
  const toggleStep = (key: StepKey) => {
    if (openStep === key) {
      setOpenStep(null)
      return
    }
    // Al cerrarse el que estaba abierto arriba, este puede quedar fuera de la vista.
    pendingScroll.current = { key, onlyIfHidden: true }
    setOpenStep(key)
  }

  const foldProps = (key: StepKey) => ({
    id: stepDomId(key),
    collapsible: true,
    open: openStep === key,
    onToggle: () => toggleStep(key),
  })

  const doneOrSkip = (key: StepKey, hasSelection: boolean) => (
    <Button type="button" variant={hasSelection ? 'default' : 'outline'} onClick={() => closeStep(key)}>
      {hasSelection ? 'Listo' : 'Omitir'}
    </Button>
  )

  const handleSelectMode = (mode: AquariumMode) => {
    setState({ ...INITIAL_STATE, mode })
    setStepNav({ first: true })
  }

  const handleSelectWaterType = (wt: WaterType) => {
    setState(prev => ({
      ...prev,
      waterType: wt,
      selectedPeceraId: null,
      selectedFiltroId: null,
      selectedIluminacionId: null,
      accesoriosSeleccionados: {},
      fishQuantities: {},
    }))
    closeStep('agua')
  }

  const handleSelectPecera = (id: string) => {
    setState(prev => prev.selectedPeceraId === id ? prev : {
      ...prev,
      selectedPeceraId: id,
      selectedFiltroId: null,
      selectedIluminacionId: null,
      accesoriosSeleccionados: {},
      fishQuantities: {},
    })
    // La pecera a la medida sigue abierta para escribir medidas y vidrio: se cierra con "Listo".
    if (id !== CUSTOM_PECERA_ID) closeStep('pecera')
  }

  const handleSelectFiltro = (id: string) => {
    const deselecting = state.selectedFiltroId === id
    setState(prev => ({ ...prev, selectedFiltroId: prev.selectedFiltroId === id ? null : id }))
    if (!deselecting) closeStep('filtro')
  }

  const handleSelectIluminacion = (id: string) => {
    const deselecting = state.selectedIluminacionId === id
    setState(prev => ({
      ...prev,
      selectedIluminacionId: prev.selectedIluminacionId === id ? null : id,
    }))
    if (!deselecting) closeStep('luz')
  }

  const handleToggleAccesorio = (id: string) =>
    setState(prev => ({
      ...prev,
      accesoriosSeleccionados: {
        ...prev.accesoriosSeleccionados,
        [id]: !prev.accesoriosSeleccionados[id],
      },
    }))

  const handleFishQty = (fish: Fish, delta: 1 | -1) =>
    setState(prev => {
      const selected = selectedFish(prev.fishQuantities, catalog.peces)
      const current = prev.fishQuantities[fish.id] ?? 0
      if (delta > 0 && (
        current >= fishLimit(fish, litrosBase, selected) ||
        fishAvailability(fish, litrosBase, selected).status === 'blocked'
      )) return prev
      const quantities = { ...prev.fishQuantities, [fish.id]: current + delta }
      if (quantities[fish.id] <= 0) delete quantities[fish.id]
      return { ...prev, fishQuantities: quantities }
    })

  // Quitar el agua o la pecera desde el resumen vuelve a abrir el primer paso pendiente.
  const handleRemoveWaterType = () => {
    setState(prev => ({
      ...prev,
      waterType: null,
      selectedPeceraId: null,
      selectedFiltroId: null,
      selectedIluminacionId: null,
      accesoriosSeleccionados: {},
      fishQuantities: {},
    }))
    setStepNav({ first: true })
  }
  const handleRemovePecera = () => {
    setState(prev => ({
      ...prev,
      selectedPeceraId: null,
      selectedFiltroId: null,
      selectedIluminacionId: null,
      accesoriosSeleccionados: {},
      fishQuantities: {},
    }))
    setStepNav({ first: true })
  }
  const handleRemoveFiltro = () =>
    setState(prev => ({ ...prev, selectedFiltroId: null }))
  const handleRemoveIluminacion = () =>
    setState(prev => ({ ...prev, selectedIluminacionId: null }))
  const handleRemoveAccesorio = (accesorioId: string) =>
    setState(prev => {
      const accesoriosSeleccionados = { ...prev.accesoriosSeleccionados }
      delete accesoriosSeleccionados[accesorioId]
      return { ...prev, accesoriosSeleccionados }
    })
  const handleRemoveFish = (fishId: string) =>
    setState(prev => {
      const quantities = { ...prev.fishQuantities }
      delete quantities[fishId]
      return { ...prev, fishQuantities: quantities }
    })
  const handleClear = () => {
    setState(INITIAL_STATE)
    setStepNav({ first: true })
  }
  const handlePrint = () => window.print()

  // No quita lo elegido mientras el cliente escribe una medida: lo que deje de
  // servir se marca en su apartado y en el resumen.
  function handleDimensionChange(key: keyof CustomPeceraDimensions, value: number) {
    setState(current => ({
      ...current,
      customDimensions: { ...(current.customDimensions ?? DEFAULT_CUSTOM_DIMENSIONS), [key]: value },
    }))
  }

  const selection: AquariumSelection | null = state.mode && state.waterType && state.selectedPeceraId
    ? {
        mode: state.mode,
        waterType: state.waterType,
        peceraId: state.selectedPeceraId,
        filtroId: state.selectedFiltroId,
        iluminacionId: state.selectedIluminacionId,
        accesorioIds: accesoriosActivos.map(accesorio => accesorio.id),
        peces: state.fishQuantities,
        ...(isCustom && { customDimensions, customGlassType }),
      }
    : null
  const budget = selection ? buildAquariumBudget(selection, catalog) : null

  /**
   * La pecera a la medida se solicita a la tienda y lleva solo la pecera. El
   * filtro, la luz, los accesorios y los peces se compran en el carrito.
   */
  function handleAddToCart() {
    if (!selection || !budget?.ok) return
    const { custom, lines } = budget.budget
    if (custom) {
      const tankOnly = customTankOnly(selection)
      const tank = buildAquariumBudget(tankOnly, catalog)
      if (!tank.ok) return
      const { name, dimensions, liters, waterType, components } = tank.budget
      addAquariumQuote({
        id: crypto.randomUUID(), name, dimensions, liters, waterType, components, selection: tankOnly,
        cartItems: lines.map(({ item, quantity }) => ({ name: item.name, quantity })),
      })
    }

    const inCart = (id: string) => cartItems.find(item => item.id === id)?.quantity ?? 0
    const isCapped = lines.some(({ item, quantity }) => inCart(item.id) + quantity > item.stock)
    for (const { item, quantity } of lines) {
      const { id, type, sku, name, price, image, stock } = item
      addItem({ id, type, sku, name, price, image, stock, quantity })
    }
    openCart()
    if (!custom) toast.success('Tu pecera está en el carrito.')
    else if (lines.length) toast.success('La pecera a la medida va como solicitud a la tienda. Lo demás lo pagás en el carrito.')
    else toast.success('Solicitud de pecera a la medida añadida al carrito.')
    if (isCapped) toast.warning('Ya tenías algunos artículos en el carrito. Revisá las cantidades: no hay más existencias.')
  }

  const step0Done = state.mode !== null
  const step1Done = waterType !== null
  const step2Done = litrosBase > 0
  const densityPercent = litrosBase
    ? Math.min(100, (litrosUsados / litrosBase) * 100)
    : 0

  // ── Pasos plegables ────────────────────────────────────────────────────
  const stepOrder: StepKey[] = state.mode === 'personalizada'
    ? ['agua', 'pecera', 'filtro', 'luz', 'accesorios', 'peces']
    : ['agua', 'pecera', 'luz', 'accesorios', 'peces']
  const stepLocked: Record<StepKey, boolean> = {
    agua: !step0Done,
    pecera: !step1Done,
    filtro: !step2Done,
    luz: !step2Done,
    accesorios: !step2Done,
    peces: !step2Done,
  }
  const stepDone: Record<StepKey, boolean> = {
    agua: step1Done,
    pecera: step2Done,
    filtro: selectedFiltro !== null,
    luz: selectedIluminacion !== null,
    accesorios: accesoriosActivos.length > 0,
    peces: totalPeces > 0,
  }
  const stepSummary: Record<StepKey, string | undefined> = {
    agua: waterType === 'dulce' ? 'Agua dulce' : waterType === 'salada' ? 'Agua salada' : undefined,
    pecera: isCustom
      ? `Pecera a la medida · ${customDimensions.largo} × ${customDimensions.ancho} × ${customDimensions.alto} cm`
      : selectedPecera
        ? `${selectedPecera.name}${selectedPecera.litros ? ` · ${selectedPecera.litros} L` : ''}`
        : undefined,
    filtro: selectedFiltro?.name ?? 'Sin filtro',
    luz: selectedIluminacion?.name,
    accesorios: accesoriosActivos.length > 0
      ? plural(accesoriosActivos.length, 'accesorio', 'accesorios')
      : undefined,
    peces: totalPeces > 0
      ? `${plural(totalPeces, 'pez', 'peces')} · ${plural(fishItems.length, 'especie', 'especies')}`
      : undefined,
  }

  // Abre el paso pedido cuando el estado ya se actualizó (así sabemos qué quedó desbloqueado).
  useEffect(() => {
    if (!stepNav) return
    const target = 'after' in stepNav
      ? stepOrder.slice(stepOrder.indexOf(stepNav.after) + 1).find(key => !stepLocked[key]) ?? null
      : stepOrder.find(key => !stepLocked[key] && !stepDone[key]) ?? null
    if ('after' in stepNav && target) pendingScroll.current = { key: target, onlyIfHidden: false }
    setOpenStep(target)
    setStepNav(null)
    // Solo cuando se pide navegar: lo demás se lee del render actual.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepNav])

  // Baja hasta el paso recién abierto, dejando lugar para el encabezado fijo (scroll-mt-24).
  useEffect(() => {
    const pending = pendingScroll.current
    if (!openStep || pending?.key !== openStep) return
    pendingScroll.current = null
    const element = document.getElementById(stepDomId(openStep))
    if (!element) return
    if (pending.onlyIfHidden) {
      const { top } = element.getBoundingClientRect()
      if (top >= 96 && top < window.innerHeight) return
    }
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  }, [openStep])

  return (
    <>
      <div className="hidden print:block">
        <div className="mx-auto max-w-4xl px-6 py-10 text-foreground">
          <div className="mb-8 border-b border-border pb-6">
            <h1 className="text-3xl font-bold">Presupuesto de Pecera</h1>
            <p className="mt-2 text-sm text-muted-foreground">La Casa del Pez</p>
          </div>

          <section className="mb-6">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Resumen de la configuración
            </h2>
            <dl className="grid gap-2 text-sm leading-relaxed">
              <PrintRow label="Modo" value={state.mode === 'prediseno' ? 'Kit prediseñado' : state.mode === 'personalizada' ? 'Personalizada' : 'No seleccionado'} />
              <PrintRow label="Tipo de agua" value={state.waterType === 'salada' ? 'Agua Salada' : state.waterType === 'dulce' ? 'Agua Dulce' : 'No seleccionada'} />
              <PrintRow label={state.mode === 'prediseno' ? 'Kit' : 'Pecera'} value={selectedPecera?.name ?? 'No seleccionada'} />
              <PrintRow label="Filtro" value={state.mode === 'prediseno' ? 'Incluido en el kit' : selectedFiltro?.name ?? 'No seleccionado'} />
              <PrintRow label="Iluminación" value={selectedIluminacion?.name ?? 'No seleccionada'} />
              <PrintRow label="Litros usados" value={litrosBase ? `${litrosUsados}L / ${litrosBase}L` : '-'} />
              <PrintRow label="Total de peces" value={String(totalPeces)} />
            </dl>
          </section>

          <section className="mb-6">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Accesorios adicionales
            </h2>
            {accesoriosActivos.length > 0 ? (
              <ul className="grid gap-2 text-sm">
                {accesoriosActivos.map(accesorio => (
                  <li key={accesorio.id} className="flex justify-between">
                    <span>{accesorio.name}</span>
                    <span>{formatColones(accesorio.price)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No hay accesorios seleccionados.</p>
            )}
          </section>

          <section className="mb-6">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Desglose de peces
            </h2>
            {fishItems.length > 0 ? (
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="border-b border-border pb-2 text-left">Especie</th>
                    <th className="border-b border-border pb-2 text-right">Cantidad</th>
                    <th className="border-b border-border pb-2 text-right">Precio</th>
                  </tr>
                </thead>
                <tbody>
                  {fishItems.map(({ fish, quantity }) => (
                    <tr key={fish.id}>
                      <td className="py-2">{fish.name}</td>
                      <td className="py-2 text-right">{quantity}</td>
                      <td className="py-2 text-right">{formatColones(fish.price * quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-muted-foreground">No hay peces seleccionados.</p>
            )}
          </section>

          <section className="mb-6">
            <div className="flex justify-between border-t border-border pt-4 text-base font-semibold">
              <span>{isCustom ? 'Total estimado' : 'Total del presupuesto'}</span>
              <span>{formatColones(total)}</span>
            </div>
            {isCustom && (
              <p className="mt-1 text-xs text-muted-foreground">
                La pecera se envía como solicitud a la tienda y lo demás se paga en el carrito. {CUSTOM_PRICE_NOTE}
              </p>
            )}
          </section>

          <footer className="text-xs text-muted-foreground">
            Documento generado el {formatDate(new Date())}.
          </footer>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 print:hidden">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-foreground">Arma tu Pecera</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Configura tu acuario paso a paso - cada elección desbloquea el siguiente paso.
          </p>
          <div className="mt-4 rounded-3xl border border-border bg-secondary/70 p-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-foreground/80">{isCustom ? 'Precio total estimado' : 'Precio total final'}</span>
              <span className="font-mono text-lg font-semibold text-primary">
                {formatColones(total)}
              </span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Se suma el precio de la configuración, iluminación, accesorios y especies seleccionadas.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_288px]">
          <div className="flex flex-col gap-4">
            <StepSection
              step={1}
              title="¿Cómo querés tu pecera?"
              description="Elegí entre una opción lista o personalizala a tu gusto"
              isCompleted={step0Done}
              isLocked={false}
            >
              <div className="grid grid-cols-2 gap-3">
                <ModeCard mode="prediseno" selected={state.mode === 'prediseno'} onClick={() => handleSelectMode('prediseno')} />
                <ModeCard mode="personalizada" selected={state.mode === 'personalizada'} onClick={() => handleSelectMode('personalizada')} />
              </div>
            </StepSection>

            <StepSection
              step={2}
              title="Tipo de agua"
              description="Define el ecosistema base de tu acuario"
              isCompleted={step1Done}
              isLocked={!step0Done}
              {...foldProps('agua')}
              summary={stepSummary.agua}
            >
              <div className="grid grid-cols-2 gap-3">
                <WaterTypeCard type="dulce" selected={state.waterType === 'dulce'} onClick={() => handleSelectWaterType('dulce')} />
                <WaterTypeCard type="salada" selected={state.waterType === 'salada'} onClick={() => handleSelectWaterType('salada')} />
              </div>
            </StepSection>

            {isKit ? (
              <CatalogStep
                key="kits"
                step={3}
                title="Elige tu kit completo"
                description="Kits completos listos para montar, adaptados a tu tipo de agua"
                isCompleted={step2Done}
                isLocked={!step1Done}
                {...foldProps('pecera')}
                summary={stepSummary.pecera}
                items={catalog.kits.filter(kit => !kit.waterType || kit.waterType === waterType)}
                getAvailability={kit => tankAvailability(kit, waterType!)}
                columns="sm:grid-cols-2"
                emptyText={`Todavía no hay kits para agua ${waterType}.`}
                renderItem={(kit, availability) => (
                  <ProductCard
                    key={kit.id}
                    item={kit}
                    detail={tankDetail(kit)}
                    fullDescription
                    availability={availability}
                    selected={state.selectedPeceraId === kit.id}
                    onClick={() => handleSelectPecera(kit.id)}
                  />
                )}
              />
            ) : (
              <CatalogStep
                key="peceras"
                step={3}
                title="Pecera"
                description="Elige el tamaño que más se ajuste a tu espacio"
                isCompleted={step2Done}
                isLocked={!step1Done}
                {...foldProps('pecera')}
                summary={stepSummary.pecera}
                footer={isCustom && (
                  <Button type="button" onClick={() => closeStep('pecera')}>Listo</Button>
                )}
                items={catalog.peceras}
                getAvailability={pecera => tankAvailability(pecera, waterType!)}
                emptyText="Todavía no hay peceras en el catálogo."
                renderItem={(pecera, availability) => (
                  <ProductCard
                    key={pecera.id}
                    item={pecera}
                    detail={tankDetail(pecera)}
                    availability={availability}
                    selected={state.selectedPeceraId === pecera.id}
                    onClick={() => handleSelectPecera(pecera.id)}
                  />
                )}
                after={
                  <div className="mt-4 border-t border-border pt-4">
                    <p className="mb-2 text-sm font-medium text-foreground">¿Necesitás otras medidas?</p>
                    <div className="sm:max-w-sm">
                      <CustomPeceraCard
                        selected={isCustom}
                        dimensions={customDimensions}
                        glassType={customGlassType}
                        litros={customAquarium.litros}
                        price={customAquarium.price}
                        onSelect={() => handleSelectPecera(CUSTOM_PECERA_ID)}
                        onChange={handleDimensionChange}
                        onGlassChange={(glass) => setState((current) => ({ ...current, customGlassType: glass }))}
                      />
                    </div>
                  </div>
                }
              />
            )}

            {state.mode === 'personalizada' && (
              <CatalogStep
                step={4}
                title="Filtro"
                description="Opcional. Primero los que sirven para el tamaño de tu pecera"
                isCompleted={selectedFiltro !== null}
                isLocked={!step2Done}
                {...foldProps('filtro')}
                summary={stepSummary.filtro}
                footer={doneOrSkip('filtro', selectedFiltro !== null)}
                items={catalog.filtros}
                getAvailability={filtro => equipmentAvailability(filtro, litrosBase)}
                emptyText="Todavía no hay filtros en el catálogo."
                renderItem={(filtro, availability) => (
                  <ProductCard
                    key={filtro.id}
                    item={filtro}
                    detail={rangeDetail(filtro)}
                    availability={availability}
                    selected={state.selectedFiltroId === filtro.id}
                    onClick={() => handleSelectFiltro(filtro.id)}
                  />
                )}
              />
            )}

            <CatalogStep
              step={state.mode === 'personalizada' ? 5 : 4}
              title="Sistema de iluminación"
              description="Opcional. Primero las que sirven para el tamaño de tu pecera"
              isCompleted={selectedIluminacion !== null}
              isLocked={!step2Done}
              {...foldProps('luz')}
              summary={stepSummary.luz}
              footer={doneOrSkip('luz', selectedIluminacion !== null)}
              items={catalog.luces}
              getAvailability={luz => lightAvailability(luz, litrosBase)}
              emptyText="Todavía no hay iluminación en el catálogo."
              renderItem={(luz, availability) => (
                <ProductCard
                  key={luz.id}
                  item={luz}
                  detail={lightDetail(luz)}
                  availability={availability}
                  selected={state.selectedIluminacionId === luz.id}
                  onClick={() => handleSelectIluminacion(luz.id)}
                />
              )}
            />

            <CatalogStep
              step={state.mode === 'personalizada' ? 6 : 5}
              title="Accesorios adicionales"
              description="Opcional. Calentadores y decoración"
              isCompleted={accesoriosActivos.length > 0}
              isLocked={!step2Done}
              {...foldProps('accesorios')}
              summary={stepSummary.accesorios}
              footer={doneOrSkip('accesorios', accesoriosActivos.length > 0)}
              items={catalog.accesorios}
              getAvailability={accesorio => accessoryAvailability(accesorio, litrosBase)}
              emptyText="Todavía no hay accesorios en el catálogo."
              renderItem={(accesorio, availability) => (
                <ProductCard
                  key={accesorio.id}
                  item={accesorio}
                  detail={accesorio.grupo === 'calentador' ? rangeDetail(accesorio) ?? 'Calentador' : 'Decoración'}
                  availability={availability}
                  selected={Boolean(state.accesoriosSeleccionados[accesorio.id])}
                  onClick={() => handleToggleAccesorio(accesorio.id)}
                />
              )}
            />

            <CatalogStep
              step={state.mode === 'personalizada' ? 7 : 6}
              title="Peces y fauna"
              description={waterType ? `Opcional. Especies de agua ${waterType}` : 'Selecciona el tipo de agua primero'}
              isCompleted={totalPeces > 0}
              isLocked={!step2Done}
              {...foldProps('peces')}
              summary={stepSummary.peces}
              footer={doneOrSkip('peces', totalPeces > 0)}
              items={availableFish}
              getAvailability={fish => fishAvailability(fish, litrosBase, fishItems)}
              columns="sm:grid-cols-2"
              emptyText={`Todavía no hay peces de agua ${waterType} en el catálogo.`}
              before={
                <div className="mb-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Densidad del acuario</span>
                    <span
                      className={`font-mono font-medium ${
                        densityPercent >= 90
                          ? 'text-coral'
                          : densityPercent >= 70
                            ? 'text-sand'
                            : 'text-teal'
                      }`}
                    >
                      {Math.round(densityPercent)}%
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        densityPercent >= 90
                          ? 'bg-coral'
                          : densityPercent >= 70
                            ? 'bg-sand'
                            : 'bg-teal'
                      }`}
                      style={{ width: `${densityPercent}%` }}
                    />
                  </div>
                  {densityPercent >= 90 && (
                    <p className="mt-1.5 text-xs text-coral">
                      Capacidad crítica - considera una pecera más grande o reducir peces.
                    </p>
                  )}
                  {densityPercent >= 70 && densityPercent < 90 && (
                    <p className="mt-1.5 text-xs text-sand">
                      Acercándose al límite recomendado de densidad.
                    </p>
                  )}
                </div>
              }
              renderItem={(fish, availability) => (
                <FishCard
                  key={fish.id}
                  fish={fish}
                  quantity={state.fishQuantities[fish.id] ?? 0}
                  limit={fishLimit(fish, litrosBase, fishItems)}
                  availability={availability}
                  onAdd={() => handleFishQty(fish, 1)}
                  onRemove={() => handleFishQty(fish, -1)}
                />
              )}
            />

            <VistaPecera3D
              waterType={waterType}
              pecera={selectedPecera}
              kitDescription={isKit && selectedPecera ? catalog.kits.find(kit => kit.id === selectedPecera.id)?.description ?? '' : null}
              hasFilter={selectedFiltro !== null}
              hasLight={selectedIluminacion !== null}
              accesorios={accesoriosActivos}
              peces={fishItems}
            />
          </div>

          <div className="sticky top-4 self-start">
            <ResumenSidebar
              waterType={waterType}
              pecera={selectedPecera}
              isKit={isKit}
              isCustom={isCustom}
              filtro={selectedFiltro}
              iluminacion={selectedIluminacion}
              accesorios={accesoriosActivos}
              fishItems={fishItems}
              faltaFiltro={faltaFiltro}
              total={total}
              litrosUsados={litrosUsados}
              totalPeces={totalPeces}
              onRemoveWaterType={handleRemoveWaterType}
              onRemovePecera={handleRemovePecera}
              onRemoveFiltro={handleRemoveFiltro}
              onRemoveIluminacion={handleRemoveIluminacion}
              onRemoveAccesorio={handleRemoveAccesorio}
              onRemoveFish={handleRemoveFish}
              onClear={handleClear}
              onSaveDraft={handleSaveDraft}
              onLoadDraft={handleLoadDraft}
              onClearDraft={handleClearDraft}
              onPrint={handlePrint}
              onAddToCart={handleAddToCart}
              canAddToCart={budget?.ok ?? false}
              cartProblem={budget && !budget.ok ? budget.message : null}
              hasDraft={hasDraft}
            />
          </div>
        </div>
      </div>
    </>
  )
}

const tankDetail = (tank: Pecera) => `${tank.litros ? `${tank.litros} L · ` : ''}${tank.dimensions}`

function rangeDetail({ desde, hasta }: Equipo) {
  if (desde !== undefined && hasta !== undefined) return `Para peceras de ${desde} a ${hasta} L`
  if (desde !== undefined) return `Para peceras desde ${desde} L`
  return hasta !== undefined ? `Para peceras de hasta ${hasta} L` : undefined
}

function lightDetail({ tamanos }: Iluminacion) {
  if (tamanos.length === 0) return undefined
  if (tamanos.length === TANK_SIZES.length) return 'Para cualquier tamaño de pecera'
  const names = { pequena: 'pequeñas', mediana: 'medianas', grande: 'grandes' }
  return `Para peceras ${tamanos.map(size => names[size]).join(' y ')}`
}

function PrintRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

function ModeCard({ mode, selected, onClick }: { mode: AquariumMode; selected: boolean; onClick: () => void }) {
  const config = {
    prediseno: {
      icon: <Package className="h-8 w-8 text-primary" />,
      label: 'Kit prediseñado',
      description: 'Seleccioná un kit completo ya armado, listo para llevar a casa.',
    },
    personalizada: {
      icon: <Settings className="h-8 w-8 text-primary" />,
      label: 'Personalizada',
      description: 'Elegí cada componente por separado según tus preferencias.',
    },
  }[mode]

  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg border p-4 text-left transition-colors ${
        selected
          ? 'border-teal bg-secondary ring-1 ring-teal'
          : 'border-border bg-background hover:border-teal hover:bg-secondary'
      }`}
    >
      <div className="mb-2">{config.icon}</div>
      <div className="text-sm font-medium text-foreground">{config.label}</div>
      <div className="mt-1 text-xs text-muted-foreground">{config.description}</div>
      {selected && <CheckCircle className="mt-2 h-4 w-4 text-teal" />}
    </button>
  )
}

function WaterTypeCard({ type, selected, onClick }: { type: WaterType; selected: boolean; onClick: () => void }) {
  const config = {
    dulce: { Icon: Droplet, label: 'Agua Dulce', description: 'Lagos, ríos y estanques. Gran variedad de especies tropicales coloridas.' },
    salada: { Icon: Waves, label: 'Agua Salada', description: 'Ecosistemas de arrecife. Peces exóticos de alto impacto visual.' },
  }[type]

  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg border p-4 text-left transition-colors ${
        selected ? 'border-teal bg-secondary ring-1 ring-teal' : 'border-border bg-background hover:border-teal hover:bg-secondary'
      }`}
    >
      <config.Icon aria-hidden="true" className="mb-2 h-8 w-8 text-primary" />
      <div className="text-sm font-medium text-foreground">{config.label}</div>
      <div className="mt-1 text-xs text-muted-foreground">{config.description}</div>
    </button>
  )
}
