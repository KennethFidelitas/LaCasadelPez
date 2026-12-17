// app/api/orders/[id]/comprobante/route.ts
// RF: El cliente vuelve a enviar el comprobante de un pedido cuyo pago fue rechazado.
// No mueve el stock: quedó reservado al crear el pedido.

import { revalidatePath } from 'next/cache'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { PAYMENT_PROOF_EXTENSIONS, PAYMENT_PROOF_MAX_MB } from '@/lib/orders/payment-proof'

const NOT_WAITING_MESSAGE = 'Este pedido no está esperando un comprobante nuevo.'

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: orderId } = await params

    // ── Sesión del cliente ───────────────────────────────────────────────
    const supabaseUser = await createClient()
    const { data: { user } } = await supabaseUser.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Iniciá sesión para enviar el comprobante.' }, { status: 401 })
    }

    if (!z.string().uuid().safeParse(orderId).success) {
      return NextResponse.json({ error: 'No se encontró el pedido.' }, { status: 404 })
    }

    // ── Campos del formulario (mismas reglas que el checkout) ────────────
    const formData = await request.formData()
    const paymentMethod = formData.get('payment_method')
    const transaction = formData.get('transaction_number')
    const transactionNum = typeof transaction === 'string' ? transaction.trim() : ''
    const notes = formData.get('customer_notes')
    const customerNotes = typeof notes === 'string' && notes.trim() ? notes.trim().slice(0, 1000) : null
    const proofFile = formData.get('proof_image')

    if (!transactionNum || transactionNum.length > 100 || !(proofFile instanceof File)) {
      return NextResponse.json(
        { error: 'Faltan campos obligatorios: método de pago, número de transacción y comprobante.' },
        { status: 400 },
      )
    }

    if (paymentMethod !== 'sinpe' && paymentMethod !== 'transferencia') {
      return NextResponse.json({ error: 'Método de pago inválido.' }, { status: 400 })
    }

    const extension = PAYMENT_PROOF_EXTENSIONS[proofFile.type]
    if (!extension || proofFile.size === 0 || proofFile.size > PAYMENT_PROOF_MAX_MB * 1024 * 1024) {
      return NextResponse.json(
        { error: `Adjuntá un comprobante JPG, PNG o WEBP de hasta ${PAYMENT_PROOF_MAX_MB} MB.` },
        { status: 400 },
      )
    }

    const supabase = createAdminClient()

    // ── El pedido debe ser del cliente y estar con el pago rechazado ─────
    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, user_id, status, payment_status')
      .eq('id', orderId)
      .maybeSingle()

    if (orderError) {
      console.error('Error loading order for proof resubmission:', orderError)
      return NextResponse.json({ error: 'No se pudo revisar el pedido. Intentá de nuevo.' }, { status: 500 })
    }

    if (!order || order.user_id !== user.id) {
      return NextResponse.json({ error: 'No se encontró el pedido.' }, { status: 404 })
    }

    if (order.status !== 'pendiente' || order.payment_status !== 'fallido') {
      return NextResponse.json({ error: NOT_WAITING_MESSAGE }, { status: 409 })
    }

    const { data: proofs, error: proofsError } = await supabase
      .from('payment_proofs')
      .select('validation_status')
      .eq('order_id', orderId)
      .order('created_at', { ascending: false })

    if (proofsError) {
      console.error('Error loading proofs for resubmission:', proofsError)
      return NextResponse.json({ error: 'No se pudo revisar el pedido. Intentá de nuevo.' }, { status: 500 })
    }

    if ((proofs ?? []).some((proof) => proof.validation_status === 'pendiente')) {
      return NextResponse.json(
        { error: 'Ya enviaste un comprobante para este pedido y lo estamos revisando.' },
        { status: 409 },
      )
    }

    // Solo se reenvía si el último comprobante fue rechazado (así no entran
    // pedidos que nunca tuvieron comprobante, como la pecera a la medida).
    if (proofs?.[0]?.validation_status !== 'rechazado') {
      return NextResponse.json({ error: NOT_WAITING_MESSAGE }, { status: 409 })
    }

    // ── Pasar el pago a pendiente, solo si sigue en fallido ──────────────
    // Se hace antes de subir nada: si llegan dos envíos a la vez, solo uno lo
    // logra y el otro no deja un comprobante de más.
    const { data: claimed, error: claimError } = await supabase
      .from('orders')
      .update({ payment_status: 'pendiente', updated_at: new Date().toISOString() })
      .eq('id', orderId)
      .eq('status', 'pendiente')
      .eq('payment_status', 'fallido')
      .select('id')

    if (claimError) {
      console.error('Error updating order payment status:', claimError)
      return NextResponse.json({ error: 'No se pudo actualizar el pedido. Intentá de nuevo.' }, { status: 500 })
    }

    if (!claimed?.length) {
      return NextResponse.json({ error: NOT_WAITING_MESSAGE }, { status: 409 })
    }

    // Si algo falla después, el pedido vuelve a quedar con el pago fallido.
    async function restoreFailedPayment() {
      const { error } = await supabase
        .from('orders')
        .update({ payment_status: 'fallido', updated_at: new Date().toISOString() })
        .eq('id', orderId)
        .eq('payment_status', 'pendiente')
      if (error) console.error('Error restoring failed payment status:', error)
    }

    // ── Subir la imagen con un nombre nuevo (no pisa la rechazada) ───────
    const filePath = `${orderId}/comprobante-${Date.now()}.${extension}`
    const { error: uploadError } = await supabase.storage
      .from('payment-proofs')
      .upload(filePath, await proofFile.arrayBuffer(), {
        contentType: proofFile.type,
        upsert: false,
      })

    if (uploadError) {
      console.error('Error uploading resubmitted proof:', uploadError)
      await restoreFailedPayment()
      return NextResponse.json({ error: 'No se pudo subir el comprobante. Intentá de nuevo.' }, { status: 500 })
    }

    // El bucket es privado: URL firmada de 7 días, igual que en el checkout.
    const { data: signedUrlData } = await supabase.storage
      .from('payment-proofs')
      .createSignedUrl(filePath, 60 * 60 * 24 * 7)

    // ── Registrar el comprobante nuevo ───────────────────────────────────
    const { error: proofError } = await supabase
      .from('payment_proofs')
      .insert([{
        order_id: orderId,
        payment_method: paymentMethod,
        transaction_number: transactionNum,
        proof_image_path: filePath,
        proof_image_url: signedUrlData?.signedUrl ?? null,
        customer_notes: customerNotes,
        validation_status: 'pendiente',
      }])

    if (proofError) {
      console.error('Error inserting resubmitted proof:', proofError)
      const { error: removeError } = await supabase.storage.from('payment-proofs').remove([filePath])
      if (removeError) console.error('Error removing unregistered proof:', removeError)
      await restoreFailedPayment()
      return NextResponse.json({ error: 'No se pudo registrar el comprobante de pago. Intentá de nuevo.' }, { status: 500 })
    }

    revalidatePath('/cuenta', 'layout')
    revalidatePath('/admin')

    return NextResponse.json({
      ok: true,
      message: 'Recibimos tu nuevo comprobante. Lo vamos a revisar pronto.',
    })
  } catch (error) {
    console.error('POST /api/orders/[id]/comprobante error:', error)
    return NextResponse.json({ error: 'Error interno del servidor.' }, { status: 500 })
  }
}
