import { z } from 'zod'

export const phoneSchema = z.string().trim().refine(
  (value) => value === '' || /^\+?\d{1,15}$/.test(value),
  'Ingresá un teléfono de hasta 15 dígitos. Podés usar + al inicio.',
)

/** Celular de Costa Rica: 8 dígitos que empiezan con 6, 7 u 8, con o sin +506. */
export const CR_MOBILE_PATTERN = '(\\+?506 ?)?[678][0-9]{3}( |-)?[0-9]{4}'

export const crMobilePhoneSchema = z.string().trim()
  .transform((value) => value.replace(/[\s-]/g, '').replace(/^\+?506(?=\d{8}$)/, ''))
  .refine((value) => /^[678]\d{7}$/.test(value), 'Ingresá un celular de Costa Rica: 8 dígitos que empiezan con 6, 7 u 8.')
  .transform((value) => `${value.slice(0, 4)}-${value.slice(4)}`)
