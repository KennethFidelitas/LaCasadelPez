const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { resolve } = require('node:path')
const { test } = require('node:test')
const ts = require('typescript')

const customer = '00000000-0000-4000-8000-000000000001'
const otherCustomer = '00000000-0000-4000-8000-000000000002'
const ownOrder = '00000000-0000-4000-8000-000000000011'
const otherOrder = '00000000-0000-4000-8000-000000000012'
const order = { id: ownOrder, user_id: customer, status: 'entregado', payment_status: 'pagado', total: 5000, delivered_at: new Date(Date.now() - 86_400_000).toISOString() }
const other = { ...order, id: otherOrder, user_id: otherCustomer }

function loadModule(file, createClient) {
  const code = ts.transpileModule(readFileSync(resolve(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }
  const mocks = {
    'server-only': {},
    '@/lib/auth/session': { requireAdminUser() { throw Error('Unexpected admin access') } },
    'next/cache': { revalidatePath() {} },
    '@/lib/supabase/server': { createClient },
    '@/lib/supabase/admin': { createAdminClient() { throw Error('Unexpected administrative client') } },
  }
  Function('require', 'module', 'exports', code)(
    (name) => {
      if (name === './eligibility') return loadModule('lib/returns/eligibility.ts', createClient)
      if (name === '@/lib/supabase/read-all') return loadModule('lib/supabase/read-all.ts', createClient)
      return mocks[name] ?? require(name)
    },
    module, module.exports,
  )
  return module.exports
}

function fixture({ returned = [], insertError = null, lookupError = null, currentUser = customer, orderOverride = {} } = {}) {
  const writes = []
  const calls = []
  const tables = { orders: [{ ...order, ...orderOverride }, other], production_orders: [], order_items: [], return_requests: returned }
  async function createClient() {
    return {
      auth: { getUser: async () => ({ data: { user: currentUser ? { id: currentUser } : null } }) },
      from(table) {
        calls.push(table)
        let rows = tables[table]
        let inserted
        const query = {
          select() { return query },
          order() { return query },
          not(key, operator, value) { rows = rows.filter(row => row[key] !== value); return query },
          eq(key, value) { rows = rows.filter((row) => row[key] === value); return query },
          in(key, values) { rows = rows.filter((row) => values.includes(row[key])); return query },
          limit(size) { rows = rows.slice(0, size); return query },
          insert(values) { inserted = values; writes.push([table, values]); return query },
          async single() {
            if (inserted) return { data: { id: 'synthetic-request' }, error: insertError }
            return { data: rows[0] ?? null }
          },
          async maybeSingle() { return { data: rows[0] ?? null, error: table === 'return_requests' ? lookupError : null } },
          then(resolve) { resolve({ data: rows }) },
        }
        return query
      },
    }
  }
  return {
    orders: loadModule('lib/orders/customer-orders.ts', createClient),
    returns: loadModule('lib/returns/actions.ts', createClient),
    writes,
    calls,
  }
}

const request = { orderId: ownOrder, orderItemId: null, reason: 'producto_danado', details: 'Artículo llegó dañado.' }

test('customer history, limit and tracking only include owned orders', async () => {
  const { orders } = fixture()
  const expected = { ...order, custom_made: false, deposit_paid: null }
  assert.deepEqual(await orders.getCustomerOrders(customer, 1), [expected])
  assert.deepEqual(await orders.getCustomerOrderById(customer, ownOrder), expected)
  assert.equal(await orders.getCustomerOrderById(customer, otherOrder), null)
})

test('a malformed tracking ID yields not found without querying the database', async () => {
  const { orders, calls } = fixture()
  assert.equal(await orders.getCustomerOrderById(customer, 'orden-no-válida'), null)
  assert.deepEqual(calls, [])
})

test('a return request for an owned delivered order only records a pending request', async () => {
  const { returns, writes } = fixture()
  assert.deepEqual(await returns.createReturnRequest(request), { id: 'synthetic-request' })
  assert.equal(writes.length, 1)
  assert.equal(writes[0][0], 'return_requests')
  assert.equal(writes[0][1].order_id, ownOrder)
  assert.equal(writes[0][1].status, 'pendiente')
})

test('visitors and customers without ownership cannot request a return', async () => {
  const visitor = fixture({ currentUser: null })
  await assert.rejects(visitor.returns.createReturnRequest(request), /iniciar sesión/)
  assert.deepEqual(visitor.writes, [])
  const { returns, writes } = fixture()
  await assert.rejects(returns.createReturnRequest({ ...request, orderId: otherOrder }), /Pedido no encontrado/)
  assert.deepEqual(writes, [])
})

test('active return requests are displayed only to their owner', async () => {
  const own = { id: 'own', order_id: ownOrder, user_id: customer, status: 'pendiente' }
  const another = { id: 'other', order_id: otherOrder, user_id: otherCustomer, status: 'pendiente' }
  const { returns } = fixture({ returned: [own, another] })
  assert.deepEqual(await returns.getCustomerReturnRequest(ownOrder), own)
  assert.equal(await returns.getCustomerReturnRequest(otherOrder), null)
})

test('duplicate requests, lookup failure and concurrent duplicate insert are handled', async () => {
  const existing = fixture({ returned: [{ id: 'old', order_id: ownOrder, user_id: customer, status: 'aprobada' }] })
  await assert.rejects(existing.returns.createReturnRequest(request), /Ya existe/)
  assert.deepEqual(existing.writes, [])
  const failing = fixture({ lookupError: { code: '50000' } })
  await assert.rejects(failing.returns.createReturnRequest(request), /No se pudo comprobar/)
  assert.deepEqual(failing.writes, [])
  const conflict = fixture({ insertError: { code: '23505' } })
  await assert.rejects(conflict.returns.createReturnRequest(request), /Ya existe/)
})

test('returns require a recorded delivery and reject a request after the deadline', async () => {
  for (const [orderOverride, message] of [
    [{ status: 'enviado' }, /una vez entregado/],
    [{ delivered_at: null }, /No hay una fecha de entrega/],
    [{ delivered_at: '2020-01-01T00:00:00Z' }, /plazo de 15 días/],
  ]) {
    const { returns, writes } = fixture({ orderOverride })
    await assert.rejects(returns.createReturnRequest(request), message)
    assert.deepEqual(writes, [])
  }
})

test('day fifteen ends at midnight in Costa Rica', () => {
  const { getReturnEligibility } = loadModule('lib/returns/eligibility.ts')
  const received = { ...order, delivered_at: '2026-12-01T05:59:59Z' }
  assert.equal(getReturnEligibility(received, Date.parse('2026-12-16T05:59:59.999Z')).allowed, true)
  assert.equal(getReturnEligibility(received, Date.parse('2026-12-16T06:00:00Z')).allowed, false)
})
