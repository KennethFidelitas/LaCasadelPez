export const assistantTopics = {
  contacto: { label: 'Horario y contacto', reply: 'Consulta el horario, la ubicación y los canales de contacto publicados por la tienda.', href: '/nosotros#contacto', link: 'Ver contacto' },
  peceras: { label: 'Preparar una pecera', reply: 'Puedes escoger dimensiones, equipo y peces compatibles en el configurador. Guarda o imprime el presupuesto para consultarlo con la tienda.', href: '/armaTuPecera', link: 'Abrir Arma tu Pecera' },
  peces: { label: 'Peces disponibles', reply: 'El catálogo muestra las especies, sus cuidados y la disponibilidad de cada ficha.', href: '/peces', link: 'Ver peces' },
  pedidos: { label: 'Seguimiento de pedidos', reply: 'Inicia sesión y selecciona uno de tus pedidos para ver los artículos y su estado.', href: '/cuenta/pedidos', link: 'Ver mis pedidos' },
  devoluciones: { label: 'Devoluciones', reply: 'La política de devoluciones explica los plazos, condiciones y pasos para solicitar una devolución.', href: '/devoluciones', link: 'Ver política' },
  productos: { label: 'Buscar un producto', reply: 'Puedes buscar por nombre y revisar el stock en la ficha del producto.', href: '/buscar', link: 'Buscar en el catálogo' },
} as const

export const assistantMessageLimit = 240

const intentByTopic = [
  ['contacto', /\b(horario|ubicacion|direccion|contacto|telefono|whatsapp|abren|cierran|donde quedan)\b/],
  ['peceras', /\b(peceras?|acuarios?|presupuesto|cotizar|dimensiones|medida)\b/],
  ['pedidos', /\b(pedidos?|rastrear|rastreo|seguimiento|entrega)\b/],
  ['devoluciones', /\b(devolver|devolucion|devoluciones|cambio|reembolso)\b/],
  ['peces', /\b(peces|pez|especie|especies)\b/],
  ['productos', /\b(productos?|catalogo|precio|stock|inventario|disponibilidad)\b/],
] as const

export function assistantReply(input: string) {
  const message = input.trim()
  if (!message) return { ok: false as const, error: 'Escribe una pregunta.' }
  if (message.length > assistantMessageLimit) return { ok: false as const, error: 'La pregunta debe tener hasta 240 caracteres.' }
  const normalized = message.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const intent = intentByTopic.find(([, pattern]) => pattern.test(normalized))?.[0]
  return {
    ok: true as const,
    answer: intent ? assistantTopics[intent] : {
      reply: 'No encontré una respuesta para esa pregunta. Consulta las preguntas frecuentes o contacta a la tienda.',
      href: '/preguntas-frecuentes',
      link: 'Ver preguntas frecuentes',
    },
  }
}
