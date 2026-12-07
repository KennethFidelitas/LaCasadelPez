'use client'

import { useState, type FormEvent } from 'react'
import { MessageCircle } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Button } from '@/components/ui/actions/button'
import { Input } from '@/components/ui/forms/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/overlays/dialog'
import { assistantMessageLimit, assistantReply, assistantTopics } from '@/lib/store-assistant'

export function StoreAssistant({ whatsapp }: { whatsapp?: string }) {
  const pathname = usePathname()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [recent, setRecent] = useState<{ question: string; reply: string; href: string; link: string } | null>(null)

  if (!pathname || !(pathname === '/' || ['/tienda', '/peces'].some((path) => pathname === path || pathname.startsWith(path + '/')))) return null

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = assistantReply(message)
    if (!result.ok) { setError(result.error); return }
    setError('')
    setRecent({ question: message.trim(), ...result.answer })
    setMessage('')
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button className="fixed bottom-5 right-5 z-40 gap-2 shadow-md" aria-label="Abrir asistente de la tienda">
          <MessageCircle className="h-4 w-4" /> Ayuda
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ayuda de La Casa del Pez</DialogTitle>
          <DialogDescription>Pregunta sobre el catálogo, el configurador o el seguimiento de pedidos.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          {Object.values(assistantTopics).map(({ label, reply, href, link }) => (
            <Button key={label} type="button" size="sm" variant="outline" onClick={() => {
              setError('')
              setRecent({ question: label, reply, href, link })
            }}>
              {label}
            </Button>
          ))}
        </div>
        <div aria-live="polite">
          {recent && (
            <div className="space-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
              <p className="break-words font-medium">{recent.question}</p>
              <p>{recent.reply}</p>
              <Link href={recent.href} className="font-medium text-primary underline">{recent.link}</Link>
            </div>
          )}
        </div>
        <form noValidate onSubmit={ask} className="space-y-2">
          <label htmlFor="assistant-question" className="text-sm font-medium">Tu pregunta</label>
          <div className="flex gap-2">
            <Input id="assistant-question" value={message} maxLength={assistantMessageLimit + 1}
              aria-invalid={Boolean(error)} aria-describedby={error ? 'assistant-error' : undefined}
              onChange={(event) => { setMessage(event.target.value); setError('') }} />
            <Button type="submit">Enviar</Button>
          </div>
          {error && <p id="assistant-error" role="alert" className="text-sm text-destructive">{error}</p>}
        </form>
        {whatsapp ? (
          <a href={whatsapp} target="_blank" rel="noreferrer" className="text-sm text-primary underline">Contactar por WhatsApp</a>
        ) : (
          <Link href="/nosotros#contacto" className="text-sm text-primary underline">Ver canales de contacto</Link>
        )}
      </DialogContent>
    </Dialog>
  )
}
