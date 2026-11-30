import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { customerContactFields, toCustomerContact, type CustomerContactRecord } from '@/lib/customers/types'

export async function getCustomerContacts(): Promise<CustomerContactRecord[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('customer_contacts')
    .select(customerContactFields)
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) {
    throw new Error(error.message)
  }

  return (data ?? []).map(toCustomerContact)
}
