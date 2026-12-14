import { readAquariumOrderConfig } from '@/lib/aquarium-quote'
import { formatPrice } from '@/lib/format'

/** Detalle de una orden que llegó desde "Arma tu Pecera". No muestra nada en las demás. */
export function ConfiguracionCliente({ config }: { config: unknown }) {
  const detalle = readAquariumOrderConfig(config)
  if (!detalle) return null

  return (
    <section className="mb-6 rounded-lg border border-border p-4 text-sm">
      <h2 className="text-base font-semibold text-foreground">Pedido desde Arma tu Pecera</h2>
      <p className="mt-1 text-muted-foreground">
        {detalle.name} · {detalle.liters} L · Agua {detalle.water_type}
      </p>
      <ul className="mt-3 space-y-1">
        {detalle.items.map((item, index) => (
          <li key={index} className="flex justify-between gap-4">
            <span>{item.quantity} × {item.name}</span>
            <span className="tabular-nums">{formatPrice(item.quantity * item.unitPrice)}</span>
          </li>
        ))}
        {detalle.selection.mode === 'personalizada' && !detalle.selection.filtroId && (
          <li className="text-muted-foreground">Filtro: no seleccionado</li>
        )}
      </ul>
      {detalle.customer_notes && (
        <p className="mt-3 whitespace-pre-wrap border-t border-border pt-3">
          <span className="font-medium">Notas del cliente:</span> {detalle.customer_notes}
        </p>
      )}
    </section>
  )
}
