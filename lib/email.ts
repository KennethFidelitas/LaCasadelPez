import { deliver } from './email/transport'

export type SendEmailOptions = {
  to: string
  subject: string
  html: string
  text?: string
}

export type SendEmailResult = {
  sent: boolean
  id?: string
  reason?: 'provider_not_configured' | 'provider_error'
}

function htmlToText(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<li>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim()
}

export async function sendEmail(options: SendEmailOptions): Promise<SendEmailResult> {
  const result = await deliver({ ...options, text: options.text ?? htmlToText(options.html) })
  return result.ok ? { sent: true, id: result.id } : { sent: false, reason: result.reason }
}
