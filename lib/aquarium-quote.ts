import { z } from 'zod'

export const MAX_CUSTOM_SIDE_CM = 500

const side = z.number().positive().max(MAX_CUSTOM_SIDE_CM)

/** Lo que el cliente eligió, sin precios: el servidor lo vuelve a calcular. */
export const aquariumSelectionSchema = z.object({
  mode: z.enum(['prediseno', 'personalizada']),
  waterType: z.enum(['dulce', 'salada']),
  peceraId: z.string().min(1).max(50),
  filtroId: z.string().max(50).nullable(),
  iluminacionId: z.string().max(50).nullable(),
  accesorioIds: z.array(z.string().max(50)).max(50),
  peces: z.record(z.string().max(50), z.number().int().positive().max(1000)),
  customDimensions: z.object({ largo: side, ancho: side, alto: side }).optional(),
  customGlassType: z.enum(['claro-6mm', 'claro-8mm', 'templado-10mm', 'templado-12mm']).optional(),
})

export type AquariumSelection = z.infer<typeof aquariumSelectionSchema>

const quoteComponentSchema = z.object({
  name: z.string().min(1),
  quantity: z.number().int().positive(),
  unitPrice: z.number().finite().nonnegative(),
})

/** Lo que el cliente se llevó en el carrito junto con la pecera a la medida. */
const cartCompanionSchema = z.object({
  name: z.string().min(1).max(200),
  quantity: z.number().int().positive().max(1000),
})
export const cartCompanionsSchema = z.array(cartCompanionSchema).max(60)

const aquariumQuoteSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  dimensions: z.string(),
  liters: z.number().finite().positive(),
  waterType: z.enum(['dulce', 'salada']),
  components: z.array(quoteComponentSchema).min(1),
  // Los presupuestos guardados antes de poder enviarse a la tienda no la traen.
  selection: aquariumSelectionSchema.optional(),
  cartItems: cartCompanionsSchema.optional(),
})

export type AquariumQuote = z.infer<typeof aquariumQuoteSchema>

export function readAquariumQuotes(raw: string | null): AquariumQuote[] {
  if (!raw) return []
  try {
    const data = z.array(z.unknown()).parse(JSON.parse(raw))
    return data.flatMap((item) => {
      const result = aquariumQuoteSchema.safeParse(item)
      return result.success ? [result.data] : []
    })
  } catch {
    return []
  }
}

export function aquariumQuoteTotal(quote: Pick<AquariumQuote, 'components'>) {
  return quote.components.reduce((total, item) => total + item.quantity * item.unitPrice, 0)
}

/** Detalle que se guarda en production_orders.config. */
const aquariumOrderConfigSchema = z.object({
  source: z.literal('arma_tu_pecera'),
  name: z.string(),
  water_type: z.enum(['dulce', 'salada']),
  liters: z.number(),
  customer_notes: z.string().nullable(),
  items: z.array(quoteComponentSchema),
  selection: aquariumSelectionSchema,
  // Se pagan en el carrito; la tienda los entrega junto con la pecera.
  cart_items: cartCompanionsSchema.optional(),
  // Pedido que se crea al confirmar la orden.
  order_id: z.string().uuid().optional(),
})

export type AquariumOrderConfig = z.infer<typeof aquariumOrderConfigSchema>

export function readAquariumOrderConfig(config: unknown): AquariumOrderConfig | null {
  const result = aquariumOrderConfigSchema.safeParse(config)
  return result.success ? result.data : null
}
