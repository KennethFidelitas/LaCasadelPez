import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Button } from '@/components/ui/actions/button'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'Confirmar cuenta | La Casa del Pez',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
}

async function confirmAccount(formData: FormData) {
  'use server'

  const tokenHash = formData.get('token_hash')
  if (typeof tokenHash === 'string' && tokenHash.length > 0 && tokenHash.length <= 512) {
    const supabase = await createClient()
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' })
    if (!error) redirect('/cuenta')
  }

  redirect('/auth/confirm?error=invalid')
}

export default async function ConfirmAccountPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string | string[] }>
}) {
  const { token_hash: tokenHash } = await searchParams
  const validLink = typeof tokenHash === 'string' && tokenHash.length > 0 && tokenHash.length <= 512

  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <div className="space-y-4 rounded-xl border bg-card p-6">
        <h1 className="text-2xl font-bold">Confirmá tu cuenta</h1>
        {validLink ? (
          <form action={confirmAccount} className="space-y-4">
            <p className="text-muted-foreground">Confirmá tu correo para activar tu cuenta de La Casa del Pez.</p>
            <input type="hidden" name="token_hash" value={tokenHash} />
            <Button type="submit">Confirmar correo</Button>
          </form>
        ) : (
          <>
            <p className="text-muted-foreground">El enlace ya no es válido. Pedí otro correo de confirmación desde la página de acceso.</p>
            <Button asChild><Link href="/auth/login">Ir a iniciar sesión</Link></Button>
          </>
        )}
      </div>
    </main>
  )
}
