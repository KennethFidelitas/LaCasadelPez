const {test} = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const {readFileSync} = require('node:fs')
const path = require('node:path')

function load(file, mocks = {}) {
  const src = readFileSync(path.join(__dirname, '..', file + (file.startsWith('components/') ? '.tsx' : '.ts')), 'utf8')
  const code = ts.transpileModule(src, {compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module: ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022}}).outputText
  const module = {exports:{}}
  const resolve = name => {
    if (name in mocks) return mocks[name]
    if (name === 'server-only' || name === 'next/cache') return {}
    if (name.startsWith('@/')) return load(name.slice(2), mocks)
    if (name.startsWith('.')) return load(path.join(path.dirname(file), name), mocks)
    return require(name)
  }
  Function('require','module','exports','process',code)(resolve,module,module.exports,{env:mocks.env ?? {}})
  return module.exports
}

test('Costa Rica mantiene el vencimiento y convierte la hora UTC', () => {
  const fmt = load('lib/format')
  assert.match(fmt.formatDate('2027-03-31'), /31 de marzo/)
  assert.match(fmt.formatDateTime('2026-12-11T18:40:00Z'), /12:40/)
})

test('Los días de Costa Rica abarcan de 06:00 UTC a 06:00 UTC del día siguiente', () => {
  const { costaRicaDate, costaRicaDayStart, costaRicaDayEnd, mortalityDate } = load('lib/costa-rica-time')
  const day = '2026-12-31'
  assert.equal(costaRicaDayStart(day).toISOString(), '2026-12-31T06:00:00.000Z')
  assert.equal(costaRicaDayStart(day, 1).toISOString(), '2027-01-01T06:00:00.000Z')
  assert.equal(costaRicaDayEnd(day), '2027-01-01T05:59:59.999Z')
  assert.equal(costaRicaDate('2027-01-01T05:59:59.999Z'), day)
  assert.equal(costaRicaDate('2027-01-01T06:00:00.000Z'), '2027-01-01')
  assert.equal(mortalityDate('2026-12-31T00:00:00+00:00'), day)
  assert.equal(mortalityDate('2026-12-31T06:00:00+00:00'), day)
  assert.equal(mortalityDate('2027-01-01T05:30:00+00:00'), day)
})

test('El total de ventas del día usa la medianoche de Costa Rica', async () => {
  const time = load('lib/costa-rica-time')
  const orders = [
    { id: 'previous', created_at: '2026-12-31T05:59:00Z', total: 2000 },
    { id: 'today', created_at: '2026-12-31T06:00:00Z', total: 3000 },
    { id: 'evening', created_at: '2027-01-01T05:59:00Z', total: 5000 },
    { id: 'tomorrow', created_at: '2027-01-01T06:00:00Z', total: 7000 },
  ].map(order => ({ ...order, status: 'confirmado', payment_status: 'pagado', source: 'pos' }))
  const { getSalesDashboardData } = load('lib/pos/data', {
    '@/lib/costa-rica-time': { costaRicaDate: (value = '2027-01-01T05:30:00Z') => time.costaRicaDate(value) },
    '@/lib/supabase/server': { createClient: () => ({
      from(table) {
        return {
          select() { return this },
          order() { return this },
          not() { return this },
          range() { return { data: table === 'orders' ? orders : [], error: null } },
        }
      },
    }) },
  })

  const { summary } = await getSalesDashboardData()
  assert.equal(summary.totalSalesToday, 8000)
  assert.equal(summary.transactionsToday, 2)
})

const id = '00000000-0000-4000-8000-000000000001'
const profile = {id, email:'qa@example.org', role:'customer'}
const db = {
  auth: {getUser: async () => ({data:{user:{id}}})},
  from(table) {
    const data = table === 'customer_contacts' ? [{auth_user_id:id}] : [profile]
    return {
      select(){return this}, eq(){return this}, not(){return this}, order(){return this},
      range(){return {data}}, single(){return {data:{id,role:'admin'}}},
      maybeSingle(){return {data:profile}}, then(resolve){resolve({data})}
    }
  }
}
const mocks = {
  './settings-store':{readPosSettings:async()=>({settings:load('lib/pos/settings').defaults})},
  '@/lib/supabase/server':{createClient:()=>db},
  '@/lib/supabase/admin':{createAdminClient:()=>db},
  '@/lib/auth/session':{requireStaffUser:async()=>({profile:{role:'admin'}})}
}
const sale = {items:[{id,name:'Test',sku:'a',price:500,quantity:1,stock:1,category:'Test'}],
  paymentMethod:'Efectivo',expectedTotal:500,cashReceived:10,cardAmount:0,creditAmount:0,discount:0}

test('POS y Créditos rechazan clientes suspendidos incluso con selección previa',async()=>{
  const pos = load('lib/pos/actions',mocks)
  const credits = load('lib/credits/actions',mocks)
  assert.deepEqual(await pos.getPosCreditCustomers(),[])
  assert.match((await pos.createPosSale({...sale,paymentMethod:'Crédito',customerId:id,creditDueDate:'2099-01-01'})).error,/suspendido/)
  assert.match((await credits.saveCredit({customerId:id,amount:500})).message,/suspendido/)
})

test('POS guarda el cliente con cualquier método y genera deuda solo a crédito', async () => {
  const customer = { ...profile, first_name: 'María', last_name: 'Pérez' }
  const writes = []
  let productActive = true
  const checkoutDb = {
    auth: db.auth,
    from(table) {
      return {
        select() { return this },
        eq() { return this },
        not() { return this },
        order() { return this },
        limit() { return this },
        range() { return { data: [] } },
        in() { return { data: table === 'products' && !productActive ? [] : [{ id, product_id: id, quantity: 3 }] } },
        maybeSingle() {
          return { data: table === 'profiles' ? customer : { id, total_sales: 0, total_transactions: 0 } }
        },
        single() {
          if (table === 'profiles') return { data: { id, role: 'admin' } }
          return { data: { id, order_number: 'PED-1', transaction_number: 'TX-1' } }
        },
        insert(values) { writes.push({ table, values }); return this },
        update() { return this },
      }
    },
  }
  const pos = load('lib/pos/actions', {
    ...mocks,
    '@/lib/supabase/server': { createClient: () => checkoutDb },
    '@/lib/supabase/admin': { createAdminClient: () => checkoutDb },
    '@/lib/inventario/stock-pedidos': { descontarStock: async () => {} },
  })

  for (const [paymentMethod, cashReceived, cardAmount, customerId] of [
    ['Efectivo', 500, 0, id],
    ['Tarjeta', 0, 500, id],
    ['Mixto', 200, 300, id],
    ['Crédito', 100, 0, id],
    ['Efectivo', 500, 0, null],
  ]) {
    writes.length = 0
    const credit = paymentMethod === 'Crédito'
    const result = await pos.createPosSale({
      ...sale, paymentMethod, cashReceived, cardAmount, customerId,
      creditDueDate: credit ? '2099-01-01' : null,
    })

    const order = writes.find((entry) => entry.table === 'orders')?.values
    const transaction = writes.find((entry) => entry.table === 'pos_transactions')?.values
    const debt = writes.find((entry) => entry.table === 'credits')?.values
    assert.equal(order?.user_id, customerId)
    assert.equal(order.customer_email, customerId ? customer.email : null)
    assert.equal(order.payment_status, credit ? 'pendiente' : 'pagado')
    assert.equal(transaction?.customer_id, customerId)
    assert.equal(transaction.customer_name, customerId ? 'María Pérez' : 'Cliente de mostrador')
    assert.equal(result.customerName, customerId ? 'María Pérez' : null)
    assert.equal(result.paymentStatus, order.payment_status)
    assert.equal(debt?.amount, credit ? 400 : undefined)
  }

  productActive = false
  writes.length = 0
  const result = await pos.createPosSale({ ...sale, cashReceived: 500 })
  assert.match(result.error, /desactivados/)
  assert.deepEqual(writes, [])
})

test('Un apartado nuevo rechaza productos y animales desactivados', async () => {
  const checked = []
  const catalog = {
    from(table) {
      checked.push(table)
      return {
        select() { return this },
        eq(column, value) {
          assert.equal(column, 'is_active')
          assert.equal(value, true)
          return this
        },
        in() { return { data: [] } },
      }
    },
  }
  const { crearApartado } = load('lib/apartados/actions', {
    ...mocks,
    '@/lib/supabase/admin': { createAdminClient: () => catalog },
  })
  const apartar = (item_type, key) => crearApartado({
    item_type, [key]: id, customer_name: 'Ana Pérez', customer_phone: '88888888',
    total_price: 1000, deposit_amount: 500, expires_days: 7,
  })
  assert.match((await apartar('product', 'product_id')).error, /desactivado/)
  assert.match((await apartar('animal', 'animal_id')).error, /desactivado/)
  assert.deepEqual(checked, ['products', 'animals'])
})

test('Inventario desactiva un producto y permite reactivar un animal', async () => {
  const updates = []
  const paths = []
  const catalog = {
    from(table) {
      return {
        update(values) { updates.push([table, values]); return this },
        eq(column, value) { assert.equal(column, 'id'); assert.equal(value, id); return this },
        select() { return this },
        maybeSingle() { return { data: { id } } },
      }
    },
  }
  const { cambiarEstadoArticulo } = load('lib/inventario/actions', {
    ...mocks,
    '@/lib/auth/session': { requireStaffUser: async () => ({ supabase: catalog }) },
    'next/cache': { revalidatePath: (path) => paths.push(path) },
  })

  assert.deepEqual(await cambiarEstadoArticulo({ id, type: 'product', active: false }), { active: false })
  assert.deepEqual(await cambiarEstadoArticulo({ id, type: 'animal', active: true }), { active: true })
  assert.deepEqual(updates, [['products', { is_active: false }], ['animals', { is_active: true }]])
  assert(paths.includes('/tienda') && paths.includes('/admin/pos') && paths.includes('/armaTuPecera'))
})

test('Validaciones devuelven mensajes serializables para POS y apartados',async()=>{
  const pos = load('lib/pos/actions',mocks)
  assert.match((await pos.createPosSale(sale)).error,/no cubre/)
  assert.match((await pos.createPosSale({...sale,cashReceived:-5})).error,/negativo/)
  const {crearApartado} = load('lib/apartados/actions',mocks)
  assert.match((await crearApartado({customer_name:'Ana',customer_phone:'abc',deposit_amount:50,total_price:100})).error,/teléfono/)
})

test('Resend usa el mismo remitente y la misma clave al reintentar sin duplicar',async()=>{
  const calls = []
  class Resend {
    emails = { send: async (message, options) => {
      calls.push({message,options})
      return calls.length === 1 ? {error:{statusCode:429}} : {data:{id:'accepted'}}
    }}
  }
  const options = {env:{RESEND_API_KEY:'test', EMAIL_FROM:' ', RESEND_FROM:' test@example.org '},resend:{Resend}}
  const mail = load('lib/email',options)
  assert.equal((await mail.sendEmail({to:'qa@example.org',subject:'prueba',html:'ok'})).sent,true)
  assert.equal(calls[0].message.from,'test@example.org')
  assert.ok(calls[0].options.idempotencyKey)
  assert.deepEqual(calls[0],calls[1])
  const sender = load('lib/email/sender',{...options,'@/lib/site-url':{getSiteUrl:()=> 'https://example.org'}})
  assert.ok((await sender.sendTemporaryPasswordEmail({to:'qa@example.org',firstName:'QA',temporaryPassword:'test'})).ok)
  assert.equal(calls[2].message.from,calls[0].message.from)
  assert.notEqual(calls[2].options.idempotencyKey,calls[0].options.idempotencyKey)
})

test('Configuración rechaza porcentajes y métodos inválidos y redondea después del descuento',()=>{
  const {defaults,settingsSchema,posTotals} = load('lib/pos/settings')
  assert.ok(settingsSchema.safeParse(defaults).success)
  for (const patch of [{methods:[]},{methods:['credito','credito']},{terminal:' '},{taxRate:101},{maxDiscount:-1},{openingCash:-1}]) {
    assert.equal(settingsSchema.safeParse({...defaults,...patch}).success,false)
  }
  assert.deepEqual(posTotals(100,10,{...defaults,taxRate:13,maxDiscount:10}),{total:101.7,tax:11.7,limit:10})
})

test('El servidor rechaza método desactivado, descuento excesivo y total obsoleto',async()=>{
  const settings = {...load('lib/pos/settings').defaults,methods:['tarjeta'],maxDiscount:5,taxRate:13}
  const pos = load('lib/pos/actions',{...mocks,'./settings-store':{readPosSettings:async()=>({settings})}})
  assert.match((await pos.createPosSale(sale)).error,/deshabilitada/)
  assert.match((await pos.createPosSale({...sale,paymentMethod:'Tarjeta',discount:26})).error,/máximo/)
  assert.match((await pos.createPosSale({...sale,paymentMethod:'Tarjeta'})).error,/Cambió el total/)
})

test('El personal sin permisos no abre caja, aplica descuentos ni concede créditos',async()=>{
  const employeeDb = {...db, from(table) {
    const query = db.from(table)
    query.single = () => ({data:{id,role:'employee'}})
    return query
  }}
  const settings = {...load('lib/pos/settings').defaults,employeeCash:false,employeeCredit:false,employeeDiscount:false}
  const store = {readPosSettings:async()=>({settings})}
  const deps = {...mocks,'./settings-store':store,'@/lib/pos/settings-store':store,
    '@/lib/supabase/server':{createClient:()=>employeeDb}}
  const pos = load('lib/pos/actions',deps)
  assert.match((await pos.setPosCashSession({action:'open',amount:100})).error,/administración/)
  assert.match((await pos.createPosSale({...sale,discount:5})).error,/permiso/)
  assert.match((await pos.createPosSale({...sale,paymentMethod:'Crédito'})).error,/permiso/)
  const credits = load('lib/credits/actions',deps)
  assert.match((await credits.saveCredit({customerId:id,amount:50})).message,/permiso/)
})

test('Se renderizan cuatro grupos editables con los valores guardados',()=>{
  const {createElement} = require('react')
  const {renderToStaticMarkup} = require('react-dom/server')
  const {PosSettingsForm} = load('components/admin/pos-settings',{
    '@/components/ui/actions/button':{Button:'button'}, '@/lib/pos/settings-actions':{}
  })
  const initial = {...load('lib/pos/settings').defaults,terminal:'Terminal 2',taxRate:9}
  const html = renderToStaticMarkup(createElement(PosSettingsForm,{initial,onSaved(){}}))
  assert.equal(html.match(/<fieldset/g).length,4)
  assert.equal(html.match(/type="checkbox"/g).length,7)
  assert.match(html,/Terminal 2/)
  assert.match(html,/value="9"/)
  assert.match(html,/Guardar configuración/)
})

test('El guardado valida antes de escribir y conserva la identidad del administrador',async()=>{
  const writes = []
  const deps = {...mocks,
    '@/lib/auth/session':{requireAdminUser:async()=>({user:{id}})},
    '@/lib/supabase/admin':{createAdminClient:()=>({from:()=>({upsert:async row=>{writes.push(row);return {}}})})}
  }
  const {savePosSettings} = load('lib/pos/settings-actions',deps)
  const settings = load('lib/pos/settings').defaults
  assert.equal((await savePosSettings({...settings,taxRate:150})).ok,false)
  assert.equal(writes.length,0)
  assert.ok((await savePosSettings(settings)).ok)
  assert.equal(writes[0].updated_by,id)
  assert.deepEqual(writes[0].settings,settings)
})
