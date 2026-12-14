'use client'

import { Settings } from 'lucide-react'
import { MAX_CUSTOM_SIDE_CM } from '@/lib/aquarium-quote'
import { formatColones } from './data'
import { CUSTOM_GLASS_OPTIONS, CUSTOM_PRICE_NOTE, DEFAULT_CUSTOM_DIMENSIONS, formatCustomDimensions, getCustomGlassOption } from './rules'
import type { CustomGlassType, CustomPeceraDimensions } from './types'

interface CustomPeceraCardProps {
  selected: boolean
  dimensions: CustomPeceraDimensions | null
  glassType: CustomGlassType | null
  litros: number
  price: number
  onSelect: () => void
  onChange: (key: keyof CustomPeceraDimensions, value: number) => void
  onGlassChange: (glassType: CustomGlassType) => void
}

export function CustomPeceraCard({
  selected,
  dimensions,
  glassType,
  litros,
  price,
  onSelect,
  onChange,
  onGlassChange,
}: CustomPeceraCardProps) {
  const currentDimensions = dimensions ?? DEFAULT_CUSTOM_DIMENSIONS
  const selectedGlass = getCustomGlassOption(glassType)

  return (
    <div
      className={`rounded-lg border p-3 transition-colors ${
        selected ? 'border-teal bg-secondary ring-1 ring-teal' : 'border-border bg-background hover:border-teal hover:bg-secondary'
      }`}
    >
      <button type="button" onClick={onSelect} className="w-full text-left">
        <div className="relative mb-3 h-40 w-full">
          <div className="absolute inset-0 rounded-xl bg-gradient-to-br from-primary/20 to-accent/20" />
          <div className="absolute inset-3 flex items-center justify-center rounded-md border border-dashed border-primary/40 bg-card shadow">
            <Settings className="h-8 w-8 text-primary/60" />
          </div>
        </div>
        <span className="mb-1 inline-block rounded-sm bg-accent/20 px-1.5 py-0.5 font-mono text-xs text-teal">
          {litros > 0 ? `${litros}L` : 'A medida'}
        </span>
        <div className="mb-0.5 text-sm font-medium text-foreground">Pecera a la medida</div>
        <div className="mt-0.5 text-xs text-muted-foreground">{formatCustomDimensions(currentDimensions)}</div>
        <div className="mt-0.5 text-xs text-muted-foreground">{selectedGlass.label}</div>
        <div className="mt-2 font-mono text-sm font-medium text-primary">
          {price > 0 ? `${formatColones(price)} estimado` : 'Precio pendiente'}
        </div>
      </button>

      {selected && (
        <div className="mt-3 border-t border-border pt-3">
          <div className="grid grid-cols-3 gap-2">
            <DimensionInput label="Ancho (cm)" value={currentDimensions.largo} onChange={value => onChange('largo', value)} />
            <DimensionInput label="Fondo (cm)" value={currentDimensions.ancho} onChange={value => onChange('ancho', value)} />
            <DimensionInput label="Alto (cm)" value={currentDimensions.alto} onChange={value => onChange('alto', value)} />
          </div>
          <label className="mt-3 grid gap-1 text-xs text-muted-foreground">
            Vidrio
            <select
              value={selectedGlass.id}
              onChange={event => onGlassChange(event.target.value as CustomGlassType)}
              className="h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground outline-none transition-colors focus:border-teal"
            >
              {CUSTOM_GLASS_OPTIONS.map(option => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-2 text-xs text-muted-foreground">{selectedGlass.description}</p>
          <p className="mt-2 text-xs text-foreground/80">{CUSTOM_PRICE_NOTE}</p>
        </div>
      )}
    </div>
  )
}

function DimensionInput({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="grid gap-1 text-xs text-muted-foreground">
      {label}
      <input
        type="number"
        min={1}
        max={MAX_CUSTOM_SIDE_CM}
        value={value || ''}
        onChange={event => onChange(Number(event.target.value))}
        className="h-9 rounded-md border border-border bg-background px-2 font-mono text-sm text-foreground outline-none transition-colors focus:border-teal"
      />
    </label>
  )
}
