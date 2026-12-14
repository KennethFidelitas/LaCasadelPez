import 'server-only'
import { randomUUID } from 'node:crypto'
import { Resend } from 'resend'

type Message = { to: string | string[]; subject: string; text?: string; html?: string }
export type Delivery = { ok: true; id: string } | { ok: false; error: string; reason: 'provider_not_configured' | 'provider_error' }

export async function deliver(message: Message): Promise<Delivery> {
  const key = process.env.RESEND_API_KEY?.trim()
  const from = process.env.EMAIL_FROM?.trim() || process.env.RESEND_FROM?.trim() ||
    'La Casa del Pez <updates@lacasadelpez.com>'
  if (!key) {
    console.error('[Resend] Falta la clave del proveedor')
    return { ok: false, reason: 'provider_not_configured', error: 'El envío de correo no está configurado.' }
  }

  const resend = new Resend(key)
  const idempotencyKey = randomUUID()
  const to = [message.to].flat().map(address => address.trim())
  const content = message.html ? { html: message.html, text: message.text } : { text: message.text ?? '' }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data, error } = await resend.emails.send(
        { from, to, subject: message.subject, ...content }, { idempotencyKey },
      )
      if (data?.id) return { ok: true, id: data.id }
      const status = error?.statusCode
      console.error('[Resend] Envío rechazado', { status, code: error?.name, attempt })
      if (status && status < 500 && status !== 429 && status !== 408) break
    } catch {
      console.error('[Resend] Error de conexión', { attempt })
    }
    if (!attempt) await new Promise(resolve => setTimeout(resolve, 1100))
  }
  return { ok: false, reason: 'provider_error', error: 'No se pudo confirmar el envío del correo.' }
}
