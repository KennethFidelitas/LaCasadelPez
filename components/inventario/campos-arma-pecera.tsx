'use client'

import { Controller, useFormContext, useWatch } from 'react-hook-form'

import {
  aquariumGroup,
  tankSize,
  TANK_SIZES,
  TANK_SIZE_LABELS,
  type ProductAquariumData,
} from '@/lib/aquarium-data'
import { Input } from '@/components/ui/forms/input'
import { Label } from '@/components/ui/forms/label'
import { Checkbox } from '@/components/ui/forms/checkbox'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/display/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/forms/select'

interface CamposArmaPeceraProps {
  categorias: { id: string; name: string }[]
}

type ValoresFormulario = { category_id: string; pecera?: ProductAquariumData }

const TAMANO_LABELS = { pequena: 'Pequeña', mediana: 'Mediana', grande: 'Grande' } as const

/**
 * Tarjeta opcional con lo que "Arma tu Pecera" necesita saber del producto.
 * Cambia según la categoría y no aparece en las que no necesitan datos.
 */
export function CamposArmaPecera({ categorias }: CamposArmaPeceraProps) {
  const { control } = useFormContext<ValoresFormulario>()
  const [categoryId, litros] = useWatch({ control, name: ['category_id', 'pecera.litros'] })
  const grupo = aquariumGroup(categorias.find((categoria) => categoria.id === categoryId)?.name)

  if (!grupo || grupo === 'decoracion') return null

  const esPecera = grupo === 'pecera' || grupo === 'kit'
  const capacidad = Number(litros)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Datos para Arma tu Pecera</CardTitle>
        <CardDescription>
          Opcional. Con estos datos el cliente ve qué productos son compatibles con su pecera.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {esPecera && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoNumero name="litros" label="Capacidad (litros)" placeholder="Ej: 60" />
              {grupo === 'kit' && <CampoTipoAgua />}
            </div>
            <p className={`text-xs ${capacidad > 0 ? 'text-muted-foreground' : 'text-amber-700'}`}>
              {capacidad > 0
                ? `Tamaño: ${TAMANO_LABELS[tankSize(capacidad)]}. Se calcula con los litros.`
                : 'Sin la capacidad, el cliente no podrá elegirla en Arma tu Pecera.'}
            </p>
            <div className="grid gap-4 sm:grid-cols-3">
              <CampoNumero name="ancho" label="Ancho (cm)" placeholder="Ej: 60" />
              <CampoNumero name="fondo" label="Fondo (cm)" placeholder="Ej: 35" />
              <CampoNumero name="alto" label="Alto (cm)" placeholder="Ej: 35" />
            </div>
          </>
        )}

        {(grupo === 'filtro' || grupo === 'calentador') && (
          <div className="grid gap-2">
            <p className="text-sm font-medium">¿Para peceras de cuántos litros sirve?</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoNumero name="desde" label="Desde (litros)" placeholder="Ej: 60" />
              <CampoNumero name="hasta" label="Hasta (litros)" placeholder="Ej: 150" />
            </div>
          </div>
        )}

        {grupo === 'iluminacion' && (
          <Controller
            name="pecera.tamanos"
            control={control}
            shouldUnregister
            render={({ field }) => {
              const elegidos = field.value ?? []
              return (
                <fieldset className="grid gap-3">
                  <legend className="mb-2 text-sm font-medium">Sirve para peceras</legend>
                  {TANK_SIZES.map((tamano) => (
                    <div key={tamano} className="flex items-center gap-2">
                      <Checkbox
                        id={`tamano-${tamano}`}
                        checked={elegidos.includes(tamano)}
                        onCheckedChange={(checked) =>
                          field.onChange(checked
                            ? [...elegidos, tamano]
                            : elegidos.filter((item) => item !== tamano))
                        }
                      />
                      <Label htmlFor={`tamano-${tamano}`} className="font-normal">
                        {TANK_SIZE_LABELS[tamano]}
                      </Label>
                    </div>
                  ))}
                </fieldset>
              )
            }}
          />
        )}
      </CardContent>
    </Card>
  )
}

function CampoTipoAgua() {
  const { control } = useFormContext<ValoresFormulario>()
  return (
    <Controller
      name="pecera.agua"
      control={control}
      shouldUnregister
      render={({ field }) => (
        <div className="space-y-1.5">
          <Label htmlFor="pecera-agua">Tipo de agua</Label>
          <Select value={field.value ?? ''} onValueChange={field.onChange}>
            <SelectTrigger id="pecera-agua" className="w-full">
              <SelectValue placeholder="Seleccionar tipo de agua…" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="dulce">Dulce</SelectItem>
              <SelectItem value="salada">Salada</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}
    />
  )
}

function CampoNumero({
  name,
  label,
  placeholder,
}: {
  name: 'litros' | 'ancho' | 'fondo' | 'alto' | 'desde' | 'hasta'
  label: string
  placeholder: string
}) {
  const { register, formState: { errors } } = useFormContext<ValoresFormulario>()
  const error = errors.pecera?.[name]
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`pecera-${name}`}>{label}</Label>
      <Input
        id={`pecera-${name}`}
        type="number"
        min="0"
        step="any"
        placeholder={placeholder}
        // Al cambiar de categoría el campo desaparece y su valor no se envía.
        {...register(`pecera.${name}`, { shouldUnregister: true })}
        aria-invalid={!!error}
      />
      {error && <p className="text-xs text-destructive">{error.message}</p>}
    </div>
  )
}
