'use client'

import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { Button } from '@/components/ui/actions/button'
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

// Margen que deja el encabezado fijo de la tienda (igual que scroll-mt-24 en StepSection).
const HEADER_OFFSET = 96

/** Apartado con buscador y lista por páginas; lo que no se puede elegir va al final. */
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
  const [page, setPage] = useState(1)
  const startRef = useRef<HTMLDivElement>(null)
  const scrollOnPageChange = useRef(false)

  const text = normalizeText(query)
  // Se ordena la lista completa y después se divide en páginas.
  const results = step.isLocked ? [] : items
    .filter((item) => normalizeText(item.name).includes(text))
    .map((item) => ({ item, availability: getAvailability(item) }))
    .sort((a, b) => ORDER[a.availability.status] - ORDER[b.availability.status])

  // Filas completas: 9 con 3 columnas, 8 con 2.
  const pageSize = columns.includes('grid-cols-3') ? 9 : 8
  const totalPages = Math.max(1, Math.ceil(results.length / pageSize))
  // Si la lista se achicó (otro tipo de agua, otra búsqueda), se pasa a la última página que existe.
  if (page > totalPages) setPage(totalPages)
  const currentPage = Math.min(page, totalPages)
  const pageResults = results.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  function goToPage(next: number) {
    scrollOnPageChange.current = true
    setPage(next)
  }

  // Con la página nueva ya en pantalla, si el inicio del paso quedó fuera de la vista se vuelve a él.
  useEffect(() => {
    if (!scrollOnPageChange.current) return
    scrollOnPageChange.current = false
    const element = (step.id && document.getElementById(step.id)) || startRef.current
    if (!element) return
    const { top } = element.getBoundingClientRect()
    if (top >= HEADER_OFFSET && top < window.innerHeight) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  }, [currentPage, step.id])

  return (
    <StepSection
      {...step}
      action={items.length > 0 && (
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setPage(1)
            }}
            placeholder="Buscar por nombre"
            aria-label={`Buscar en ${step.title}`}
            className="h-9 w-full rounded-md border border-border bg-background pl-8 pr-2 text-sm text-foreground outline-none transition-colors focus:border-teal"
          />
        </div>
      )}
    >
      <div ref={startRef} className="scroll-mt-24" />
      {before}
      {results.length > 0 ? (
        <>
          <div className={`grid grid-cols-1 gap-2 p-1 ${columns}`}>
            {pageResults.map(({ item, availability }) => renderItem(item, availability))}
          </div>
          {totalPages > 1 && (
            <nav
              aria-label={`Páginas de ${step.title}`}
              className="mt-3 flex flex-wrap items-center justify-between gap-2"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => goToPage(currentPage - 1)}
                disabled={currentPage === 1}
                aria-label={`Página anterior de ${step.title}`}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden />
                Anterior
              </Button>
              {/* En el celular va en su propia línea, arriba de los botones. */}
              <p
                aria-live="polite"
                className="order-first w-full text-center text-xs text-muted-foreground sm:order-none sm:w-auto"
              >
                Página {currentPage} de {totalPages} · {results.length} productos
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => goToPage(currentPage + 1)}
                disabled={currentPage === totalPages}
                aria-label={`Página siguiente de ${step.title}`}
              >
                Siguiente
                <ChevronRight className="h-4 w-4" aria-hidden />
              </Button>
            </nav>
          )}
        </>
      ) : (
        <p className="rounded-lg bg-muted/50 px-3 py-6 text-center text-sm text-muted-foreground">
          {items.length > 0 ? `No encontramos nada con "${query.trim()}".` : emptyText}
        </p>
      )}
      {after}
    </StepSection>
  )
}
