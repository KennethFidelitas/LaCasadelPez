import { readAll } from '@/lib/supabase/read-all'
import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { customerContactFields, toCustomerContact, type CustomerContactRecord } from '@/lib/customers/types'

export async function getCustomerContacts(): Promise<CustomerContactRecord[]> {
  const supabase = await createClient()
  const { data, error } = await readAll(supabase
    .from('customer_contacts')
    .select(customerContactFields)
    .order('created_at', { ascending: false }))

  if (error) {
    throw new Error(error.message)
  }

  return (data ?? []).map(toCustomerContact)
}
