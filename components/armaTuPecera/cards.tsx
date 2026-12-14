'use client'

import { Fish as FishIcon, Minus, Package, Plus } from 'lucide-react'
import { formatColones } from './data'
import type { Availability } from './rules'
import type { CatalogItem, Fish } from './types'

const UNCONFIRMED_TEXT = 'Compatibilidad por confirmar con la tienda'

interface ProductCardProps {
  item: CatalogItem
  /** Dato corto que distingue al artículo: litros, medidas, rango… */
  detail?: string
  availability: Availability
  selected: boolean
  fullDescription?: boolean
  onClick: () => void
}

export function ProductCard({ item, detail, availability, selected, fullDescription, onClick }: ProductCardProps) {
  const isBlocked = availability.status === 'blocked'

  return (
    <button
      type="button"
      onClick={onClick}
      // Si dejó de ser compatible estando elegido, todavía se puede quitar.
      disabled={isBlocked && !selected}
      aria-pressed={selected}
      className={`flex flex-col rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:bg-muted/40 ${
        selected ? 'border-teal bg-secondary ring-1 ring-teal' : 'border-border bg-background enabled:hover:border-teal enabled:hover:bg-secondary'
      }`}
    >
      <div className={`w-full ${isBlocked ? 'opacity-40 grayscale' : ''}`}>
        <div className="mb-2 flex h-32 w-full items-center justify-center overflow-hidden rounded-md bg-card shadow-sm">
          {item.image ? (
            <img src={item.image} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <Package className="h-8 w-8 text-primary/50" />
          )}
        </div>
        <div className="text-sm font-medium text-foreground">{item.name}</div>
        {detail && <div className="mt-0.5 text-xs text-muted-foreground">{detail}</div>}
        {item.description && (
          <p className={`mt-1 text-xs text-muted-foreground ${fullDescription ? '' : 'line-clamp-2'}`}>{item.description}</p>
        )}
      </div>
      <AvailabilityNote availability={availability} />
      <div className={`mt-auto pt-2 font-mono text-sm font-medium text-primary ${isBlocked ? 'opacity-40' : ''}`}>
        {formatColones(item.price)}
      </div>
    </button>
  )
}

function AvailabilityNote({ availability }: { availability: Availability }) {
  if (availability.status === 'ok') return null
  return availability.status === 'blocked'
    ? <p className="mt-1 text-xs font-medium text-destructive">{availability.reason}</p>
    : <p className="mt-1 text-xs text-foreground/70">{UNCONFIRMED_TEXT}</p>
}

const TEMPERAMENT_BADGE = {
  pacifico: { label: 'Pacífico', className: 'bg-accent/20 text-teal' },
  'semi-agresivo': { label: 'Semiagresivo', className: 'bg-sand/30 text-foreground/80' },
  agresivo: { label: 'Agresivo', className: 'bg-destructive/20 text-destructive' },
}

interface FishCardProps {
  fish: Fish
  quantity: number
  /** Cuántos se pueden llevar con el espacio y las existencias actuales. */
  limit: number
  availability: Availability
  onAdd: () => void
  onRemove: () => void
}

export function FishCard({ fish, quantity, limit, availability, onAdd, onRemove }: FishCardProps) {
  const badge = fish.temperament && TEMPERAMENT_BADGE[fish.temperament]
  const isBlocked = availability.status === 'blocked'
  const limitText = fish.soloUno ? 'Solo uno por pecera' : limit === 0 ? 'No hay espacio' : `Máx. ${limit}`

  return (
    <div className={`rounded-lg border p-3 transition-colors ${
      quantity > 0 ? 'border-teal bg-secondary ring-1 ring-teal' : isBlocked ? 'border-border bg-muted/40' : 'border-border bg-background'
    }`}>
      <div className={isBlocked && quantity === 0 ? 'opacity-40 grayscale' : ''}>
        <div className="mb-1.5 flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-card shadow-sm">
              {fish.image ? (
                <img src={fish.image} alt="" loading="lazy" className="h-full w-full object-cover" />
              ) : (
                <FishIcon className="h-5 w-5 text-primary/50" />
              )}
            </div>
            <div>
              <div className="text-sm font-medium leading-tight text-foreground">{fish.name}</div>
              {badge && <span className={`inline-block rounded-sm px-1.5 py-0.5 text-xs ${badge.className}`}>{badge.label}</span>}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="font-mono text-xs text-primary">{formatColones(fish.price)}</div>
            <div className="text-xs text-muted-foreground">c/u</div>
          </div>
        </div>
        <p className="line-clamp-2 text-xs text-muted-foreground">{fish.description}</p>
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        {isBlocked
          ? <span className="text-xs font-medium text-destructive">{availability.reason}</span>
          : <span className="text-xs text-muted-foreground">{limitText}</span>}
        <div className="flex shrink-0 items-center gap-1.5">
          <QuantityButton label={`Quitar un ${fish.name}`} disabled={quantity === 0} onClick={onRemove}>
            <Minus className="h-3 w-3" />
          </QuantityButton>
          <span className="w-5 text-center font-mono text-sm font-medium text-foreground">{quantity}</span>
          <QuantityButton label={`Agregar un ${fish.name}`} disabled={isBlocked || quantity >= limit} onClick={onAdd}>
            <Plus className="h-3 w-3" />
          </QuantityButton>
        </div>
      </div>
    </div>
  )
}

function QuantityButton({ label, ...props }: { label: string } & React.ComponentProps<'button'>) {
  return (
    <button
      type="button"
      aria-label={label}
      className="flex h-6 w-6 items-center justify-center rounded-md border border-border bg-background text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40"
      {...props}
    />
  )
}
