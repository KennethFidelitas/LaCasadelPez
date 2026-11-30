import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Preguntas frecuentes | La Casa del Pez' }

export default function PreguntasFrecuentesPage() {
  return (
    <section className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">Preguntas frecuentes</h1>
      <div className="divide-y rounded-xl border bg-card">
        <details className="p-4" open>
          <summary className="cursor-pointer font-medium">¿Cómo preparo un presupuesto de pecera?</summary>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">En <Link className="text-primary underline" href="/armaTuPecera">Arma tu Pecera</Link> puedes elegir dimensiones, equipamiento y peces compatibles. El resumen se puede guardar o imprimir.</p>
        </details>
        <details className="p-4">
          <summary className="cursor-pointer font-medium">¿Dónde consulto el estado de un pedido?</summary>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Inicia sesión y abre <Link className="text-primary underline" href="/cuenta/pedidos">Mis pedidos</Link>. Selecciona el pedido para ver los artículos y su seguimiento.</p>
        </details>
        <details className="p-4">
          <summary className="cursor-pointer font-medium">¿Dónde encuentro información sobre devoluciones?</summary>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Consulta las condiciones y los pasos en nuestra <Link className="text-primary underline" href="/devoluciones">política de devoluciones</Link>.</p>
        </details>
        <details className="p-4">
          <summary className="cursor-pointer font-medium">¿Cómo contacto a la tienda?</summary>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">El <Link className="text-primary underline" href="/nosotros#contacto">pie de página</Link> ofrece los canales de contacto, el horario y los enlaces para encontrar la tienda.</p>
        </details>
      </div>
    </section>
  )
}
