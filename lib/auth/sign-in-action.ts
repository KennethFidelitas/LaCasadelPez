'use server'

import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'
import { headers } from 'next/headers'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(1024),
})

const invalidCredentials = { ok: false as const, message: 'Correo o contraseña incorrectos.' }
const throttled = { ok: false as const, message: 'Demasiados intentos. Esperá hasta 10 minutos antes de volver a intentar.' }
const unavailable = { ok: false as const, message: 'El inicio de sesión no está disponible en este momento. Intentá de nuevo más tarde.' }

export async function signInWithAttemptLimit(input: unknown) {
  const parsed = loginSchema.safeParse(input)
  if (!parsed.success) return invalidCredentials

  try {
    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
    if (!secret) return unavailable
    const address = process.env.VERCEL === '1' ? (await headers()).get('x-vercel-forwarded-for')?.trim() : undefined
    const origin = address && isIP(address) ? address : 'unknown'
    const attemptKey = createHmac('sha256', secret)
      .update(JSON.stringify([parsed.data.email, origin])).digest('hex')

    const admin = createAdminClient()
    const { data: window, error: reservationError } = await admin.rpc('reserve_password_login_attempt', {
      p_attempt_key: attemptKey,
    })
    if (reservationError) return unavailable
    if (!window) return throttled

    const supabase = await createClient()
    const { error } = await supabase.auth.signInWithPassword(parsed.data)
    if (error) {
      if (error.status === 429) return throttled
      if ((error.status ?? 0) >= 500) return unavailable
      return invalidCredentials
    }

    // A valid login resets the current window. Subsequent windows are unaffected.
    await admin.rpc('clear_password_login_attempts', { p_attempt_key: attemptKey, p_window: window })
      .then(() => undefined, () => undefined)
    return { ok: true as const }
  } catch {
    return unavailable
  }
}
