import type { SupabaseClient } from '@supabase/supabase-js'

type CatalogItem = { id: string; type: 'animal' | 'product' }

export async function areCatalogItemsActive(supabase: SupabaseClient, items: CatalogItem[]) {
  const results = await Promise.all((['product', 'animal'] as const).map(async (type) => {
    const ids = [...new Set(items.filter((item) => item.type === type).map((item) => item.id))]
    if (!ids.length) return true

    const { data, error } = await supabase
      .from(type === 'product' ? 'products' : 'animals')
      .select('id')
      .eq('is_active', true)
      .in('id', ids)
    if (error) throw new Error(error.message)
    return data?.length === ids.length
  }))
  return results.every(Boolean)
}
