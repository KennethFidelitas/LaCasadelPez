'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'
import { Search, X } from 'lucide-react'
import { normalizeText, type AnimalAquariumData, type AquariumWater } from '@/lib/aquarium-data'

// Los campos se leen con FormData en los dos formularios de animal, por eso
// usan <input> con `name` en vez de react-hook-form.

export interface AnimalConvivencia {
  id: string
  name: string
  agua?: AquariumWater
}

const MAX_RESULTADOS = 6

const TipoAguaContext = createContext<{
  agua: AquariumWater | undefined
  setAgua: (agua: AquariumWater) => void
} | null>(null)

function useTipoAgua() {
  const context = useContext(TipoAguaContext)
  if (!context) throw new Error('Falta TipoAguaProvider')
  return context
}

/** Comparte el tipo de agua: decide qué animales se ofrecen en Compatibilidad. */
export function TipoAguaProvider({ inicial, children }: { inicial?: AquariumWater; children: ReactNode }) {
  const [agua, setAgua] = useState(inicial)
  return <TipoAguaContext.Provider value={{ agua, setAgua }}>{children}</TipoAguaContext.Provider>
}

export function CampoTipoAguaAnimal() {
  const { agua, setAgua } = useTipoAgua()
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">Tipo de agua *</legend>
      <div className="flex gap-6">
        {(['dulce', 'salada'] as const).map((tipo) => (
          <label key={tipo} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="tipoAgua"
              value={tipo}
              required
              checked={agua === tipo}
              onChange={() => setAgua(tipo)}
              className="h-4 w-4"
            />
            {tipo === 'dulce' ? 'Dulce' : 'Salada'}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

interface CamposCompatibilidadProps {
  animales: AnimalConvivencia[]
  inicial?: AnimalAquariumData
  /** Animales que ya marcaron a este como incompatible desde su propia ficha. */
  marcadoPor?: string[]
}

export function CamposCompatibilidad({ animales, inicial, marcadoPor = [] }: CamposCompatibilidadProps) {
  const { agua } = useTipoAgua()
  const [elegidos, setElegidos] = useState(inicial?.incompatibles ?? [])
  const [busqueda, setBusqueda] = useState('')

  const mismaAgua = (animal: AnimalConvivencia) => !agua || !animal.agua || animal.agua === agua
  // Un id que no está en la lista (animal desactivado) se conserva sin mostrarlo.
  const guardados = elegidos.filter((id) => {
    const animal = animales.find((item) => item.id === id)
    return !animal || mismaAgua(animal)
  })
  const texto = normalizeText(busqueda)
  const resultados = texto
    ? animales.filter((animal) =>
        mismaAgua(animal) && !elegidos.includes(animal.id) && normalizeText(animal.name).includes(texto))
    : []

  function agregar(id: string) {
    setElegidos((actuales) => [...actuales, id])
    setBusqueda('')
  }

  return (
    <div className="grid gap-3">
      <div>
        <label htmlFor="buscarIncompatible" className="mb-1 block text-sm font-medium">
          Compatibilidad: no puede convivir con
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input
            id="buscarIncompatible"
            type="search"
            autoComplete="off"
            value={busqueda}
            onChange={(event) => setBusqueda(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              event.preventDefault() // Enter agrega el primero, no envía el formulario.
              if (resultados[0]) agregar(resultados[0].id)
            }}
            placeholder="Buscar un animal registrado"
            className="w-full rounded-md border py-2 pl-9 pr-3"
          />
        </div>
        {texto && (
          <ul className="mt-1 divide-y rounded-md border">
            {resultados.slice(0, MAX_RESULTADOS).map((animal) => (
              <li key={animal.id}>
                <button
                  type="button"
                  onClick={() => agregar(animal.id)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50"
                >
                  {animal.name}
                  <span className="text-xs text-[#006f95]">Agregar</span>
                </button>
              </li>
            ))}
            {resultados.length === 0 && (
              <li className="px-3 py-2 text-sm text-slate-500">
                No hay animales con ese nombre{agua ? ` de agua ${agua}` : ''}.
              </li>
            )}
          </ul>
        )}
      </div>

      <ul className="flex flex-wrap gap-2 empty:hidden">
        {animales.filter((animal) => guardados.includes(animal.id)).map((animal) => (
          <li key={animal.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-3 pr-1 text-sm">
            {animal.name}
            <button
              type="button"
              onClick={() => setElegidos((actuales) => actuales.filter((id) => id !== animal.id))}
              aria-label={`Quitar ${animal.name}`}
              className="rounded-full p-1 hover:bg-slate-200"
            >
              <X className="h-3 w-3" />
            </button>
          </li>
        ))}
      </ul>
      {guardados.map((id) => <input key={id} type="hidden" name="noPuedeVivirCon" value={id} />)}

      <p className="text-xs text-slate-500">
        Los que no agregue se consideran compatibles. Basta con marcarlo en uno de los dos animales.
        {marcadoPor.length > 0 && ` Ya lo marcaron como incompatible: ${marcadoPor.join(', ')}.`}
      </p>

      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          name="soloUno"
          value="true"
          defaultChecked={inicial?.soloUno}
          className="h-4 w-4 rounded border-gray-300"
        />
        Solo uno de su especie por pecera
      </label>
    </div>
  )
}
