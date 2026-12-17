'use client'

import { CheckCircle2, ChevronDown, Lock } from 'lucide-react'
import { useId, type ReactNode } from 'react'

interface StepSectionProps {
  step: number
  title: string
  description?: string
  isCompleted: boolean
  isLocked: boolean
  /** Lo que va junto al título, por ejemplo el buscador. */
  action?: ReactNode
  children: ReactNode
  /** id del contenedor, para poder bajar hasta el paso. */
  id?: string
  /** El paso se puede plegar. Sin esto se ve siempre abierto, como antes. */
  collapsible?: boolean
  open?: boolean
  onToggle?: () => void
  /** Resumen corto de lo elegido, que se ve con el paso cerrado. */
  summary?: string
  /** Botones al final del paso abierto, por ejemplo "Listo" u "Omitir". */
  footer?: ReactNode
}

export function StepSection({
  step,
  title,
  description,
  isCompleted,
  isLocked,
  action,
  children,
  id,
  collapsible = false,
  open = true,
  onToggle,
  summary,
  footer,
}: StepSectionProps) {
  const contentId = `${useId()}-contenido`
  // Un paso bloqueado se ve como siempre, aunque se pueda plegar.
  const foldable = collapsible && !isLocked
  const isOpen = !foldable || open

  const badge = (
    <div
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-medium ${
        isCompleted
          ? 'bg-teal text-white'
          : isLocked
          ? 'bg-muted text-foreground/40'
          : 'bg-teal text-white'
      }`}
    >
      {isCompleted ? <CheckCircle2 className="h-3.5 w-3.5" /> : step}
    </div>
  )

  if (foldable && !isOpen) {
    return (
      <div id={id} className="scroll-mt-24 rounded-xl border border-border bg-background">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={false}
          aria-controls={contentId}
          className="flex w-full items-center gap-3 rounded-xl p-4 text-left transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
        >
          {badge}
          <span className="min-w-0 flex-1">
            <span className="block text-base font-medium text-foreground">{title}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {summary || 'Sin seleccionar'}
            </span>
          </span>
          <span className="shrink-0 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground">
            Cambiar
          </span>
        </button>
        <div id={contentId} hidden>
          {children}
        </div>
      </div>
    )
  }

  const titleBlock = (
    <div>
      <h2 className="text-base font-medium text-foreground">{title}</h2>
      {description && (
        <p className="text-xs text-muted-foreground">{description}</p>
      )}
    </div>
  )

  return (
    <div
      id={id}
      className={`scroll-mt-24 rounded-xl border border-border bg-background p-5 transition-opacity ${
        isLocked ? 'opacity-50' : 'opacity-100'
      }`}
    >
      {foldable ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {/* Tocar el título del paso abierto lo cierra. */}
          <button
            type="button"
            onClick={onToggle}
            aria-expanded
            aria-controls={contentId}
            className="-m-1 flex items-center gap-3 rounded-md p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
          >
            {badge}
            {titleBlock}
            <ChevronDown className="h-4 w-4 shrink-0 rotate-180 text-muted-foreground" aria-hidden />
          </button>
          {action}
        </div>
      ) : (
        <div className="mb-4 flex items-center gap-3">
          {badge}
          <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
            {titleBlock}
            {isLocked ? <Lock className="h-4 w-4 text-muted-foreground" /> : action}
          </div>
        </div>
      )}

      {isLocked ? (
        <p className="text-sm text-muted-foreground">
          Completa el paso anterior para continuar.
        </p>
      ) : (
        <div id={contentId}>
          {children}
          {footer && <div className="mt-4 flex justify-end gap-2 border-t border-border pt-4">{footer}</div>}
        </div>
      )}
    </div>
  )
}
