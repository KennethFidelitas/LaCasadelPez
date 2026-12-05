import type { Metadata } from 'next'
import Link from 'next/link'
import { InformationPage, InformationSection } from '@/components/store/information-page'

export const metadata: Metadata = { title: 'Privacidad | La Casa del Pez' }

export default function PrivacidadPage() {
  return (
    <InformationPage title="Privacidad" intro="Cómo se usan los datos que proporcionas al crear una cuenta o usar la tienda en línea.">
      <InformationSection title="Datos de cuenta y operaciones">
        <p>La tienda usa el nombre, correo y teléfono que proporcionas para gestionar el acceso a tu cuenta y atender tus consultas. Los pedidos y las solicitudes de devolución se guardan para que puedas darles seguimiento y para que el equipo pueda atenderlos.</p>
      </InformationSection>
      <InformationSection title="Datos guardados en tu navegador">
        <p>La sesión utiliza cookies. El carrito y los presupuestos guardados pueden permanecer en el almacenamiento del navegador para que puedas recuperarlos cuando vuelvas desde el mismo dispositivo.</p>
      </InformationSection>
      <InformationSection title="Consultas y solicitudes sobre tus datos">
        <p>Puedes actualizar los datos disponibles en <Link className="text-primary underline" href="/cuenta">Mi cuenta</Link>. Para solicitar acceso, actualización, rectificación o supresión de datos personales, usa los <Link className="text-primary underline" href="/nosotros#contacto">canales de contacto de la tienda</Link>.</p>
      </InformationSection>
    </InformationPage>
  )
}
