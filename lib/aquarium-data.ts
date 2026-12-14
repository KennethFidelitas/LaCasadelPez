// Datos que "Arma tu Pecera" necesita de cada producto y animal. Los escriben
// los formularios de Inventario y los lee lib/aquarium-catalog.ts. Se guardan en
// la columna `meta` (y las medidas en `dimensions`), que ya existen.

export const WATER_TYPES = ['dulce', 'salada'] as const
export type AquariumWater = (typeof WATER_TYPES)[number]

export const TANK_SIZES = ['pequena', 'mediana', 'grande'] as const
export type TankSize = (typeof TANK_SIZES)[number]

export const TANK_SIZE_LABELS: Record<TankSize, string> = {
  pequena: 'Pequeñas (hasta 60 L)',
  mediana: 'Medianas (61 a 150 L)',
  grande: 'Grandes (más de 150 L)',
}

export function tankSize(liters: number): TankSize {
  if (liters <= 60) return 'pequena'
  return liters <= 150 ? 'mediana' : 'grande'
}

/** Minúsculas y sin tildes, para comparar nombres. */
export function normalizeText(text: string) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

export type AquariumGroup = 'pecera' | 'kit' | 'filtro' | 'calentador' | 'iluminacion' | 'decoracion'

const GROUP_BY_CATEGORY: Record<string, AquariumGroup> = {
  acuarios: 'pecera',
  kits: 'kit',
  filtros: 'filtro',
  calentadores: 'calentador',
  iluminacion: 'iluminacion',
  decoracion: 'decoracion',
}

/** Apartado de Arma tu Pecera que alimenta una categoría, o null si no participa. */
export function aquariumGroup(categoryName: string | null | undefined): AquariumGroup | null {
  return GROUP_BY_CATEGORY[normalizeText(categoryName ?? '')] ?? null
}

export interface ProductAquariumData {
  litros?: number
  agua?: AquariumWater
  ancho?: number
  fondo?: number
  alto?: number
  desde?: number
  hasta?: number
  tamanos?: TankSize[]
}

type Json = Record<string, unknown>

const asRecord = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {}

const asNumber = (value: unknown) => {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof number === 'number' && Number.isFinite(number) && number >= 0 ? number : undefined
}

const asWaterType = (value: unknown) => WATER_TYPES.find((water) => water === value)

export function readProductAquariumData(meta: unknown, dimensions: unknown): ProductAquariumData {
  const data = asRecord(meta)
  const size = asRecord(dimensions)
  const sizes = Array.isArray(data.tank_sizes) ? data.tank_sizes : []
  return {
    litros: asNumber(data.capacity_liters),
    agua: asWaterType(data.water_type),
    // `length` es el frente de la pecera y `width` la profundidad.
    ancho: asNumber(size.length),
    fondo: asNumber(size.width),
    alto: asNumber(size.height),
    desde: asNumber(data.min_liters),
    hasta: asNumber(data.max_liters),
    tamanos: TANK_SIZES.filter((item) => sizes.includes(item)),
  }
}

/**
 * Columnas `meta` y `dimensions` a guardar. Conserva las demás claves de `meta`
 * (marca, potencia, material…) y solo guarda lo que corresponde a la categoría.
 */
export function productAquariumColumns(
  group: AquariumGroup | null,
  data: ProductAquariumData,
  current?: { meta: unknown; dimensions: unknown },
) {
  const { capacity_liters, water_type, min_liters, max_liters, tank_sizes, ...meta } = asRecord(current?.meta)
  const dimensions = current?.dimensions ?? null

  if (group === 'pecera' || group === 'kit') {
    if (data.litros) meta.capacity_liters = data.litros
    if (group === 'kit' && data.agua) meta.water_type = data.agua
    return {
      meta,
      dimensions: data.ancho && data.fondo && data.alto
        ? { length: data.ancho, width: data.fondo, height: data.alto }
        : null,
    }
  }
  if (group === 'filtro' || group === 'calentador') {
    if (data.desde !== undefined) meta.min_liters = data.desde
    if (data.hasta !== undefined) meta.max_liters = data.hasta
  }
  if (group === 'iluminacion' && data.tamanos?.length) meta.tank_sizes = data.tamanos

  return { meta, dimensions }
}

export interface AnimalAquariumData {
  agua?: AquariumWater
  /** Ids de los animales con los que no puede vivir. */
  incompatibles: string[]
  /** Solo se puede llevar uno de esta especie por pecera. */
  soloUno: boolean
}

export function readAnimalAquariumData(meta: unknown): AnimalAquariumData {
  const data = asRecord(meta)
  const ids = Array.isArray(data.incompatible_with) ? data.incompatible_with : []
  return {
    agua: asWaterType(data.water_type),
    incompatibles: ids.filter((id): id is string => typeof id === 'string'),
    soloUno: data.single_specimen === true,
  }
}

/** `meta` a guardar para un animal, conservando las demás claves. */
export function animalAquariumMeta(data: AnimalAquariumData, current?: unknown) {
  return {
    ...asRecord(current),
    water_type: data.agua,
    incompatible_with: data.incompatibles,
    single_specimen: data.soloUno,
  }
}

/** Lee los campos de convivencia de los formularios de animal. */
export function animalAquariumDataFromForm(formData: FormData): AnimalAquariumData {
  return {
    agua: asWaterType(formData.get('tipoAgua')),
    incompatibles: formData.getAll('noPuedeVivirCon').filter((id): id is string => typeof id === 'string'),
    soloUno: formData.get('soloUno') === 'true',
  }
}
