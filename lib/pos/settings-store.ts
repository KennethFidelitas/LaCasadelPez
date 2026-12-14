import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { defaults, settingsSchema } from './settings'

export async function readPosSettings() {
  const { data, error } = await createAdminClient().from('pos_settings')
    .select('settings').eq('id', 'singleton').maybeSingle()
  // Conservar la operación anterior durante el despliegue previo a 023.
  if (error?.code === 'PGRST205' || error?.code === '42P01') {
    return { settings: defaults, ready: false, configured: false }
  }
  if (error) throw new Error('No se pudo consultar la configuración de caja.')
  return { settings: data ? settingsSchema.parse(data.settings) : defaults, ready: true, configured: Boolean(data) }
}
