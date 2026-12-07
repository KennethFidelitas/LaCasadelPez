'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/actions/button'
import { Input } from '@/components/ui/forms/input'
import { Textarea } from '@/components/ui/forms/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/overlays/dialog'
import { setCustomerSuspended, updateCustomerContact } from '@/lib/customers/actions'
import type { CustomerContactRecord } from '@/lib/customers/types'

export function CustomerContactControls({ customer, onChange }: {
  customer: CustomerContactRecord
  onChange: (customer: CustomerContactRecord) => void
}) {
  const [mode, setMode] = useState<'edit' | 'suspend' | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const suspended = Boolean(customer.suspendedAt)

  async function submit(form: FormData) {
    setPending(true)
    setError('')
    try {
      const result = mode === 'edit'
        ? await updateCustomerContact(customer.id, Object.fromEntries(form))
        : await setCustomerSuspended(customer.id, !suspended)
      if (!result.ok) { setError(result.message); return }
      onChange(result.customer)
      setMode(null)
      toast.success(mode === 'edit' ? 'Ficha actualizada.' : suspended ? 'Cliente reactivado.' : 'Cliente suspendido.')
    } catch {
      setError('No se pudo actualizar al cliente.')
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={mode !== null} onOpenChange={(open) => { if (!open && !pending) setMode(null) }}>
      <div className="mt-3 flex flex-wrap gap-2">
        <DialogTrigger asChild>
          <Button size="sm" variant="outline" onClick={() => { setError(''); setMode('edit') }}>Editar ficha</Button>
        </DialogTrigger>
        <Button size="sm" variant="outline" onClick={() => { setError(''); setMode('suspend') }}>
          {suspended ? 'Reactivar' : 'Suspender'}
        </Button>
      </div>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === 'edit' ? 'Editar ficha' : suspended ? 'Reactivar cliente' : 'Suspender cliente'}</DialogTitle>
          <DialogDescription>{customer.fullName}</DialogDescription>
        </DialogHeader>
        <form action={submit} className="grid gap-3">
          {mode === 'edit' ? (
            <>
              <label className="grid gap-1 text-sm">Nombre<Input name="firstName" defaultValue={customer.firstName} required /></label>
              <label className="grid gap-1 text-sm">Apellido<Input name="lastName" defaultValue={customer.lastName} /></label>
              <label className="grid gap-1 text-sm">Correo<Input name="email" type="email" defaultValue={customer.email} readOnly={customer.hasAccount} /></label>
              <label className="grid gap-1 text-sm">Teléfono<Input name="phone" type="tel" defaultValue={customer.phone} /></label>
              <label className="grid gap-1 text-sm">Notas<Textarea name="notes" defaultValue={customer.notes} /></label>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {suspended ? 'La ficha volverá a estar activa.' : 'La ficha conservará su historial. Si tiene una cuenta vinculada, se bloquearán los nuevos inicios de sesión.'}
            </p>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setMode(null)} disabled={pending}>Cancelar</Button>
            <Button type="submit" disabled={pending}>{pending ? 'Guardando…' : 'Confirmar'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
