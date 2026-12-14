import type { Fish } from './types'

export function formatColones(price: number): string {
  return `₡${price.toLocaleString('es-CR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`
}

// Recortes sin fondo (carpeta public) para la vista 3D. Las fotos de Inventario
// traen fondo y no sirven para nadar dentro de la pecera.
const FISH_CUTOUTS: Record<string, string> = {
  'AN-1786999846373': 'Betta.png',
  'AN-1787000325316': 'Neon Tetra.png',
  'AN-1786999968193': 'Guppy.png',
  'AN-1787000483426': 'goldfish.png',
  'AN-1787000079551': 'angel.png',
  'AN-1787000560237': 'pleco.png',
  'AN-1787000238649': 'corydoras.png',
  'AN-1787000681756': 'oscar.png',
  'AN-1782672696346': 'clownfish.png',
  'AN-1787001955830': 'damsel.png',
  'AN-1786999003458': 'marine-angel.png',
  'AN-1786999395189': 'tang.png',
  'AN-1787001706072': 'neon-goby.png',
  'AN-1787001797846': 'mandarin.png',
  'AN-1787002030636': 'lionfish.png',
  'AN-1787001878664': 'chromis.png',
}

/** Imagen para la vista 3D; un pez sin recorte propio usa uno genérico de su tipo de agua. */
export function fishCutout(fish: Pick<Fish, 'sku' | 'waterType'>) {
  const file = FISH_CUTOUTS[fish.sku] ?? (fish.waterType === 'dulce' ? 'Guppy.png' : 'chromis.png')
  return `/${encodeURIComponent(file)}`
}
