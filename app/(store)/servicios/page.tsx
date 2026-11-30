import type { Metadata } from 'next'
import Link from 'next/link'
import { Button } from '@/components/ui/actions/button'
import { buildSocialUrls, getStoreSettings } from '@/lib/store-settings'

export const metadata: Metadata = { title: 'Servicios | La Casa del Pez' }

export default async function ServiciosPage() {
  const { redes } = await getStoreSettings()
  const { whatsapp } = buildSocialUrls(redes)
  return (
    <section className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">Servicios para tu acuario</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <article className="rounded-xl border bg-card p-5">
          <h2 className="text-xl font-semibold">Diseño y fabricación a medida</h2>
          <p className="my-3 text-sm leading-6 text-muted-foreground">Configura una pecera para tu espacio e incluye el equipo y las especies de tu proyecto.</p>
          <Button asChild><Link href="/armaTuPecera">Preparar presupuesto</Link></Button>
        </article>
        <article className="rounded-xl border bg-card p-5">
          <h2 className="text-xl font-semibold">Asesoría</h2>
          <p className="my-3 text-sm leading-6 text-muted-foreground">Consulta con la tienda sobre dimensiones, equipo o compatibilidad de peces.</p>
          <Button variant="outline" asChild>
            {whatsapp ? <a href={whatsapp} target="_blank" rel="noreferrer">Consultar por WhatsApp</a> : <Link href="/nosotros#contacto">Ver contacto</Link>}
          </Button>
        </article>
      </div>
    </section>
  )
}
