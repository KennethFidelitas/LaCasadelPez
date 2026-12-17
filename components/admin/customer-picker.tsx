'use client'

import { useState } from 'react'
import { Check, Search } from 'lucide-react'
import { Button } from '@/components/ui/actions/button'
import { Input } from '@/components/ui/forms/input'
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/overlays/dialog'
import { normalizeText } from '@/lib/aquarium-data'
import type { CreditCustomerOption } from '@/lib/credits/types'

interface CustomerPickerProps {
  id: string
  customers: CreditCustomerOption[]
  value: string
  onChange: (id: string) => void
  loading?: boolean
  error?: string | null
}

export function CustomerPicker({ id, customers, value, onChange, loading, error }: CustomerPickerProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const selected = customers.find((customer) => customer.id === value)
  const terms = normalizeText(search).split(/\s+/)
  const matches = customers.filter((customer) => {
    const text = normalizeText(`${customer.label} ${customer.email ?? ''}`)
    return terms.every((term) => text.includes(term))
  })

  function changeOpen(next: boolean) {
    setOpen(next)
    if (!next) setSearch('')
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          className="w-full min-w-0 justify-between text-left"
          disabled={loading}
        >
          <span className="min-w-0 truncate">
            {selected ? selected.label : loading ? 'Cargando clientes…' : 'Seleccionar cliente'}
          </span>
          <Search aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[85dvh] flex-col overflow-hidden p-4 sm:p-6">
        <DialogHeader className="pr-8">
          <DialogTitle>Seleccionar cliente</DialogTitle>
          <DialogDescription>Buscá por nombre o correo y elegí un cliente.</DialogDescription>
        </DialogHeader>
        <Input
          type="search"
          aria-label="Buscar cliente por nombre o correo"
          placeholder="Nombre o correo"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {matches.length === 0 ? (
          <p role="status" className="py-4 text-sm text-muted-foreground">
            {error ?? (customers.length ? 'No hay clientes que coincidan con la búsqueda.' : 'No hay clientes disponibles para crédito.')}
          </p>
        ) : (
          <ul className="min-h-0 overflow-y-auto overscroll-contain rounded-md border">
            {matches.map((customer) => (
              <li key={customer.id} className="border-b last:border-b-0">
                <button
                  type="button"
                  aria-current={customer.id === value ? 'true' : undefined}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                  onClick={() => {
                    onChange(customer.id)
                    changeOpen(false)
                  }}
                >
                  <span className="min-w-0 space-y-0.5 [overflow-wrap:anywhere]">
                    <span className="block text-sm font-medium">{customer.label}</span>
                    {customer.email && <span className="block text-xs text-muted-foreground">{customer.email}</span>}
                  </span>
                  {customer.id === value && <Check aria-hidden="true" className="size-4 shrink-0 text-primary" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
