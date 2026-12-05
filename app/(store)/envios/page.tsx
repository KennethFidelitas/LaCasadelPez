import type { Metadata } from 'next'
import Link from 'next/link'
import { InformationPage, InformationSection } from '@/components/store/information-page'

export const metadata: Metadata = { title: 'Envíos y entregas | La Casa del Pez' }

export default function EnviosPage() {
  return (
    <InformationPage title="Envíos y entregas" intro="Consulta con la tienda las opciones de entrega de los artículos de tu pedido.">
      <InformationSection title="Antes de hacer un pedido">
        <p>Indica cuáles artículos necesitas y tu zona de entrega cuando consultes por disponibilidad, costo y plazo. Si tu compra incluye peces vivos o una pecera a medida, consulta cómo se coordina su entrega.</p>
      </InformationSection>
      <InformationSection title="Seguimiento">
        <p>Si hiciste la compra con tu cuenta, abre <Link className="text-primary underline" href="/cuenta/pedidos">Mis pedidos</Link> y selecciona el pedido para consultar su estado. Para coordinar detalles de entrega, <Link className="text-primary underline" href="/nosotros#contacto">contacta a la tienda</Link> con el número de pedido.</p>
      </InformationSection>
      <InformationSection title="Si el pedido llegó con un problema">
        <p>Indica el número de pedido y describe qué ocurrió. Consulta también la <Link className="text-primary underline" href="/devoluciones">política de devoluciones</Link>.</p>
      </InformationSection>
    </InformationPage>
  )
}
