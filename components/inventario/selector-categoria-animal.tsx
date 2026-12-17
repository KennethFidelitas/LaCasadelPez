import type { Category } from '@/lib/types'

export type AnimalCategoryOption = Pick<Category, 'id' | 'name'>

export function SelectorCategoriaAnimal({
  categorias,
  categoriaActual,
}: {
  categorias: AnimalCategoryOption[]
  categoriaActual?: string | null
}) {
  const categoriaAnterior = categoriaActual && !categorias.some(({ id }) => id === categoriaActual)

  return (
    <div>
      <label htmlFor="animal-categoria" className="mb-1 block text-sm font-medium">Categoría</label>
      <select
        id="animal-categoria"
        name="categoria"
        defaultValue={categoriaActual ?? ''}
        className="w-full rounded-md border px-3 py-2"
      >
        <option value="">Sin categoría</option>
        {categoriaAnterior && <option value={categoriaActual}>Categoría actual (no disponible)</option>}
        {categorias.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </div>
  )
}
