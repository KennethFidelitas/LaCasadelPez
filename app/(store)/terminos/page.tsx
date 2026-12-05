import type { Metadata } from 'next'
import Link from 'next/link'
import { InformationPage, InformationSection } from '@/components/store/information-page'

export const metadata: Metadata = { title: 'Términos y condiciones | La Casa del Pez' }

export default function TerminosPage() {
  return (
    <InformationPage title="Términos y condiciones" intro="Información para usar la tienda en línea y dar seguimiento a tus pedidos.">
      <InformationSection title="Cuenta y datos de contacto">
        <p>Usa un correo al que tengas acceso. Desde <Link className="text-primary underline" href="/cuenta">Mi cuenta</Link> puedes consultar y actualizar tus datos de contacto.</p>
      </InformationSection>
      <InformationSection title="Productos y presupuestos">
        <p>Revisa el precio y la disponibilidad en la ficha del producto. Si preparas un presupuesto con Arma tu Pecera, consulta con la tienda los detalles de fabricación y entrega.</p>
      </InformationSection>
      <InformationSection title="Entrega y devoluciones">
        <p>Consulta las opciones de <Link className="text-primary underline" href="/envios">envío y entrega</Link> y la <Link className="text-primary underline" href="/devoluciones">política de devoluciones</Link>. Si compras con tu cuenta, puedes consultar el seguimiento en <Link className="text-primary underline" href="/cuenta/pedidos">Mis pedidos</Link>.</p>
      </InformationSection>
      <InformationSection title="Consultas">
        <p>Si tienes dudas sobre una compra, <Link className="text-primary underline" href="/nosotros#contacto">contacta a la tienda</Link> e indica tu número de pedido si ya lo tienes.</p>
      </InformationSection>
    </InformationPage>
  )
}
