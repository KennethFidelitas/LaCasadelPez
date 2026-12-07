import type { Metadata } from 'next'
import Link from 'next/link'
import { InformationPage, InformationSection } from '@/components/store/information-page'

export const metadata: Metadata = { title: 'Blog | La Casa del Pez' }

export default function BlogPage() {
  return (
    <InformationPage title="Blog de acuariofilia" intro="Guías breves para planificar un acuario y elegir sus habitantes.">
      <InformationSection title="Cómo preparar tu presupuesto">
        <p>Mide el espacio disponible y reserva acceso para el mantenimiento y el equipo. En <Link className="text-primary underline" href="/armaTuPecera">Arma tu Pecera</Link> puedes comparar dimensiones, anotar los componentes y guardar o imprimir el presupuesto.</p>
      </InformationSection>
      <InformationSection title="Qué revisar antes de elegir peces">
        <p>Empieza por el tipo de agua y compara el tamaño adulto, el temperamento y los cuidados de cada especie. Revisa las <Link className="text-primary underline" href="/peces">fichas de peces</Link> y consulta con la tienda si tienes dudas sobre una combinación.</p>
      </InformationSection>
    </InformationPage>
  )
}
