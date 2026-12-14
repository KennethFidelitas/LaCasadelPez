// Reglas y precios de armado. Sin 'use client': las usan el configurador y el
// servidor, que recalcula el presupuesto antes de crear la orden.
import { MAX_CUSTOM_SIDE_CM, type AquariumQuote, type AquariumSelection } from '@/lib/aquarium-quote'
import { ACCESORIOS_OPCIONALES, FILTROS, ILUMINACIONES, PECERAS_PREDISENO } from './data'
import type { CustomGlassType, CustomPeceraDimensions, Fish, Pecera } from './types'

export const LITROS_POR_PEZ = 5

const incompatibleTemperaments = new Set(['agresivo', 'predador', 'solitario'])

export function fishConflict(first: Fish, second: Fish) {
  return first.incompatibleWith.includes(second.id) || second.incompatibleWith.includes(first.id) ||
    (first.temperament === 'pacifico' && incompatibleTemperaments.has(second.temperament)) ||
    (second.temperament === 'pacifico' && incompatibleTemperaments.has(first.temperament))
}

/** Máximo que se puede llevar de una especie: regla de convivencia y existencias. */
export function fishLimit(fish: Fish) {
  return Math.min(fish.maxQuantity, fish.stock)
}

export const CUSTOM_PECERA_ID = 'custom'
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

export interface AquariumBudget extends Omit<AquariumQuote, 'id' | 'selection'> {
  total: number
  /** Pecera o kit, filtro e iluminación. */
  materials: number
  /** Accesorios y peces. */
  extras: number
  size: CustomPeceraDimensions
  glass: string | null
}

type BudgetResult = { ok: true; budget: AquariumBudget } | { ok: false; message: string }

/** Valida una selección completa y calcula su presupuesto con el catálogo recibido. */
export function buildAquariumBudget(
  selection: AquariumSelection,
  catalog: { peceras: Pecera[]; peces: Fish[] },
): BudgetResult {
  const fail = (message: string): BudgetResult => ({ ok: false, message })
  const { mode, waterType, peceraId } = selection
  const isCustom = mode === 'personalizada' && peceraId === CUSTOM_PECERA_ID
  let pecera: Pecera | undefined

  if (mode === 'prediseno') {
    const kit = PECERAS_PREDISENO.find((item) => item.id === peceraId)
    if (kit && !kit.waterType.includes(waterType)) return fail('El kit elegido no es para ese tipo de agua.')
    pecera = kit
  } else if (isCustom) {
    const dimensions = selection.customDimensions ?? DEFAULT_CUSTOM_DIMENSIONS
    if (Object.values(dimensions).some((value) => !(value > 0 && value <= MAX_CUSTOM_SIDE_CM))) {
      return fail(`Cada medida de la pecera debe estar entre 1 y ${MAX_CUSTOM_SIDE_CM} cm.`)
    }
    pecera = customPecera(dimensions, selection.customGlassType ?? DEFAULT_CUSTOM_GLASS_TYPE)
  } else {
    pecera = catalog.peceras.find((item) => item.id === peceraId)
  }

  if (!pecera || pecera.stock === 0) return fail('La pecera elegida ya no está disponible.')
  const litros = pecera.litros
  if (litros <= 0) return fail('Las medidas de la pecera son demasiado pequeñas.')
  const fits = (item: { minLitros: number; maxLitros: number }) => litros >= item.minLitros && litros <= item.maxLitros

  const filtro = mode === 'personalizada' ? FILTROS.find((item) => item.id === selection.filtroId) : undefined
  if (mode === 'personalizada' && (!filtro || !fits(filtro))) return fail('Elegí un filtro compatible con la pecera.')

  const luz = selection.iluminacionId ? ILUMINACIONES.find((item) => item.id === selection.iluminacionId) : undefined
  if (selection.iluminacionId && (!luz || !fits(luz))) return fail('Elegí una iluminación compatible con la pecera.')

  const accesorios = ACCESORIOS_OPCIONALES.filter((item) => selection.accesorioIds.includes(item.id))
  if (accesorios.length !== new Set(selection.accesorioIds).size) return fail('Un accesorio elegido ya no está disponible.')

  const peces: { fish: Fish; quantity: number }[] = []
  for (const [id, quantity] of Object.entries(selection.peces)) {
    const fish = catalog.peces.find((item) => item.id === id)
    if (!fish || fish.waterType !== waterType) return fail('Un pez elegido ya no está disponible.')
    if (fish.stock === 0) return fail(`${fish.name} está agotado.`)
    if (quantity > fishLimit(fish)) return fail(`Solo se pueden llevar ${fishLimit(fish)} de ${fish.name}.`)
    const rival = peces.find((item) => fishConflict(item.fish, fish))
    if (rival) return fail(`${fish.name} no es compatible con ${rival.fish.name}.`)
    peces.push({ fish, quantity })
  }
  if (peces.reduce((sum, item) => sum + item.quantity, 0) * LITROS_POR_PEZ > litros) {
    return fail('Hay demasiados peces para el tamaño de la pecera.')
  }

  const line = (item: { name: string; price: number }, quantity = 1) => ({ name: item.name, quantity, unitPrice: item.price })
  const sum = (lines: ReturnType<typeof line>[]) => lines.reduce((total, item) => total + item.quantity * item.unitPrice, 0)
  const materials = [pecera, filtro, luz].flatMap((item) => item ? [line(item)] : [])
  const extras = [...accesorios.map((item) => line(item)), ...peces.map(({ fish, quantity }) => line(fish, quantity))]
  const [largo, ancho, alto] = (pecera.dimensions.match(/\d+(?:\.\d+)?/g) ?? []).map(Number)

  return {
    ok: true,
    budget: {
      name: pecera.name,
      dimensions: pecera.dimensions,
      liters: litros,
      waterType,
      components: [...materials, ...extras],
      materials: sum(materials),
      extras: sum(extras),
      total: sum(materials) + sum(extras),
      size: { largo, ancho, alto },
      glass: isCustom ? getCustomGlassOption(selection.customGlassType ?? null).label : null,
    },
  }
}

export function customPecera(dimensions: CustomPeceraDimensions, glassType: CustomGlassType): Pecera {
  return {
    id: CUSTOM_PECERA_ID,
    name: 'Pecera a la medida',
    litros: calculateCustomLitros(dimensions),
    price: calculateCustomPrice(dimensions, glassType),
    dimensions: formatCustomDimensions(dimensions),
  }
}
