const costaRicaDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit',
})

type ReturnableOrder = { status: string; payment_status: string; delivered_at: string | null; custom_made?: boolean }

export const CUSTOM_MADE_RETURN_MESSAGE = 'Las peceras a la medida no tienen devolución porque se fabrican según tus medidas. Si tiene algún problema, contactá a la tienda.'

export function getReturnEligibility(order: ReturnableOrder, now = Date.now()) {
  if (order.custom_made) {
    return { allowed: false as const, contact: true, message: CUSTOM_MADE_RETURN_MESSAGE }
  }
  if (order.payment_status !== 'pagado') {
    return { allowed: false as const, message: 'Solo podés solicitar devolución de pedidos pagados.' }
  }
  if (['cancelado', 'reembolsado'].includes(order.status)) {
    return { allowed: false as const, message: 'Este pedido ya no permite nuevas solicitudes de devolución.' }
  }
  if (order.status !== 'entregado') {
    return { allowed: false as const, message: 'La devolución se puede solicitar una vez entregado el pedido.' }
  }
  const receivedAt = order.delivered_at ? Date.parse(order.delivered_at) : NaN
  if (!Number.isFinite(receivedAt) || receivedAt > now) {
    return {
      allowed: false as const,
      contact: true,
      message: 'No hay una fecha de entrega registrada. Contactá a la tienda para solicitar una revisión.',
    }
  }
  const [year, month, day] = costaRicaDate.format(receivedAt).split('-').map(Number)
  // Costa Rica's UTC−6 offset is constant. The day after day 15 starts at 06:00 UTC.
  const deadline = Date.UTC(year, month - 1, day + 16, 6)
  if (now >= deadline) {
    return { allowed: false as const, message: 'El plazo de 15 días naturales para solicitar una devolución ya venció.' }
  }
  return { allowed: true as const }
}
