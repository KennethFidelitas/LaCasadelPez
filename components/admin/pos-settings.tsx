'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/actions/button'
import { methods, type PosSettings } from '@/lib/pos/settings'
import { savePosSettings } from '@/lib/pos/settings-actions'

export function PosSettingsForm({ initial, onSaved }: { initial: PosSettings; onSaved: (value: PosSettings) => void }) {
  const [draft, setDraft] = useState(initial)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const field = 'block w-full rounded-md border bg-background px-3 py-2'
  const group = 'grid gap-2 rounded-lg border p-4 text-sm'
  const title = 'px-1 font-semibold'
  return (
    <form className="grid gap-4" onChange={() => setMessage('')} onSubmit={async event => {
      event.preventDefault()
      if (saving) return
      setSaving(true)
      try {
        const result = await savePosSettings(draft)
        if (!result.ok) return setMessage(result.message)
        setDraft(result.settings)
        onSaved(result.settings)
        setMessage('Configuración guardada.')
      } catch {
        setMessage('No se pudo confirmar el guardado. Volvé a cargar la página.')
      } finally {
        setSaving(false)
      }
    }}>
      <fieldset className={group} disabled={saving}>
        <legend className={title}>Formas de pago</legend>
        {(Object.keys(methods) as (keyof typeof methods)[]).map(key => (
          <label key={key}><input type="checkbox" checked={draft.methods.includes(key)}
            onChange={e => setDraft({ ...draft, methods: e.target.checked
              ? [...draft.methods, key] : draft.methods.filter(m => m !== key) })} /> {methods[key]}</label>
        ))}
        {!draft.methods.length && <p role="alert">Seleccioná al menos una forma de pago.</p>}
      </fieldset>
      <fieldset className={group} disabled={saving}>
        <legend className={title}>Caja y terminales</legend>
        <label>Nombre de la terminal<input className={field} required maxLength={60} value={draft.terminal}
          onChange={e => setDraft({ ...draft, terminal: e.target.value })} /></label>
        <label>Monto sugerido al abrir caja (₡)<input className={field} type="number" required min={0} max={99999999} step="0.01"
          value={draft.openingCash} onChange={e => setDraft({ ...draft, openingCash: Number(e.target.value) })} /></label>
      </fieldset>
      <fieldset className={group} disabled={saving}>
        <legend className={title}>Impuestos y descuentos</legend>
        {(['taxRate', 'maxDiscount'] as const).map(key => (
          <label key={key}>{key === 'taxRate' ? 'Impuesto después del descuento (%)' : 'Descuento máximo (%)'}
            <input className={field} type="number" min={0} max={100} step="0.01" required value={draft[key]}
              onChange={e => setDraft({ ...draft, [key]: Number(e.target.value) })} />
          </label>
        ))}
      </fieldset>
      <fieldset className={group} disabled={saving}>
        <legend className={title}>Permisos</legend>
        <p>Operaciones permitidas al personal con rol de empleado</p>
        {([['employeeCash', 'Abrir y cerrar caja'], ['employeeDiscount', 'Aplicar descuentos'],
          ['employeeCredit', 'Otorgar y modificar créditos']] as const).map(([key, label]) => (
          <label key={key}><input type="checkbox" checked={draft[key]}
            onChange={e => setDraft({ ...draft, [key]: e.target.checked })} /> {label}</label>
        ))}
      </fieldset>
      <Button disabled={saving || !draft.methods.length} type="submit">{saving ? 'Guardando…' : 'Guardar configuración'}</Button>
      <p role="status" className="text-sm">{message}</p>
    </form>
  )
}
