import { z } from 'zod'
import { TANK_SIZES, WATER_TYPES } from '@/lib/aquarium-data'

export const UBICACIONES = [
  'Bodega A',
  'Bodega B',
  'Area viva',
  'Mostrador',
] as const

export const UBICACION_LABELS: Record<typeof UBICACIONES[number], string> = {
  'Bodega A': 'Bodega A',
  'Bodega B': 'Bodega B',
  'Area viva': 'Área viva',
  'Mostrador': 'Mostrador',
}

export const registroEntradaSchema = z.object({
  animal_id: z.string().uuid('Debe seleccionar un animal válido'),
  quantity: z.coerce
    .number({ invalid_type_error: 'Ingrese una cantidad válida' })
    .int('La cantidad debe ser un número entero')
    .positive('La cantidad debe ser mayor a 0'),
  purchase_price: z.coerce
    .number({ invalid_type_error: 'Ingrese un costo válido' })
    .min(0, 'El costo no puede ser negativo'),
  supplier: z.string().max(200).nullable().optional(),
  entry_date: z.string().min(1, 'La fecha es requerida'),
  notes: z.string().max(1000).nullable().optional(),
})

export type RegistroEntradaValues = z.infer<typeof registroEntradaSchema>

// ─── Entrada genérica (modal "Ajustar stock") ─────────────────────────────────
// Mismos campos/validación que registroEntradaSchema, sin animal_id: el modal
// ya conoce el id del ítem (animal o producto) por props, no lo pide en el form.

export const entradaItemSchema = registroEntradaSchema.omit({ animal_id: true })

export type EntradaItemValues = z.infer<typeof entradaItemSchema>

// ─── RF-INV-006: Registro de muerte de animales ───────────────────────────────

export const CAUSAS_MUERTE = [
  'enfermedad',
  'transporte',
  'pelea',
  'condiciones_agua',
  'edad',
  'desconocido',
  'otro',
] as const

export const CAUSA_MUERTE_LABELS: Record<typeof CAUSAS_MUERTE[number], string> = {
  enfermedad: 'Enfermedad',
  transporte: 'Transporte / traslado',
  pelea: 'Pelea entre animales',
  condiciones_agua: 'Condiciones del agua',
  edad: 'Muerte por edad',
  desconocido: 'Causa desconocida',
  otro: 'Otro',
}

export const registroMuerteSchema = z.object({
  animal_id: z.string().uuid({ message: 'Selecciona un animal válido' }),
  quantity: z.coerce
    .number({ invalid_type_error: 'Ingresa una cantidad' })
    .int()
    .min(1, 'La cantidad mínima es 1'),
  recorded_at: z.string({ required_error: 'La fecha es requerida' }).min(1, 'La fecha es requerida'),
  reason: z.enum(CAUSAS_MUERTE, { required_error: 'Selecciona una causa' }),
  notes: z.string().max(1000).optional(),
})

export type RegistroMuerteValues = z.infer<typeof registroMuerteSchema>

// ─── Salida de productos (modal "Ajustar stock") ──────────────────────────────
// Equivalente a registroMuerteSchema pero para productos: no hay evento
// biológico (no usa animal_mortality), se registra como movimiento en
// inventory_entries con entry_type='salida' (scripts/012_...).

export const MOTIVOS_SALIDA_PRODUCTO = [
  'danado',
  'vencido',
  'extraviado',
  'devolucion_proveedor',
  'uso_interno',
  'ajuste_conteo',
] as const

export const MOTIVO_SALIDA_PRODUCTO_LABELS: Record<typeof MOTIVOS_SALIDA_PRODUCTO[number], string> = {
  danado: 'Dañado',
  vencido: 'Vencido',
  extraviado: 'Extraviado',
  devolucion_proveedor: 'Devolución a proveedor',
  uso_interno: 'Uso interno',
  ajuste_conteo: 'Ajuste de conteo',
}

export const salidaProductoSchema = z.object({
  quantity: z.coerce
    .number({ invalid_type_error: 'Ingresa una cantidad' })
    .int()
    .positive('La cantidad debe ser mayor a 0'),
  recorded_at: z.string({ required_error: 'La fecha es requerida' }).min(1, 'La fecha es requerida'),
  reason: z.enum(MOTIVOS_SALIDA_PRODUCTO, { required_error: 'Selecciona un motivo' }),
  notes: z.string().max(1000).optional(),
})

export type SalidaProductoValues = z.infer<typeof salidaProductoSchema>

// Nota: "no mayor al stock" no se valida acá (el stock disponible es dinámico
// por ítem, no algo que el schema estático pueda conocer) — se valida igual
// que en registroMuerteSchema/registrarMuerteAnimal: guardia en el cliente
// (dialogo-ajuste-stock.tsx) + validación server-side en registrarSalidaProducto.

// ─── Alta de producto ──────────────────────────────────────────────────────────
// Independiente de cualquier schema de animal — no comparte forma con
// registroEntradaSchema ni con el alta de animal (agregar-animal/page.tsx).

// Un campo vacío del formulario llega como '' y significa "sin dato", no cero.
const numeroOpcional = (maximo: number) => z.preprocess(
  (value) => value === '' || value === null ? undefined : value,
  z.coerce
    .number({ invalid_type_error: 'Ingrese un número válido' })
    .min(0, 'No puede ser negativo')
    .max(maximo, `No puede superar ${maximo}`)
    .optional(),
)

// Datos opcionales para "Arma tu Pecera". El servidor decide cuáles guardar
// según la categoría (ver productAquariumColumns).
export const datosPeceraSchema = z.object({
  litros: numeroOpcional(10000),
  agua: z.enum(WATER_TYPES).optional(),
  ancho: numeroOpcional(1000),
  fondo: numeroOpcional(1000),
  alto: numeroOpcional(1000),
  desde: numeroOpcional(10000),
  hasta: numeroOpcional(10000),
  tamanos: z.array(z.enum(TANK_SIZES)).optional(),
}).superRefine((data, ctx) => {
  if (data.desde !== undefined && data.hasta !== undefined && data.hasta < data.desde) {
    ctx.addIssue({ code: 'custom', path: ['hasta'], message: 'Debe ser mayor o igual que "Desde"' })
  }
  const medidas = [data.ancho, data.fondo, data.alto].filter(Boolean)
  if (medidas.length > 0 && medidas.length < 3) {
    ctx.addIssue({ code: 'custom', path: ['alto'], message: 'Complete ancho, fondo y alto, o deje los tres vacíos' })
  }
})

const datosProductoSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es requerido').max(200),
  brand: z.string().trim().max(200).optional(),
  description: z.string().trim().min(1, 'La descripción es requerida'),
  category_id: z.string().uuid('Selecciona una categoría válida'),
  price: z.coerce
    .number({ invalid_type_error: 'Ingrese un precio válido' })
    .finite('Ingrese un precio válido')
    .min(0, 'El precio no puede ser negativo'),
  cost: z.coerce
    .number({ invalid_type_error: 'Ingrese un costo válido' })
    .finite('Ingrese un costo válido')
    .min(0, 'El costo no puede ser negativo'),
  is_featured: z.boolean(),
  quantity: z.coerce
    .number({ invalid_type_error: 'Ingrese una cantidad válida' })
    .int('La cantidad debe ser un número entero')
    .positive('La cantidad debe ser mayor a 0'),
  location: z.enum(UBICACIONES, { required_error: 'Selecciona una ubicación' }),
  low_stock_threshold: z.coerce
    .number({ invalid_type_error: 'Ingrese un número válido' })
    .int()
    .min(0, 'No puede ser negativo')
    .optional(),
  supplier: z.string().max(200).optional(),
  pecera: datosPeceraSchema.optional(),
})

export const productoSchema = datosProductoSchema.extend({
  name: datosProductoSchema.shape.name.regex(/\p{L}/u, 'El nombre debe incluir al menos una letra'),
  price: datosProductoSchema.shape.price.positive('El precio de venta debe ser mayor a 0'),
})

export type ProductoValues = z.infer<typeof productoSchema>

// Nota sobre "supplier": se recolecta en el formulario (igual que en el alta
// de animal) pero hoy no se persiste en ninguna tabla — ni `products` ni
// `inventory` tienen columna de proveedor, y agregar_animal/page.tsx tiene el
// mismo campo sin usar en su acción actual. Se mantiene la misma limitación
// por consistencia; si se quiere resolver, la opción natural es escribir una
// fila inicial en inventory_entries (entry_type='entrada') al crear el
// producto, no agregada acá porque no estaba en el alcance pedido.

// ─── Edición de producto ───────────────────────────────────────────────────────
// Mismos campos que productoSchema, sin quantity: el stock nunca se edita
// desde este formulario, solo desde el modal de Stock (Entrada/Salida), para
// no perder el rastro de auditoría en inventory_entries.

export const editarProductoSchema = productoSchema.omit({ quantity: true })

export type EditarProductoValues = z.infer<typeof editarProductoSchema>
