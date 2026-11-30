'use server'

import { randomBytes, randomInt } from 'crypto'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendTemporaryPasswordEmail } from '@/lib/email/sender'
import { phoneSchema } from '@/lib/phone-validation'
import { customerContactFields, toCustomerContact, type CustomerContactRecord } from '@/lib/customers/types'
import { requireAdminUser } from '@/lib/auth/session'

// Genera una contraseña temporal aleatoria y segura (12 caracteres,
// garantiza al menos una mayúscula, un número y un símbolo para pasar
// las políticas de contraseña por defecto de Supabase Auth).
function createTemporaryPassword() {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghijkmnopqrstuvwxyz'
  const digits = '23456789'
  const symbols = '!@#$%*?'
  const all = upper + lower + digits + symbols

  const pick = (chars: string) => chars[randomInt(chars.length)]

  const required = [pick(upper), pick(lower), pick(digits), pick(symbols)]
  const rest = Array.from(randomBytes(8)).map((byte) => all[byte % all.length])

  const passwordChars = [...required, ...rest]
  // Mezclar (Fisher-Yates) para que los caracteres requeridos no queden siempre al inicio.
  for (let i = passwordChars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1)
    ;[passwordChars[i], passwordChars[j]] = [passwordChars[j], passwordChars[i]]
  }

  return passwordChars.join('')
}

const customerContactSchema = z
  .object({
    firstName: z.string().trim().min(1, 'El nombre es obligatorio.'),
    lastName: z.string().trim().optional().default(''),
    email: z.string().trim().email('Ingresa un correo válido.').optional().or(z.literal('')),
    phone: phoneSchema.optional().default(''),
    notes: z.string().trim().optional().default(''),
  })
  .superRefine((value, ctx) => {
    if (!value.email && !value.phone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Debes registrar al menos correo o teléfono.',
        path: ['email'],
      })
    }
  })

// ── Resultado unificado, en la misma línea que lib/customers/create-access.ts ──
export type CreateCustomerContactResult =
  | { ok: true; customer: CustomerContactRecord; accountCreated: boolean; emailFailed: boolean; message: string }
  | {
      ok: false
      code: 'VALIDATION_ERROR' | 'PERMISSION_ERROR' | 'DUPLICATE_AUTH_USER' | 'SERVER_ERROR'
      message: string
    }

export async function createCustomerContact(input: unknown): Promise<CreateCustomerContactResult> {
  // ── Validación de formulario ──────────────────────────────────────────────
  const parsed = customerContactSchema.safeParse(input)

  if (!parsed.success) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: parsed.error.issues[0]?.message ?? 'Revisa los datos del formulario.',
    }
  }

  const payload = parsed.data
  const supabase = await createClient()

  // ── Sesión y permisos ────────────────────────────────────────────────────
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError) {
    return { ok: false, code: 'SERVER_ERROR', message: userError.message }
  }

  if (!user) {
    return {
      ok: false,
      code: 'PERMISSION_ERROR',
      message: 'Debes iniciar sesión para registrar clientes.',
    }
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, role')
    .eq('id', user.id)
    .single()

  if (profileError) {
    return { ok: false, code: 'SERVER_ERROR', message: profileError.message }
  }

  if (!profile || !['admin', 'employee'].includes(profile.role)) {
    return {
      ok: false,
      code: 'PERMISSION_ERROR',
      message: 'Tu usuario no tiene permisos para registrar clientes.',
    }
  }

  let account: { id: string; email: string; password: string } | undefined

  if (payload.email) {
    const customerEmail = payload.email.toLowerCase()
    const adminSupabase = createAdminClient()

    // ── Crear la cuenta de Auth + enviar la contraseña temporal ────────────
    const temporaryPassword = createTemporaryPassword()

    const { data: createdUser, error: createUserError } = await adminSupabase.auth.admin.createUser({
      email: customerEmail,
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: {
        first_name: payload.firstName,
        last_name: payload.lastName || '',
        phone: payload.phone || '',
      },
    })

    if (createUserError || !createdUser.user?.id) {
      if (createUserError?.code === 'email_exists' || createUserError?.code === 'user_already_exists') {
        return {
          ok: false,
          code: 'DUPLICATE_AUTH_USER',
          message: `Ya existe un usuario registrado con el correo ${customerEmail}.`,
        }
      }
      return {
        ok: false,
        code: 'SERVER_ERROR',
        message: createUserError?.message || 'No se pudo crear la cuenta de autenticación del cliente.',
      }
    }

    const authUserId = createdUser.user.id

    const { error: profileWriteError } = await adminSupabase.from('profiles').upsert(
      {
        id: authUserId,
        email: customerEmail,
        first_name: payload.firstName,
        last_name: payload.lastName || null,
        phone: payload.phone || null,
        role: 'customer',
      },
      { onConflict: 'id' },
    )

    if (profileWriteError) {
      const { error: cleanupError } = await adminSupabase.auth.admin.deleteUser(authUserId)
      if (cleanupError) console.error('[createCustomerContact] Account cleanup failed:', cleanupError)
      return { ok: false, code: 'SERVER_ERROR', message: profileWriteError.message }
    }

    account = { id: authUserId, email: customerEmail, password: temporaryPassword }
  }

  // ── Registrar el contacto ────────────────────────────────────────────────
  const { data, error } = await createAdminClient()
    .from('customer_contacts')
    .insert({
      first_name: payload.firstName,
      last_name: payload.lastName || null,
      email: account?.email ?? null,
      auth_user_id: account?.id ?? null,
      phone: payload.phone || null,
      notes: payload.notes || null,
      created_by: user.id,
    })
    .select(customerContactFields)
    .single()

  if (error) {
    if (account) {
      const { error: cleanupError } = await createAdminClient().auth.admin.deleteUser(account.id)
      if (cleanupError) console.error('[createCustomerContact] Account cleanup failed:', cleanupError)
    }
    return { ok: false, code: 'SERVER_ERROR', message: error.message }
  }

  const customer = toCustomerContact(data)

  let emailFailed = false
  let message = `Cliente ${customer.fullName} registrado correctamente.`
  if (account) {
    const emailResult = await sendTemporaryPasswordEmail({
      to: account.email,
      firstName: customer.firstName,
      temporaryPassword: account.password,
    })
    emailFailed = !emailResult.ok
    if (!emailResult.ok) {
      console.error('[createCustomerContact] Temporary password email failed:', emailResult.error)
      message = `Cliente ${customer.fullName} registrado. No se pudo enviar el correo de acceso. Puede usar la opción de recuperar contraseña.`
    } else {
      message = `Cliente ${customer.fullName} registrado. Se envió su contraseña temporal por correo.`
    }
  }

  return {
    ok: true,
    customer,
    accountCreated: Boolean(account),
    emailFailed,
    message,
  }
}

type CustomerChange = { ok: true; customer: CustomerContactRecord } | { ok: false; message: string }

export async function updateCustomerContact(id: string, input: unknown): Promise<CustomerChange> {
  await requireAdminUser('/dashboard?modulo=customers')
  const supabase = createAdminClient()
  const parsed = customerContactSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message }
  if (!z.string().uuid().safeParse(id).success) return { ok: false, message: 'Cliente inválido.' }

  const { data: current, error: readError } = await supabase.from('customer_contacts')
    .select('email, auth_user_id').eq('id', id).single()
  if (readError || !current) return { ok: false, message: 'No se encontró la ficha del cliente.' }
  const values = parsed.data
  const email = values.email?.toLowerCase() || null
  if (current.auth_user_id && email !== (current.email?.toLowerCase() ?? null)) {
    return { ok: false, message: 'El correo de la cuenta de acceso debe conservarse.' }
  }

  const { data, error } = await supabase.from('customer_contacts').update({
    first_name: values.firstName, last_name: values.lastName || null,
    email, phone: values.phone || null,
    notes: values.notes || null, updated_at: new Date().toISOString(),
  }).eq('id', id).select(customerContactFields).single()
  if (error || !data) return { ok: false, message: 'No se pudo guardar la ficha.' }
  return { ok: true, customer: toCustomerContact(data) }
}

export async function setCustomerSuspended(id: string, suspended: boolean): Promise<CustomerChange> {
  await requireAdminUser('/dashboard?modulo=customers')
  const supabase = createAdminClient()
  if (!z.string().uuid().safeParse(id).success || typeof suspended !== 'boolean') {
    return { ok: false, message: 'Solicitud inválida.' }
  }
  const { data: current, error: readError } = await supabase.from('customer_contacts')
    .select('auth_user_id, suspended_at').eq('id', id).single()
  if (readError || !current) return { ok: false, message: 'No se encontró la ficha del cliente.' }
  if (current.auth_user_id) {
    const admin = createAdminClient()
    const { data: profile } = await admin.from('profiles').select('role').eq('id', current.auth_user_id).single()
    if (profile?.role !== 'customer') return { ok: false, message: 'La cuenta vinculada no es de cliente.' }
    const { error } = await admin.auth.admin.updateUserById(current.auth_user_id, {
      ban_duration: suspended ? '876000h' : 'none',
    })
    if (error) return { ok: false, message: 'No se pudo cambiar el estado de la cuenta de acceso.' }
  }
  const now = new Date().toISOString()
  const { data, error } = await supabase.from('customer_contacts').update({
    suspended_at: suspended ? current.suspended_at ?? now : null,
    updated_at: now,
  }).eq('id', id).select(customerContactFields).single()
  if (error || !data) return { ok: false, message: 'No se pudo guardar el estado de la ficha. Volvé a intentar.' }
  return { ok: true, customer: toCustomerContact(data) }
}
