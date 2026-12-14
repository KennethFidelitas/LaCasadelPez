import { z } from 'zod'

export const methods = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', credito: 'Crédito', mixto: 'Mixto' }
const percent = z.number().finite().min(0).max(100).multipleOf(0.01)
export const settingsSchema = z.object({
  methods: z.array(z.enum(['efectivo', 'tarjeta', 'credito', 'mixto'])).min(1).max(4),
  terminal: z.string().trim().min(1).max(60),
  openingCash: z.number().finite().min(0).max(99999999).multipleOf(0.01),
  taxRate: percent,
  maxDiscount: percent,
  employeeCash: z.boolean(),
  employeeDiscount: z.boolean(),
  employeeCredit: z.boolean(),
}).strict().refine(s => new Set(s.methods).size === s.methods.length)
export type PosSettings = z.infer<typeof settingsSchema>
export const defaults: PosSettings = {
  methods: ['efectivo', 'tarjeta', 'credito', 'mixto'],
  terminal: 'Caja principal', openingCash: 0, taxRate: 0, maxDiscount: 100,
  employeeCash: true, employeeDiscount: true, employeeCredit: true,
}

export function posTotals(subtotal: number, discount: number, settings: PosSettings) {
  const cents = Math.round(subtotal * 100)
  const base = Math.max(0, cents - Math.round(discount * 100))
  const tax = Math.round(base * Math.round(settings.taxRate * 100) / 10000)
  const limit = Math.floor(cents * Math.round(settings.maxDiscount * 100) / 10000)
  return { tax: tax / 100, total: (base + tax) / 100, limit: limit / 100 }
}
