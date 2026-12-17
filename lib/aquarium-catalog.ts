import type { AquariumCatalog, FishTemperament } from '@/components/armaTuPecera/types'
import { aquariumGroup, readAnimalAquariumData, readProductAquariumData } from '@/lib/aquarium-data'
import { createClient } from '@/lib/supabase/server'

const COMMON_FIELDS = 'id, sku, name, description, price, images, meta, inventory(quantity)'

interface CatalogRow {
  id: string
  sku: string | null
  name: string
  description: string | null
  price: number | string
  images: string[] | null
  inventory: { quantity: number | null }[] | null
}

function catalogItem<T extends 'product' | 'animal'>(type: T, row: CatalogRow) {
  return {
    id: row.id,
    type,
    sku: row.sku ?? '',
    name: row.name,
    description: row.description ?? '',
    price: Number(row.price),
    image: row.images?.[0],
    stock: (row.inventory ?? []).reduce((sum, item) => sum + Number(item.quantity ?? 0), 0),
  }
}

/**
 * Catálogo de "Arma tu Pecera": todo lo activo en Tienda y Peces, repartido por
 * categoría. Los datos de compatibilidad se llenan en los formularios de
 * Inventario. Un animal sin tipo de agua no se ofrece.
 * Devuelve null si falla la consulta, para no mostrar un catálogo a medias.
 */
export async function getAquariumCatalog(): Promise<AquariumCatalog | null> {
  const supabase = await createClient()
  const [products, animals] = await Promise.all([
    supabase.from('products').select(`${COMMON_FIELDS}, dimensions, category:categories(name)`)
      .eq('is_active', true).order('name'),
    supabase.from('animals').select(`${COMMON_FIELDS}, temperament, min_tank_size, max_size`)
      .eq('is_active', true).order('name'),
  ])

  if (products.error || animals.error) {
    console.error('[getAquariumCatalog]', products.error ?? animals.error)
    return null
  }

  const catalog: AquariumCatalog = { peceras: [], kits: [], filtros: [], luces: [], accesorios: [], peces: [] }

  for (const row of products.data) {
    const category = (Array.isArray(row.category) ? row.category[0] : row.category) as { name: string } | null
    const group = aquariumGroup(category?.name)
    if (!group) continue
    const item = catalogItem('product', row)
    const data = readProductAquariumData(row.meta, row.dimensions)

    if (group === 'pecera' || group === 'kit') {
      const tank = {
        ...item,
        litros: data.litros || null,
        dimensions: data.ancho && data.fondo && data.alto
          ? `${data.ancho} × ${data.fondo} × ${data.alto} cm`
          : 'Medidas por confirmar',
      }
      if (group === 'kit') catalog.kits.push({ ...tank, waterType: data.agua ?? null })
      else catalog.peceras.push(tank)
    } else if (group === 'filtro') {
      catalog.filtros.push({ ...item, desde: data.desde, hasta: data.hasta })
    } else if (group === 'iluminacion') {
      catalog.luces.push({ ...item, tamanos: data.tamanos ?? [] })
    } else {
      catalog.accesorios.push({ ...item, grupo: group, desde: data.desde, hasta: data.hasta })
    }
  }

  for (const row of animals.data) {
    const data = readAnimalAquariumData(row.meta)
    if (!data.agua) continue
    catalog.peces.push({
      ...catalogItem('animal', row),
      images: (row.images ?? []).filter(Boolean),
      waterType: data.agua,
      temperament: row.temperament as FishTemperament | null,
      incompatibleWith: data.incompatibles,
      soloUno: data.soloUno,
      minLitros: row.min_tank_size,
      adultoCm: row.max_size === null ? null : Number(row.max_size),
    })
  }

  catalog.peceras.sort((a, b) => (a.litros ?? Infinity) - (b.litros ?? Infinity))
  catalog.kits.sort((a, b) => (a.litros ?? Infinity) - (b.litros ?? Infinity))
  return catalog
}
