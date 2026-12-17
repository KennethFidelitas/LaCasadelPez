import type { FormEventHandler } from 'react'
import { Search } from 'lucide-react'
import { Button } from '@/components/ui/actions/button'
import { Input } from '@/components/ui/forms/input'

interface CatalogSearchFormProps {
  value: string
  onChange: (value: string) => void
  onSubmit: FormEventHandler<HTMLFormElement>
  label: string
  disabled?: boolean
}

export function CatalogSearchForm({ value, onChange, onSubmit, label, disabled }: CatalogSearchFormProps) {
  return (
    <form role="search" aria-label={label} onSubmit={onSubmit} className="flex gap-2">
      <div className="relative min-w-0 flex-1">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          aria-label={label}
          placeholder={`${label}...`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="pl-9"
        />
      </div>
      <Button type="submit" size="icon" aria-label={label} disabled={disabled}>
        <Search aria-hidden="true" className="h-4 w-4" />
      </Button>
    </form>
  )
}
