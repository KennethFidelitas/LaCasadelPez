export interface CustomerContactRecord {
  id: string
  firstName: string
  lastName: string
  fullName: string
  email: string
  phone: string
  notes: string
  createdAt: string
  hasAccount: boolean
  suspendedAt: string | null
}

export const customerContactFields = 'id, first_name, last_name, email, phone, notes, created_at, auth_user_id, suspended_at'

type CustomerContactRow = {
  id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  phone: string | null
  notes: string | null
  created_at: string
  auth_user_id: string | null
  suspended_at: string | null
}

export function toCustomerContact(row: CustomerContactRow): CustomerContactRecord {
  const firstName = row.first_name ?? ''
  const lastName = row.last_name ?? ''
  return {
    id: row.id, firstName, lastName,
    fullName: [firstName, lastName].filter(Boolean).join(' ').trim() || 'Cliente sin nombre',
    email: row.email ?? '', phone: row.phone ?? '', notes: row.notes ?? '',
    createdAt: row.created_at,
    hasAccount: Boolean(row.auth_user_id),
    suspendedAt: row.suspended_at,
  }
}
