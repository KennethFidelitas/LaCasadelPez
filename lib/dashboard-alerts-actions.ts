'use server'

import { requireStaffUser } from '@/lib/auth/session'
import { parseAlertConfig } from '@/lib/dashboard-alerts-config'

export async function loadAlertConfig() {
  const { user, supabase } = await requireStaffUser('/dashboard')
  const now = new Date()
  const since = new Date(now.getTime() - 86_400_000).toISOString()
  const through = new Date(now.getTime() + 3 * 86_400_000).toISOString()
  const [preferences, mortality, expiring] = await Promise.all([
    supabase.from('dashboard_alert_preferences').select('settings').eq('user_id', user.id).maybeSingle(),
    supabase.from('animal_mortality').select('id', { count: 'exact', head: true })
      .gte('recorded_at', since).lte('recorded_at', now.toISOString()),
    supabase.from('apartados').select('id', { count: 'exact', head: true })
      .eq('status', 'activo').gte('expires_at', now.toISOString()).lte('expires_at', through),
  ])
  const counts = {
    recentMortality: mortality.error ? null : mortality.count,
    expiringReservations: expiring.error ? null : expiring.count,
  }
  if (preferences.error) return { ok: false as const, counts }
  return { ok: true as const, configs: parseAlertConfig(preferences.data?.settings), counts }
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
