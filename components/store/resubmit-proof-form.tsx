'use client'

// RF: El cliente vuelve a enviar el comprobante cuando la tienda rechazó el anterior.

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ImagePlus, Loader2, Upload, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/actions/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/display/card'
import { Input } from '@/components/ui/forms/input'
import { Label } from '@/components/ui/forms/label'
import { Textarea } from '@/components/ui/forms/textarea'
import { formatPrice } from '@/lib/format'
import { PAYMENT_PROOF_EXTENSIONS, PAYMENT_PROOF_MAX_MB, STORE_BANK_INFO } from '@/lib/orders/payment-proof'

type PaymentMethod = 'sinpe' | 'transferencia'

interface ResubmitProofFormProps {
  orderId: string
  total: number
  rejectionReason: string | null
}

export function ResubmitProofForm({ orderId, total, rejectionReason }: ResubmitProofFormProps) {
  const router = useRouter()
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('sinpe')
  const [transactionNumber, setTransactionNumber] = useState('')
  const [customerNotes, setCustomerNotes] = useState('')
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [proofPreview, setProofPreview] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Libera la vista previa anterior cuando cambia la imagen o se cierra la tarjeta.
  useEffect(() => {
    if (!proofPreview) return
    return () => URL.revokeObjectURL(proofPreview)
  }, [proofPreview])

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!PAYMENT_PROOF_EXTENSIONS[file.type] || file.size === 0) {
      setError('El comprobante debe ser una imagen (JPG, PNG, WEBP).')
      return
    }
    if (file.size > PAYMENT_PROOF_MAX_MB * 1024 * 1024) {
      setError(`La imagen no puede superar los ${PAYMENT_PROOF_MAX_MB} MB.`)
      return
    }
    setError(null)
    setProofFile(file)
    setProofPreview(URL.createObjectURL(file))
  }

  function removeProof() {
    setProofFile(null)
    setProofPreview(null)
  }

  async function handleSubmit() {
    if (!proofFile) { setError('Debés adjuntar el comprobante de pago.'); return }
    if (!transactionNumber.trim()) { setError('Ingresá el número de transacción.'); return }

    setLoading(true)
    setError(null)

    try {
      const fd = new FormData()
      fd.append('payment_method', paymentMethod)
      fd.append('transaction_number', transactionNumber.trim())
      fd.append('proof_image', proofFile)
      if (customerNotes.trim()) fd.append('customer_notes', customerNotes.trim())

      const res = await fetch(`/api/orders/${orderId}/comprobante`, { method: 'POST', body: fd })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) {
        setError(data?.error ?? 'No se pudo enviar el comprobante. Intentá de nuevo.')
        setLoading(false)
        return
      }

      toast.success(data.message ?? 'Recibimos tu nuevo comprobante. Lo vamos a revisar pronto.')
      // El botón queda deshabilitado hasta que la página se recarga y la tarjeta desaparece.
      router.refresh()
    } catch {
      setError('Error de conexión. Intentá de nuevo.')
      setLoading(false)
    }
  }

  return (
    <Card className="rounded-lg">
      <CardHeader>
        <CardTitle>Volver a enviar comprobante</CardTitle>
        <CardDescription>
          Hacé el pago de nuevo o revisá el anterior, y enviá el comprobante para que la tienda lo valide.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {rejectionReason && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            <p className="font-medium">Motivo del rechazo</p>
            <p className="mt-1">{rejectionReason}</p>
          </div>
        )}

        {/* Método de pago */}
        <div className="grid gap-2">
          <Label>Método de pago</Label>
          <div className="grid grid-cols-2 gap-2">
            {(['sinpe', 'transferencia'] as PaymentMethod[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPaymentMethod(m)}
                className={`rounded-lg border p-3 text-left text-sm transition-colors ${
                  paymentMethod === m
                    ? 'border-primary bg-primary/5 font-semibold text-primary'
                    : 'border-border hover:border-primary/50'
                }`}
              >
                {m === 'sinpe' ? '📱 SINPE Móvil' : '🏦 Transferencia'}
              </button>
            ))}
          </div>
        </div>

        {/* Datos de pago de la tienda */}
        <div className="rounded-lg bg-muted/50 p-4 text-sm">
          <p className="mb-2 font-semibold">
            {paymentMethod === 'sinpe' ? '📱 Enviá el pago por SINPE Móvil:' : '🏦 Realizá la transferencia a:'}
          </p>
          {paymentMethod === 'sinpe' ? (
            <div className="grid gap-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Número</span>
                <span className="font-mono font-bold">{STORE_BANK_INFO.sinpe.number}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">A nombre de</span>
                <span className="font-medium">{STORE_BANK_INFO.sinpe.name}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>Monto exacto</span>
                <span className="text-primary tabular-nums">{formatPrice(total)}</span>
              </div>
            </div>
          ) : (
            <div className="grid gap-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Banco</span>
                <span>{STORE_BANK_INFO.transferencia.bank}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Cuenta</span>
                <span className="font-mono">{STORE_BANK_INFO.transferencia.account}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">IBAN</span>
                <span className="font-mono text-xs">{STORE_BANK_INFO.transferencia.iban}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">A nombre de</span>
                <span>{STORE_BANK_INFO.transferencia.name}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>Monto exacto</span>
                <span className="text-primary tabular-nums">{formatPrice(total)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Número de transacción */}
        <div className="grid gap-2">
          <Label htmlFor="resubmit-transaction">Número de comprobante / transacción *</Label>
          <Input
            id="resubmit-transaction"
            value={transactionNumber}
            onChange={(e) => setTransactionNumber(e.target.value)}
            placeholder={paymentMethod === 'sinpe' ? 'Ej: 1234567890' : 'Ej: TXN-20260717-001'}
            maxLength={60}
          />
          <p className="text-xs text-muted-foreground">
            Encontrás este número en la confirmación del banco o en el SMS de SINPE.
          </p>
        </div>

        {/* Imagen del comprobante */}
        <div className="grid gap-2">
          <Label>Comprobante de pago (imagen) *</Label>

          {proofPreview ? (
            <div className="relative overflow-hidden rounded-lg border">
              <img src={proofPreview} alt="Comprobante" className="max-h-48 w-full object-contain" />
              <button
                type="button"
                onClick={removeProof}
                className="absolute right-2 top-2 rounded-full bg-background/80 p-1 text-foreground hover:bg-background"
                aria-label="Quitar imagen"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border py-8 text-muted-foreground transition-colors hover:border-primary hover:text-primary"
            >
              <ImagePlus className="h-8 w-8" />
              <span className="text-sm font-medium">Tocá para subir la imagen</span>
              <span className="text-xs">JPG, PNG o WEBP · Máx. {PAYMENT_PROOF_MAX_MB} MB</span>
            </button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>

        {/* Notas opcionales */}
        <div className="grid gap-2">
          <Label htmlFor="resubmit-notes">
            Notas <span className="font-normal text-muted-foreground">(opcional)</span>
          </Label>
          <Textarea
            id="resubmit-notes"
            value={customerNotes}
            onChange={(e) => setCustomerNotes(e.target.value)}
            placeholder="Ej: Pagué el monto exacto desde cuenta Banco Costa Rica..."
            rows={2}
          />
        </div>

        {error && (
          <div className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>
        )}

        <Button
          onClick={handleSubmit}
          disabled={loading || !proofFile || !transactionNumber.trim()}
          className="gap-2"
        >
          {loading ? (
            <><Loader2 className="h-4 w-4 animate-spin" />Enviando comprobante...</>
          ) : (
            <><Upload className="h-4 w-4" />Enviar comprobante nuevo</>
          )}
        </Button>
      </CardContent>
    </Card>
  )
}
