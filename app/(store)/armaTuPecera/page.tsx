import type { Metadata } from 'next'
import { ArmaTuPeceraBuilder } from '@/components/armaTuPecera/ArmaTuPeceraBuilder'
import { getAquariumCatalog } from '@/lib/aquarium-catalog'

export const metadata: Metadata = {
  title: 'Arma tu Pecera | La Casa del Pez',
  description:
    'Configura tu acuario a medida: elige pecera, filtro y peces compatibles paso a paso.',
}

export default async function ArmaTuPeceraPage() {
  const catalog = await getAquariumCatalog()

  if (!catalog) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-foreground">Arma tu Pecera</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          No pudimos cargar el catálogo en este momento. Intentá de nuevo en unos minutos.
        </p>
      </div>
    )
  }

  return <ArmaTuPeceraBuilder peceras={catalog.peceras} peces={catalog.peces} />
}
