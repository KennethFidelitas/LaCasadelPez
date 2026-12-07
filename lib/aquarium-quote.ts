import { z } from 'zod'

const aquariumQuoteSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  dimensions: z.string(),
  liters: z.number().finite().positive(),
  waterType: z.enum(['dulce', 'salada']),
  components: z.array(z.object({
    name: z.string().min(1),
    quantity: z.number().int().positive(),
    unitPrice: z.number().finite().nonnegative(),
  })).min(1),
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

export function aquariumQuoteTotal(quote: AquariumQuote) {
  return quote.components.reduce((total, item) => total + item.quantity * item.unitPrice, 0)
}
