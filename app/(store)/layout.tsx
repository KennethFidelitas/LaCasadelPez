import { CartProvider } from '@/lib/cart-context'
import { StoreHeader } from '@/components/store/header'
import { StoreAssistant } from '@/components/store/store-assistant'
import { StoreFooter } from '@/components/store/footer'
import { CartDrawer } from '@/components/store/cart-drawer'
import { Toaster } from '@/components/ui/feedback/sonner'
import { createClient } from '@/lib/supabase/server'
import { getStoreSettings, buildSocialUrls } from '@/lib/store-settings'

type LayoutProfile = {
  role: 'customer' | 'admin' | 'employee'
  first_name: string | null
  last_name: string | null
  phone: string | null
}

export default async function StoreLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const {
    data: { user }, error: authError,
  } = await supabase.auth.getUser()

  let showAdminLink = false
  let customer: { name: string; email: string; phone: string } | null = null

  if (!authError && user) {
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role, first_name, last_name, phone')
      .eq('id', user.id)
      .maybeSingle<LayoutProfile>()

    showAdminLink = !profileError && profile?.role === 'admin'
    customer = {
      name: [profile?.first_name, profile?.last_name].filter(Boolean).join(' '),
      email: user.email ?? '',
      phone: profile?.phone ?? '',
    }
  }

  const settings = await getStoreSettings()
  const socialUrls = buildSocialUrls(settings.redes, settings.mapas.wazeUrl)

  return (
    <CartProvider>
      <div className="flex min-h-screen flex-col">
        <StoreHeader showAdminLink={showAdminLink} isLoggedIn={!authError && !!user} socialUrls={socialUrls} />
        <main className="flex-1">{children}</main>
        <StoreFooter />
        <CartDrawer customer={customer} />
        <StoreAssistant whatsapp={socialUrls.whatsapp} />
        <Toaster richColors position="bottom-right" />
      </div>
    </CartProvider>
  )
}
