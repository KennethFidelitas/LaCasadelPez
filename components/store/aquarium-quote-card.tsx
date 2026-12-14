'use client'

import { useState, type FormEvent } from 'react'
import { Loader2, Send, Trash2 } from 'lucide-react'
import { CUSTOM_PECERA_ID, CUSTOM_PRICE_NOTE } from '@/components/armaTuPecera/rules'
import { Button } from '@/components/ui/actions/button'
import { Input } from '@/components/ui/forms/input'
import { Label } from '@/components/ui/forms/label'
import { Textarea } from '@/components/ui/forms/textarea'
import { aquariumQuoteTotal, type AquariumQuote } from '@/lib/aquarium-quote'
import { sendAquariumQuote } from '@/lib/aquarium-quote-actions'
import { useCart } from '@/lib/cart-context'
import { formatPrice } from '@/lib/format'

interface AquariumQuoteCardProps {
  quote: AquariumQuote
  onSent: (orderNumber: string) => void
}

export function AquariumQuoteCard({ quote, onSent }: AquariumQuoteCardProps) {
  const { removeAquariumQuote, updateAquariumQuote } = useCart()
  const [isOpen, setIsOpen] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const total = aquariumQuoteTotal(quote)
  // Los presupuestos guardados antes podían ser de una pecera de catálogo o un
  // kit; esos ahora se compran como artículos del carrito.
  const canRequest = quote.selection?.peceraId === CUSTOM_PECERA_ID

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setIsSending(true)
    setError(null)
    try {
      const result = await sendAquariumQuote({
        id: quote.id,
        selection: quote.selection,
        expectedTotal: total,
        customerName: form.get('name'),
        customerEmail: form.get('email'),
        customerPhone: form.get('phone'),
        customerNotes: form.get('notes'),
      })
      if (result.ok) {
        onSent(result.orderNumber)
        removeAquariumQuote(quote.id)
        return
      }
      setError(result.message)
      if (result.updatedQuote) updateAquariumQuote(result.updatedQuote)
    } catch {
      setError('Error de conexión. Intentá de nuevo.')
    } finally {
      setIsSending(false)
    }
  }

  return (
    <article className="rounded-lg border p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">{quote.name}</h3>
          <p className="text-xs text-muted-foreground">{quote.dimensions} · {quote.liters} L · Agua {quote.waterType}</p>
        </div>
        <Button variant="ghost" size="icon" disabled={isSending} onClick={() => removeAquariumQuote(quote.id)} aria-label={`Quitar presupuesto de ${quote.name}`}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      <ul className="mt-2 space-y-1 text-sm">
        {quote.components.map((item, index) => (
          <li key={index} className="flex justify-between gap-2">
            <span>{item.quantity} × {item.name}</span>
            <span>{formatPrice(item.quantity * item.unitPrice)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 border-t pt-2 text-sm font-semibold">{canRequest ? 'Total estimado' : 'Total del presupuesto'} {formatPrice(total)}</p>
      <p className="text-xs text-muted-foreground">
        {canRequest
          ? `No se paga aquí. ${CUSTOM_PRICE_NOTE} Después pagás el 50% y el resto al recibirla.`
          : 'Este presupuesto es de una versión anterior. Quitalo y volvé a armar la pecera para comprarla.'}
      </p>

      {canRequest && !isOpen && (
        <Button className="mt-3 w-full" onClick={() => setIsOpen(true)}>Solicitar a la tienda</Button>
      )}
      {canRequest && isOpen && (
        <form onSubmit={handleSubmit} className="mt-3 grid gap-3 border-t pt-3">
          <Field id={`${quote.id}-name`} label="Nombre completo">
            <Input id={`${quote.id}-name`} name="name" autoComplete="name" maxLength={200} required />
          </Field>
          <Field id={`${quote.id}-email`} label="Correo electrónico">
            <Input id={`${quote.id}-email`} name="email" type="email" autoComplete="email" required />
          </Field>
          <Field id={`${quote.id}-phone`} label="Teléfono (opcional)">
            <Input id={`${quote.id}-phone`} name="phone" type="tel" autoComplete="tel" placeholder="88881234" pattern="\+?[0-9]{1,15}" title="Solo números, con + opcional al inicio" />
          </Field>
          <Field id={`${quote.id}-notes`} label="Notas (opcional)">
            <Textarea id={`${quote.id}-notes`} name="notes" rows={2} maxLength={1000} />
          </Field>
          {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full gap-2" disabled={isSending}>
            {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {isSending ? 'Enviando...' : 'Enviar solicitud'}
          </Button>
        </form>
      )}
    </article>
  )
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  )
}
