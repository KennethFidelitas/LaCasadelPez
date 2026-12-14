import { requireAdminUser } from '@/lib/auth/session'
import { readPosSettings } from '@/lib/pos/settings-store'
import POSClientPage from './pos-client'

export default async function POSPage() {
  await requireAdminUser('/admin/pos')

  const { settings, configured } = await readPosSettings()
  return <POSClientPage settings={configured ? settings : { ...settings, taxRate: 13 }} />
}
