'use client'

import { useState, type ComponentProps, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { normalizeText } from '@/lib/aquarium-data'
import { StepSection } from './StepSection'
import type { Availability } from './rules'
import type { CatalogItem } from './types'

/** Lo que hace plegable al paso; el buscador solo se ve con el paso abierto. */
type FoldProps = Pick<
  ComponentProps<typeof StepSection>,
  'id' | 'collapsible' | 'open' | 'onToggle' | 'summary' | 'footer'
>

interface CatalogStepProps<T extends CatalogItem> extends FoldProps {
  step: number
  title: string
  description: string
  isCompleted: boolean
  isLocked: boolean
  items: T[]
  getAvailability: (item: T) => Availability
  renderItem: (item: T, availability: Availability) => ReactNode
  emptyText: string
  columns?: string
  /** Contenido fijo, fuera de la lista y del buscador. */
  before?: ReactNode
  after?: ReactNode
}

const ORDER: Record<Availability['status'], number> = { ok: 0, unconfirmed: 1, blocked: 2 }

/** Apartado con buscador y lista con desplazamiento; lo que no se puede elegir va al final. */
export function CatalogStep<T extends CatalogItem>({
  items,
  getAvailability,
  renderItem,
  emptyText,
  columns = 'sm:grid-cols-2 lg:grid-cols-3',
  before,
  after,
  ...step
}: CatalogStepProps<T>) {
  const [query, setQuery] = useState('')
  const text = normalizeText(query)
  const results = step.isLocked ? [] : items
    .filter((item) => normalizeText(item.name).includes(text))
    .map((item) => ({ item, availability: getAvailability(item) }))
    .sort((a, b) => ORDER[a.availability.status] - ORDER[b.availability.status])

  return (
    <StepSection
      {...step}
      action={items.length > 0 && (
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por nombre"
            aria-label={`Buscar en ${step.title}`}
            className="h-9 w-full rounded-md border border-border bg-background pl-8 pr-2 text-sm text-foreground outline-none transition-colors focus:border-teal"
          />
        </div>
      )}
    >
      {before}
      {results.length > 0 ? (
        <div className={`grid max-h-[29rem] grid-cols-1 gap-2 overflow-y-auto p-1 ${columns}`}>
          {results.map(({ item, availability }) => renderItem(item, availability))}
        </div>
      ) : (
        <p className="rounded-lg bg-muted/50 px-3 py-6 text-center text-sm text-muted-foreground">
          {items.length > 0 ? `No encontramos nada con "${query.trim()}".` : emptyText}
        </p>
      )}
      {after}
    </StepSection>
  )
}
