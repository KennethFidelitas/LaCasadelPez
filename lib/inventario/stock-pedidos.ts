// lib/inventario/stock-pedidos.ts
// Mueve el stock de la tabla inventory cuando se crea o se cancela un pedido.
// Lo usan el checkout online (con el cliente admin) y el POS / cambio de estado
// (con el cliente de la sesión del personal). No es una server action.

import type { createAdminClient } from '@/lib/supabase/admin'

type Supabase = ReturnType<typeof createAdminClient>

export type ArticuloStock = {
  product_id?: string | null
  animal_id?: string | null
  quantity: number
}

type Columna = 'product_id' | 'animal_id'
type FilaInventario = { id: string; quantity: number }

// Cuántas veces se vuelve a leer el inventario si otra compra cambió la fila
// justo entre que la leímos y la actualizamos.
const REINTENTOS = 3

/** Falta stock para completar el pedido (lo usa quien llama para responder 409). */
export class StockInsuficienteError extends Error {
  constructor(public readonly articuloId: string) {
    super('No hay stock suficiente para completar el pedido.')
    this.name = 'StockInsuficienteError'
  }
}

function claveDe(item: ArticuloStock): { columna: Columna; id: string } | null {
  if (item.product_id) return { columna: 'product_id', id: item.product_id }
  if (item.animal_id) return { columna: 'animal_id', id: item.animal_id }
  return null
}

async function leerFilas(supabase: Supabase, columna: Columna, id: string): Promise<FilaInventario[]> {
  const { data, error } = await supabase
    .from('inventory')
    .select('id, quantity')
    .eq(columna, id)
    .order('id', { ascending: true })

  if (error) throw new Error(error.message)

  return (data ?? []).map((fila) => ({ id: fila.id as string, quantity: Number(fila.quantity ?? 0) }))
}

/** Suma a una fila de inventory sin pisar un cambio que haga otra compra al mismo tiempo. */
async function sumarAFila(supabase: Supabase, filaId: string, cantidad: number) {
  for (let intento = 0; intento <= REINTENTOS; intento++) {
    const { data: fila, error: lecturaError } = await supabase
      .from('inventory')
      .select('quantity')
      .eq('id', filaId)
      .maybeSingle()

    if (lecturaError) throw new Error(lecturaError.message)
    if (!fila) throw new Error('La fila de inventario ya no existe.')

    const actual = Number(fila.quantity ?? 0)
    const { data: actualizadas, error } = await supabase
      .from('inventory')
      .update({ quantity: actual + cantidad })
      .eq('id', filaId)
      .eq('quantity', actual)
      .select('id')

    if (error) throw new Error(error.message)
    if (actualizadas?.length) return
  }

  throw new Error('El inventario cambió varias veces seguidas; no se pudo devolver el stock.')
}

/**
 * Resta del inventario las cantidades de los artículos, repartiendo entre las filas
 * de cada artículo. Si no alcanza, deja el inventario como estaba y lanza
 * StockInsuficienteError. Las líneas sin producto ni animal se ignoran.
 */
export async function descontarStock(supabase: Supabase, items: ArticuloStock[]) {
  // Un mismo artículo puede venir en varias líneas: se descuenta todo junto.
  const porArticulo = new Map<string, { columna: Columna; id: string; cantidad: number }>()
  for (const item of items) {
    const clave = claveDe(item)
    if (!clave || item.quantity <= 0) continue
    const llave = `${clave.columna}:${clave.id}`
    const actual = porArticulo.get(llave)
    porArticulo.set(llave, { ...clave, cantidad: (actual?.cantidad ?? 0) + item.quantity })
  }

  const restado: Array<{ filaId: string; cantidad: number }> = []

  async function deshacer() {
    for (const { filaId, cantidad } of restado) {
      try {
        await sumarAFila(supabase, filaId, cantidad)
      } catch (error) {
        console.error('No se pudo devolver stock al deshacer un descuento:', filaId, cantidad, error)
      }
    }
  }

  try {
    for (const articulo of porArticulo.values()) {
      let pendiente = articulo.cantidad

      for (let intento = 0; pendiente > 0; intento++) {
        if (intento > REINTENTOS) throw new StockInsuficienteError(articulo.id)

        const filas = await leerFilas(supabase, articulo.columna, articulo.id)
        const disponible = filas.reduce((suma, fila) => suma + fila.quantity, 0)
        if (disponible < pendiente) throw new StockInsuficienteError(articulo.id)

        for (const fila of filas) {
          if (pendiente <= 0) break
          if (fila.quantity <= 0) continue

          const resta = Math.min(fila.quantity, pendiente)
          // Solo se actualiza si la fila sigue teniendo lo que leímos: si otra compra
          // la cambió, no se actualiza nada y se vuelve a leer.
          const { data: actualizadas, error } = await supabase
            .from('inventory')
            .update({ quantity: fila.quantity - resta })
            .eq('id', fila.id)
            .eq('quantity', fila.quantity)
            .select('id')

          if (error) throw new Error(error.message)
          if (!actualizadas?.length) break

          restado.push({ filaId: fila.id, cantidad: resta })
          pendiente -= resta
        }
      }
    }
  } catch (error) {
    await deshacer()
    throw error
  }
}

/**
 * Devuelve al inventario lo que se vendió en un pedido: suma cada cantidad a la
 * primera fila de inventory de su producto o animal. Las líneas sin producto ni
 * animal (como la pecera a la medida) se ignoran. Si alguna línea no se pudo
 * devolver, sigue con las demás y al final lanza un error que las nombra.
 */
export async function devolverStock(supabase: Supabase, orderId: string) {
  const { data: lineas, error } = await supabase
    .from('order_items')
    .select('product_id, animal_id, name, quantity')
    .eq('order_id', orderId)

  if (error) throw new Error(error.message)

  const fallidas: string[] = []

  for (const linea of lineas ?? []) {
    const clave = claveDe(linea)
    const cantidad = Number(linea.quantity ?? 0)
    if (!clave || cantidad <= 0) continue

    try {
      const [primera] = await leerFilas(supabase, clave.columna, clave.id)
      if (!primera) throw new Error('El artículo no tiene inventario configurado.')
      await sumarAFila(supabase, primera.id, cantidad)
    } catch (lineaError) {
      console.error('No se pudo devolver stock de la línea:', orderId, linea, lineaError)
      fallidas.push(String(linea.name ?? clave.id))
    }
  }

  if (fallidas.length) {
    throw new Error(`No se pudo devolver el stock de: ${fallidas.join(', ')}. Ajustalo a mano en Inventario.`)
  }
}
