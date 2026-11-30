'use server'

import { requireStaffUser } from '@/lib/auth/session'
import { parseAlertConfig } from '@/lib/dashboard-alerts-config'

export async function loadAlertConfig() {
  const { user, supabase } = await requireStaffUser('/dashboard')
  const { data, error } = await supabase.from('dashboard_alert_preferences')
    .select('settings').eq('user_id', user.id).maybeSingle()
  if (error) return { ok: false as const }
  return { ok: true as const, configs: parseAlertConfig(data?.settings) }
}

export async function saveAlertConfig(settings: unknown) {
  const { user, supabase } = await requireStaffUser('/dashboard')
  const configs = parseAlertConfig(settings)
  const { error } = await supabase.from('dashboard_alert_preferences').upsert({
    user_id: user.id,
    settings: Object.fromEntries(configs.map(({ key, enabled }) => [key, enabled])),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' })
  if (error) return { ok: false as const }
  return { ok: true as const, configs }
}
