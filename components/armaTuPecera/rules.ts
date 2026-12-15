// Reglas y precios de armado. Sin 'use client': las usan el configurador y el
// servidor, que recalcula el presupuesto antes de crear la orden.
import { tankSize, type TankSize } from '@/lib/aquarium-data'
import { MAX_CUSTOM_SIDE_CM, type AquariumQuote, type AquariumSelection } from '@/lib/aquarium-quote'
import type {
  Accesorio,
  AquariumCatalog,
  CatalogItem,
  CustomGlassType,
  CustomPeceraDimensions,
  Equipo,
  Fish,
  Iluminacion,
  Kit,
  Pecera,
  WaterType,
} from './types'

/**
 * Si un artículo se puede elegir. `blocked` trae el motivo que lee el cliente;
 * `unconfirmed` es que en Inventario faltan los datos para saberlo.
 */
export type Availability =
  | { status: 'ok' }
  | { status: 'unconfirmed' }
  | { status: 'blocked'; reason: string }

const OK: Availability = { status: 'ok' }
const blocked = (reason: string): Availability => ({ status: 'blocked', reason })
const SOLD_OUT = 'Agotado'

/** Filtros y calentadores contra los litros de la pecera. */
export function equipmentAvailability(item: Equipo, liters: number): Availability {
  if (item.stock <= 0) return blocked(SOLD_OUT)
  if (item.desde === undefined && item.hasta === undefined) return { status: 'unconfirmed' }
  if (item.desde !== undefined && liters < item.desde) return blocked(`Es para peceras desde ${item.desde} L`)
  if (item.hasta !== undefined && liters > item.hasta) return blocked(`Es para peceras de hasta ${item.hasta} L`)
  return OK
}

/** La decoración sirve para cualquier pecera; los calentadores dependen de los litros. */
export function accessoryAvailability(item: Accesorio, liters: number): Availability {
  if (item.grupo === 'calentador') return equipmentAvailability(item, liters)
  return item.stock > 0 ? OK : blocked(SOLD_OUT)
}

const SIZE_NAMES: Record<TankSize, string> = { pequena: 'pequeñas', mediana: 'medianas', grande: 'grandes' }

export function lightAvailability(light: Iluminacion, liters: number): Availability {
  if (light.stock <= 0) return blocked(SOLD_OUT)
  if (light.tamanos.length === 0) return { status: 'unconfirmed' }
  if (light.tamanos.includes(tankSize(liters))) return OK
  return blocked(`Es para peceras ${light.tamanos.map((size) => SIZE_NAMES[size]).join(' y ')}`)
}

export function tankAvailability(tank: Pecera | Kit, waterType: WaterType): Availability {
  if (tank.stock <= 0) return blocked(SOLD_OUT)
  if (!tank.litros) return blocked('Falta confirmar su capacidad con la tienda')
  if ('waterType' in tank) {
    if (!tank.waterType) return blocked('Falta confirmar su tipo de agua con la tienda')
    if (tank.waterType !== waterType) return blocked(`Es para agua ${tank.waterType}`)
  }
  return OK
}

/** Litros que se reservan por cada pez, según su tamaño de adulto y el tipo de agua. */
export function litersPerFish(fish: Pick<Fish, 'adultoCm' | 'waterType'>) {
  const { adultoCm: size, waterType } = fish
  if (!size) return waterType === 'salada' ? 40 : 10
  if (waterType === 'salada') return size * 5
  if (size <= 5) return size
  return size * (size <= 15 ? 2 : 3)
}

export interface FishSelection { fish: Fish; quantity: number }

export function litersUsed(selected: FishSelection[]) {
  // Los tamaños tienen un decimal; se redondea para que 0.1 + 0.2 no pase del límite.
  return Math.round(selected.reduce((sum, item) => sum + litersPerFish(item.fish) * item.quantity, 0) * 10) / 10
}

/** Basta con que uno de los dos tenga marcado al otro como incompatible. */
export function fishConflict(first: Fish, second: Fish) {
  const temperaments = [first.temperament, second.temperament]
  return first.incompatibleWith.includes(second.id) || second.incompatibleWith.includes(first.id) ||
    (temperaments.includes('pacifico') && temperaments.includes('agresivo'))
}

/** Si la especie puede vivir en la pecera con los demás peces elegidos. */
export function fishAvailability(fish: Fish, liters: number, selected: FishSelection[]): Availability {
  if (fish.stock <= 0) return blocked(SOLD_OUT)
  if (fish.minLitros && liters < fish.minLitros) return blocked(`Necesita una pecera de ${fish.minLitros} L o más`)
  const rival = selected.find((item) => item.fish.id !== fish.id && fishConflict(fish, item.fish))
  if (rival) return blocked(`No puede vivir con ${rival.fish.name}`)
  return OK
}

/** Cuántos se pueden llevar, contando el espacio que ya ocupan los demás. */
export function fishLimit(fish: Fish, liters: number, selected: FishSelection[]) {
  const others = litersUsed(selected.filter((item) => item.fish.id !== fish.id))
  const bySpace = Math.floor((liters - others) / litersPerFish(fish) + 1e-9)
  return Math.max(0, Math.min(fish.stock, bySpace, fish.soloUno ? 1 : Infinity))
}

export const CUSTOM_PECERA_ID = 'custom'
export const CUSTOM_PRICE_NOTE =
  'La tienda revisa las medidas y el vidrio, y te contacta para acordar el precio final y el pago. ' +
  'Antes de empezar a fabricarla se cobra el 50 %, y el resto al recibirla.'

/** La solicitud a la tienda lleva solo la pecera: lo demás se compra en el carrito. */
export function customTankOnly(selection: AquariumSelection): AquariumSelection {
  return { ...selection, filtroId: null, iluminacionId: null, accesorioIds: [], peces: {} }
}

export function hasCartExtras(selection: AquariumSelection) {
  return Boolean(selection.filtroId || selection.iluminacionId || selection.accesorioIds.length ||
    Object.keys(selection.peces).length)
}
export const DEFAULT_CUSTOM_DIMENSIONS: CustomPeceraDimensions = { largo: 60, ancho: 35, alto: 35 }
export const DEFAULT_CUSTOM_GLASS_TYPE: CustomGlassType = 'claro-6mm'

const CUSTOM_MIN_PRICE = 45000
const CUSTOM_ASSEMBLY_BASE = 18000

export const CUSTOM_GLASS_OPTIONS: Array<{
  id: CustomGlassType
  label: string
  description: string
  pricePerSquareMeter: number
}> = [
  {
    id: 'claro-6mm',
    label: 'Vidrio claro 6 mm',
    description: 'Para peceras pequeñas y medianas.',
    pricePerSquareMeter: 38000,
  },
  {
    id: 'claro-8mm',
    label: 'Vidrio claro 8 mm',
    description: 'Mayor rigidez para volumen medio.',
    pricePerSquareMeter: 52000,
  },
  {
    id: 'templado-10mm',
    label: 'Vidrio templado 10 mm',
    description: 'Recomendado para peceras grandes.',
    pricePerSquareMeter: 76000,
  },
  {
    id: 'templado-12mm',
    label: 'Vidrio templado 12 mm',
    description: 'Para proyectos de alto volumen.',
    pricePerSquareMeter: 98000,
  },
]

export function calculateCustomLitros(dimensions: CustomPeceraDimensions | null): number {
  if (!dimensions) return 0
  const { largo, ancho, alto } = dimensions
  if (largo <= 0 || ancho <= 0 || alto <= 0) return 0
  return Math.round((largo * ancho * alto) / 1000)
}

export function calculateCustomGlassArea(dimensions: CustomPeceraDimensions | null): number {
  if (!dimensions) return 0
  const { largo, ancho, alto } = dimensions
  if (largo <= 0 || ancho <= 0 || alto <= 0) return 0
  const squareCentimeters = (largo * alto * 2) + (ancho * alto * 2) + (largo * ancho)
  return squareCentimeters / 10000
}

export function getCustomGlassOption(glassType: CustomGlassType | null) {
  return CUSTOM_GLASS_OPTIONS.find(option => option.id === glassType) ?? CUSTOM_GLASS_OPTIONS[0]
}

export function calculateCustomPrice(dimensions: CustomPeceraDimensions | null, glassType: CustomGlassType | null): number {
  const area = calculateCustomGlassArea(dimensions)
  if (area <= 0) return 0
  const glass = getCustomGlassOption(glassType)
  return Math.max(CUSTOM_MIN_PRICE, Math.round(area * glass.pricePerSquareMeter + CUSTOM_ASSEMBLY_BASE))
}

export function formatCustomDimensions(dimensions: CustomPeceraDimensions | null): string {
  if (!dimensions) return 'Dimensiones pendientes'
  return `${dimensions.largo} x ${dimensions.ancho} x ${dimensions.alto} cm`
}

type BudgetItem = Pick<CatalogItem, 'name' | 'price'>

export interface BudgetLine { item: CatalogItem; quantity: number }

export interface AquariumBudget extends Omit<AquariumQuote, 'id' | 'selection'> {
  total: number
  /** Pecera o kit, filtro e iluminación. */
  materials: number
  /** Accesorios y peces. */
  extras: number
  /** Solo en la pecera a la medida, que es la única que se manda a fabricar. */
  custom: { size: CustomPeceraDimensions; glass: string } | null
  /** Artículos de Inventario elegidos. No incluye la pecera a la medida. */
  lines: BudgetLine[]
}

type BudgetResult = { ok: true; budget: AquariumBudget } | { ok: false; message: string }

/** Valida una selección completa y calcula su presupuesto con el catálogo recibido. */
export function buildAquariumBudget(selection: AquariumSelection, catalog: AquariumCatalog): BudgetResult {
  const fail = (message: string): BudgetResult => ({ ok: false, message })
  const { mode, waterType, peceraId } = selection
  const isCustom = mode === 'personalizada' && peceraId === CUSTOM_PECERA_ID
  const size = selection.customDimensions ?? DEFAULT_CUSTOM_DIMENSIONS
  const glassType = selection.customGlassType ?? DEFAULT_CUSTOM_GLASS_TYPE
  let tank: CustomPecera | Pecera

  if (isCustom) {
    if (Object.values(size).some((value) => !(value > 0 && value <= MAX_CUSTOM_SIDE_CM))) {
      return fail(`Cada medida de la pecera debe estar entre 1 y ${MAX_CUSTOM_SIDE_CM} cm.`)
    }
    tank = customPecera(size, glassType)
    if (!tank.litros) return fail('Las medidas de la pecera son demasiado pequeñas.')
  } else {
    const options: Pecera[] = mode === 'prediseno' ? catalog.kits : catalog.peceras
    const found = options.find((item) => item.id === peceraId)
    if (!found) return fail('La pecera elegida ya no está disponible.')
    const availability = tankAvailability(found, waterType)
    if (availability.status === 'blocked') return fail(`${found.name}: ${availability.reason}.`)
    tank = found
  }
  const liters = tank.litros ?? 0

  const lines: BudgetLine[] = []
  const problems: string[] = []
  function add<T extends CatalogItem>(id: string, options: T[], check: (item: T, liters: number) => Availability) {
    const item = options.find((option) => option.id === id)
    const availability = item && check(item, liters)
    if (!item || !availability) problems.push('Un artículo elegido ya no está disponible.')
    else if (availability.status === 'blocked') problems.push(`${item.name}: ${availability.reason}.`)
    else lines.push({ item, quantity: 1 })
  }

  // El filtro es opcional: el cliente puede tener uno. Los kits ya lo traen.
  if (mode === 'personalizada' && selection.filtroId) add(selection.filtroId, catalog.filtros, equipmentAvailability)
  if (selection.iluminacionId) add(selection.iluminacionId, catalog.luces, lightAvailability)
  const materialCount = lines.length
  for (const id of new Set(selection.accesorioIds)) add(id, catalog.accesorios, accessoryAvailability)
  if (problems.length) return fail(problems[0])

  const selected: FishSelection[] = []
  for (const [id, quantity] of Object.entries(selection.peces)) {
    const fish = catalog.peces.find((item) => item.id === id && item.waterType === waterType)
    if (!fish) return fail('Un pez elegido ya no está disponible.')
    selected.push({ fish, quantity })
  }
  for (const { fish, quantity } of selected) {
    const availability = fishAvailability(fish, liters, selected)
    if (availability.status === 'blocked') return fail(`${fish.name}: ${availability.reason}.`)
    if (fish.soloUno && quantity > 1) return fail(`Solo se puede llevar un ${fish.name} por pecera.`)
    if (quantity > fish.stock) return fail(`Solo hay ${fish.stock} de ${fish.name}.`)
    lines.push({ item: fish, quantity })
  }
  if (litersUsed(selected) > liters) return fail('Hay demasiados peces para el tamaño de la pecera.')

  const component = (item: BudgetItem, quantity = 1) => ({ name: item.name, quantity, unitPrice: item.price })
  const sum = (items: ReturnType<typeof component>[]) =>
    items.reduce((total, item) => total + item.quantity * item.unitPrice, 0)
  const materials = [component(tank), ...lines.slice(0, materialCount).map(({ item }) => component(item))]
  const extras = lines.slice(materialCount).map(({ item, quantity }) => component(item, quantity))

  return {
    ok: true,
    budget: {
      name: tank.name,
      dimensions: tank.dimensions,
      liters,
      waterType,
      components: [...materials, ...extras],
      materials: sum(materials),
      extras: sum(extras),
      total: sum(materials) + sum(extras),
      custom: isCustom ? { size, glass: getCustomGlassOption(glassType).label } : null,
      lines: 'stock' in tank ? [{ item: tank, quantity: 1 }, ...lines] : lines,
    },
  }
}

export type CustomPecera = Pick<Pecera, 'id' | 'name' | 'price' | 'dimensions'> & { litros: number }

export function customPecera(dimensions: CustomPeceraDimensions, glassType: CustomGlassType): CustomPecera {
  return {
    id: CUSTOM_PECERA_ID,
    name: 'Pecera a la medida',
    litros: calculateCustomLitros(dimensions),
    price: calculateCustomPrice(dimensions, glassType),
    dimensions: formatCustomDimensions(dimensions),
  }
}
