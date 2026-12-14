import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

type Customer = { id: string; email: string | null }

// Keep suspended borrowers in historical records, never in new credit options.
export async function activeBorrowers<T extends Customer>(profiles: T[]): Promise<T[]> {
  const blockedIds = new Set<string>()
  const blockedEmails = new Set<string>()
  const db = createAdminClient()
  for (let offset = 0; ; offset += 250) {
    const { data, error } = await db.from('customer_contacts')
      .select('auth_user_id,email').not('suspended_at', 'is', null)
      .order('id').range(offset, offset + 249)
    if (error || !data) throw new Error('No se pudo verificar la suspensión de clientes.')
    for (const row of data) {
      if (row.auth_user_id) blockedIds.add(row.auth_user_id)
      else if (row.email) blockedEmails.add(row.email.trim().toLowerCase())
    }
    if (data.length < 250) break
  }
  return profiles.filter(p => !blockedIds.has(p.id) && !blockedEmails.has(p.email?.trim().toLowerCase() ?? ''))
}
