import { PECERAS, PECES } from '@/components/armaTuPecera/data'
import type { Fish, Pecera } from '@/components/armaTuPecera/types'
import { createClient } from '@/lib/supabase/server'

export interface AquariumCatalog {
  peceras: Pecera[]
  peces: Fish[]
}

interface CatalogRow {
  sku: string | null
  name: string
  description: string | null
  price: number | string
  images: string[] | null
  inventory: { quantity: number | null }[] | null
}

const CATALOG_FIELDS = 'sku, name, description, price, images, inventory(quantity)'

/**
 * Catálogo de "Arma tu Pecera". Nombre, descripción, precio, imagen y
 * existencias salen de Inventario; `data.ts` solo aporta las reglas de armado
 * (litros, tipo de agua, compatibilidad) y el SKU que las enlaza.
 * Un artículo desactivado no se ofrece. Devuelve null si falla la consulta,
 * para no mostrar nunca precios que no vengan de la base.
 */
export async function getAquariumCatalog(): Promise<AquariumCatalog | null> {
  const supabase = await createClient()
  const [products, animals] = await Promise.all([
    supabase.from('products').select(CATALOG_FIELDS).eq('is_active', true).in('sku', PECERAS.map((item) => item.sku)),
    supabase.from('animals').select(CATALOG_FIELDS).eq('is_active', true).in('sku', PECES.map((item) => item.sku)),
  ])

  if (products.error || animals.error) {
    console.error('[getAquariumCatalog]', products.error ?? animals.error)
    return null
  }

  return {
    peceras: withInventory(PECERAS, products.data),
    peces: withInventory(PECES, animals.data),
  }
}

function withInventory<T extends { sku: string; image?: string }>(rules: T[], rows: CatalogRow[]) {
  const bySku = new Map(rows.map((row) => [row.sku, row]))
  return rules.flatMap((rule) => {
    const row = bySku.get(rule.sku)
    if (!row) return []
    return [{
      ...rule,
      name: row.name,
      description: row.description ?? '',
      price: Number(row.price),
      image: row.images?.[0] || rule.image,
      stock: (row.inventory ?? []).reduce((sum, item) => sum + Number(item.quantity ?? 0), 0),
    }]
  })
}
