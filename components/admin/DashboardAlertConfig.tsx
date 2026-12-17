'use client'

// RF: Como administrador quiero configurar qué alertas veo en el dashboard

import { useState } from 'react'
import { Settings2, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/actions/button'
import {
  Dialog, DialogContent, DialogDescription,
  DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/overlays/dialog'
import { Switch } from '@/components/ui/forms/switch'
import {
  type AlertConfig,
  DEFAULT_ALERT_CONFIGS,
} from '@/lib/dashboard-alerts-config'
import { saveAlertConfig } from '@/lib/dashboard-alerts-actions'

interface Props {
  value: AlertConfig[]
  disabled?: boolean
  onConfigChange: (configs: AlertConfig[]) => void
}

export function DashboardAlertConfig({ value, onConfigChange, disabled = false }: Props) {
  const [open, setOpen] = useState(false)
  const [configs, setConfigs] = useState<AlertConfig[]>(DEFAULT_ALERT_CONFIGS)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)

  function changeOpen(next: boolean) {
    if (pending) return
    if (next) {
      setConfigs(value)
      setError(false)
    }
    setOpen(next)
  }

  function toggle(key: string) {
    setConfigs(prev => prev.map(c => c.key === key ? { ...c, enabled: !c.enabled } : c))
  }

  function handleReset() {
    setConfigs(DEFAULT_ALERT_CONFIGS)
  }

  async function handleSave() {
    setPending(true)
    setError(false)
    try {
      const result = await saveAlertConfig(Object.fromEntries(configs.map(({ key, enabled }) => [key, enabled])))
      if (!result.ok) { setError(true); return }
      onConfigChange(result.configs)
      setOpen(false)
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }

  const enabledCount = value.filter(c => c.enabled).length

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2" disabled={disabled}>
          <Settings2 className="h-4 w-4" />
          Configurar alertas
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs font-medium">
            {enabledCount}/{configs.length}
          </span>
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[90dvh] overflow-y-auto [overflow-wrap:anywhere] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Configurar alertas del dashboard</DialogTitle>
          <DialogDescription>
            Elegí qué alertas querés ver en el panel de resumen. Las preferencias se guardan en tu cuenta.
          </DialogDescription>
        </DialogHeader>

        <div className="divide-y divide-border">
          {configs.map((cfg) => (
            <div key={cfg.key} className="flex items-start gap-4 py-3">
              <Switch
                checked={cfg.enabled}
                disabled={pending}
                onCheckedChange={() => toggle(cfg.key)}
                id={`alert-${cfg.key}`}
                className="mt-0.5 shrink-0"
              />
              <label
                htmlFor={`alert-${cfg.key}`}
                className="flex-1 cursor-pointer"
              >
                <p className="text-sm font-medium text-foreground">{cfg.label}</p>
                <p className="text-xs text-muted-foreground">{cfg.description}</p>
              </label>
            </div>
          ))}
        </div>

        {error && <p role="alert" className="text-sm text-destructive">No se pudieron guardar las preferencias.</p>}
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button variant="ghost" size="sm" onClick={handleReset} disabled={pending} className="gap-2">
            <RotateCcw className="h-3.5 w-3.5" />
            Restablecer
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
            <Button onClick={handleSave} disabled={pending}>{pending ? 'Guardando…' : 'Guardar'}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
