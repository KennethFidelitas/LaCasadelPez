'use server'

import { requireAdminUser } from '@/lib/auth/session'
import { createAdminClient } from '@/lib/supabase/admin'
import { settingsSchema } from './settings'
import { readPosSettings } from './settings-store'

export async function loadPosSettings() {
  await requireAdminUser('/dashboard')
  return readPosSettings()
}

export async function savePosSettings(input: unknown) {
  const { user } = await requireAdminUser('/dashboard')
  const parsed = settingsSchema.safeParse(input)
  if (!parsed.success) return { ok: false as const, message: 'Revisá los métodos, el nombre de caja, los montos y los porcentajes.' }
  const { error } = await createAdminClient().from('pos_settings').upsert({
    id: 'singleton', settings: parsed.data, updated_by: user.id, updated_at: new Date().toISOString(),
  })
  if (error) return { ok: false as const, message: 'No se pudo guardar la configuración de caja.' }
  return { ok: true as const, settings: parsed.data }
}
