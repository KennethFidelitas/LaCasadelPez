-- One active request per order. Existing requests and resolved history are preserved.
CREATE UNIQUE INDEX IF NOT EXISTS return_requests_one_active_per_order
  ON public.return_requests (order_id)
  WHERE status IN ('pendiente', 'aprobada');
