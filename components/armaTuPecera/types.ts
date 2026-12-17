import type { AquariumWater, TankSize } from '@/lib/aquarium-data'

export type WaterType = AquariumWater

/** Artículo de Inventario que se puede elegir en Arma tu Pecera. */
export interface CatalogItem {
  id: string
  type: 'product' | 'animal'
  sku: string
  name: string
  description: string
  price: number
  stock: number
  image?: string
}

export interface Pecera extends CatalogItem {
  /** Sin litros registrados no se puede elegir: no hay cómo revisar la compatibilidad. */
  litros: number | null
  dimensions: string
}

export interface Kit extends Pecera {
  waterType: WaterType | null
}

/** Filtro o calentador: peceras para las que sirve, en litros. */
export interface Equipo extends CatalogItem {
  desde?: number
  hasta?: number
}

export interface Iluminacion extends CatalogItem {
  tamanos: TankSize[]
}

export interface Accesorio extends Equipo {
  grupo: 'calentador' | 'decoracion'
}

export type FishTemperament = 'pacifico' | 'semi-agresivo' | 'agresivo'

export interface Fish extends CatalogItem {
  /** Todas las fotos de Inventario, en orden; la vista 3D busca entre ellas una sin fondo. */
  images: string[]
  waterType: WaterType
  temperament: FishTemperament | null
  incompatibleWith: string[]
  soloUno: boolean
  minLitros: number | null
  adultoCm: number | null
}

export interface AquariumCatalog {
  peceras: Pecera[]
  kits: Kit[]
  filtros: Equipo[]
  luces: Iluminacion[]
  accesorios: Accesorio[]
  peces: Fish[]
}

export type AquariumMode = 'prediseno' | 'personalizada'

export interface CustomPeceraDimensions {
  largo: number
  ancho: number
  alto: number
}

export type CustomGlassType = 'claro-6mm' | 'claro-8mm' | 'templado-10mm' | 'templado-12mm'

export interface ArmaTuPeceraState {
  mode: AquariumMode | null
  waterType: WaterType | null
  selectedPeceraId: string | null
  selectedFiltroId: string | null
  selectedIluminacionId: string | null
  accesoriosSeleccionados: Record<string, boolean>
  fishQuantities: Record<string, number>
  customDimensions?: CustomPeceraDimensions
  customGlassType?: CustomGlassType
}
