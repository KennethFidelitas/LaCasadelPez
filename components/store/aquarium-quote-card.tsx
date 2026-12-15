'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Loader2, LogIn, Send, Trash2 } from 'lucide-react'
import { CUSTOM_PECERA_ID, CUSTOM_PRICE_NOTE, hasCartExtras } from '@/components/armaTuPecera/rules'
import { Button } from '@/components/ui/actions/button'
import { Input } from '@/components/ui/forms/input'
import { Label } from '@/components/ui/forms/label'
import { Textarea } from '@/components/ui/forms/textarea'
import { aquariumQuoteTotal, type AquariumQuote } from '@/lib/aquarium-quote'
import { sendAquariumQuote } from '@/lib/aquarium-quote-actions'
import { useCart } from '@/lib/cart-context'
import { formatPrice } from '@/lib/format'
import { CR_MOBILE_PATTERN } from '@/lib/phone-validation'

export interface QuoteCustomer {
  name: string
  email: string
  phone: string
}

interface AquariumQuoteCardProps {
  quote: AquariumQuote
  onSent: (orderNumber: string) => void
  /** Cliente con sesión iniciada; sin sesión no se puede enviar la solicitud. */
  customer: QuoteCustomer | null
}

export function AquariumQuoteCard({ quote, onSent, customer }: AquariumQuoteCardProps) {
  const { removeAquariumQuote, updateAquariumQuote } = useCart()
  const pathname = usePathname()
  const [isOpen, setIsOpen] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const total = aquariumQuoteTotal(quote)
  // Los presupuestos guardados antes podían ser de una pecera de catálogo o un
  // kit, o llevar también filtro y peces; eso ahora se compra en el carrito.
  const canRequest = quote.selection?.peceraId === CUSTOM_PECERA_ID && !hasCartExtras(quote.selection)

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
        cartItems: quote.cartItems,
        customerName: form.get('name'),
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
          ? `Esta pecera no se paga en el carrito. ${CUSTOM_PRICE_NOTE}`
          : 'Este presupuesto es de una versión anterior. Quitalo y volvé a armar la pecera para comprarla.'}
      </p>

      {canRequest && !!quote.cartItems?.length && (
        <p className="mt-2 text-xs text-muted-foreground">
          Lo que elegiste para esta pecera ({quote.cartItems.map((item) => `${item.quantity} × ${item.name}`).join(', ')})
          está en el carrito. Pagalo ahí y retiralo cuando recojas ese pedido, sin esperar la pecera.
        </p>
      )}
      {canRequest && !customer && (
        <Button asChild className="mt-3 w-full gap-2">
          <Link href={`/auth/login?redirect=${encodeURIComponent(pathname)}`}>
            <LogIn className="h-4 w-4" />
            Iniciá sesión para solicitarla
          </Link>
        </Button>
      )}
      {canRequest && customer && !isOpen && (
        <Button className="mt-3 w-full" onClick={() => setIsOpen(true)}>Solicitar a la tienda</Button>
      )}
      {canRequest && customer && isOpen && (
        <form onSubmit={handleSubmit} className="mt-3 grid gap-3 border-t pt-3">
          <Field id={`${quote.id}-name`} label="Nombre completo">
            <Input id={`${quote.id}-name`} name="name" autoComplete="name" maxLength={200} defaultValue={customer.name} required />
          </Field>
          <Field id={`${quote.id}-phone`} label="Celular">
            <Input
              id={`${quote.id}-phone`} name="phone" type="tel" autoComplete="tel" placeholder="8888-8888" required
              defaultValue={customer.phone} pattern={CR_MOBILE_PATTERN}
              title="Celular de Costa Rica: 8 dígitos que empiezan con 6, 7 u 8, por ejemplo 8888-8888"
            />
          </Field>
          <p className="text-xs text-muted-foreground">También te escribimos a {customer.email}.</p>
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
