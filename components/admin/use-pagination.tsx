'use client'

import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Button } from '@/components/ui/actions/button'

export function usePagination<T>(items: readonly T[], filter = '', size = 10) {
  const [state, setState] = useState({ filter, page: 1 })
  const [printing, setPrinting] = useState(false)
  const anchor = useRef<HTMLDivElement>(null)
  const pages = Math.max(1, Math.ceil(items.length / size))
  const page = filter === state.filter ? Math.min(state.page, pages) : 1
  const start = (page - 1) * size

  if (state.filter !== filter || state.page !== page) setState({ filter, page })

  useEffect(() => {
    function showAll() {
      flushSync(() => setPrinting(true))
    }
    function restore() {
      setPrinting(false)
    }
    window.addEventListener('beforeprint', showAll)
    window.addEventListener('afterprint', restore)
    return () => {
      window.removeEventListener('beforeprint', showAll)
      window.removeEventListener('afterprint', restore)
    }
  }, [])

  function goTo(next: number) {
    setState({ filter, page: next })
    anchor.current?.scrollIntoView({ block: 'start' })
  }

  const controls = pages > 1 && (
    <nav aria-label="Paginación" className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm print:hidden">
      <span aria-live="polite" className="text-muted-foreground">
        {start + 1}–{Math.min(start + size, items.length)} de {items.length}
      </span>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" disabled={page === 1} onClick={() => goTo(page - 1)}>
          Anterior
        </Button>
        <span className="tabular-nums">{page}/{pages}</span>
        <Button type="button" variant="outline" disabled={page === pages} onClick={() => goTo(page + 1)}>
          Siguiente
        </Button>
      </div>
    </nav>
  )

  return {
    rows: printing ? items : items.slice(start, start + size),
    top: <div ref={anchor} className="h-0 scroll-mt-24" />,
    controls,
    reset: () => setState({ filter, page: 1 }),
  }
}
