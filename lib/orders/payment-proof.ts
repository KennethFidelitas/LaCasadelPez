export const PAYMENT_PROOF_MAX_MB = 4
export const PAYMENT_PROOF_EXTENSIONS: Readonly<Record<string, string | undefined>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

// Datos de pago de la tienda: los muestran el carrito y el reenvío de comprobante.
export const STORE_BANK_INFO = {
  sinpe: {
    label: 'SINPE Móvil',
    number: '8888-8888',
    name: 'La Casa del Pez S.A.',
  },
  transferencia: {
    label: 'Transferencia bancaria',
    bank: 'Banco Nacional',
    account: '100-01-000-123456-7',
    iban: 'CR21015101001001234567',
    name: 'La Casa del Pez S.A.',
    cedula: '3-101-123456',
  },
}
