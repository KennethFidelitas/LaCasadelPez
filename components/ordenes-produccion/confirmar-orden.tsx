'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/actions/button'
import { confirmarOrdenProduccion } from '@/lib/ordenes-produccion/actions'

export function ConfirmarOrden({ id, paymentRecorded }: { id: string; paymentRecorded: boolean }) {
  const router = useRouter()
  const [verified, setVerified] = useState(false)
  const [pending, startTransition] = useTransition()

  function confirm() {
    startTransition(async () => {
      try {
        const result = await confirmarOrdenProduccion(id, verified)
        if (!result.ok) { toast.error(result.message); return }
        toast.success('Orden de producción confirmada.')
        router.refresh()
      } catch {
        toast.error('No se pudo confirmar la orden de producción.')
      }
    })
  }

  return (
    <section className="mb-6 grid gap-3 rounded-lg border p-4">
      <h2 className="font-semibold">Confirmar orden de producción</h2>
      {paymentRecorded ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={verified} disabled={pending} onChange={(event) => setVerified(event.target.checked)} />
          Verifiqué que la tienda recibió el pago o anticipo de esta orden.
        </label>
      ) : (
        <p className="text-sm text-muted-foreground">Registra y guarda primero el pago o anticipo recibido en esta orden.</p>
      )}
      <Button type="button" className="w-fit" onClick={confirm} disabled={!paymentRecorded || !verified || pending}>
        {pending ? 'Confirmando…' : 'Confirmar orden'}
      </Button>
    </section>
  )
}
