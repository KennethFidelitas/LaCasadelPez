const {test} = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const {readFileSync} = require('node:fs')
const path = require('node:path')

function load(file, mocks = {}) {
  const src = readFileSync(path.join(__dirname, '..', file + '.ts'), 'utf8')
  const code = ts.transpileModule(src, {compilerOptions:{module: ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022}}).outputText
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
  '@/lib/supabase/server':{createClient:()=>db},
  '@/lib/supabase/admin':{createAdminClient:()=>db},
  '@/lib/auth/session':{requireStaffUser:async()=>({profile:{role:'admin'}})}
}
const sale = {items:[{id,name:'Test',sku:'a',price:500,quantity:1,stock:1,category:'Test'}],
  paymentMethod:'Efectivo',cashReceived:10,cardAmount:0,creditAmount:0,discount:0}

test('POS y Créditos rechazan clientes suspendidos incluso con selección previa',async()=>{
  const pos = load('lib/pos/actions',mocks)
  const credits = load('lib/credits/actions',mocks)
  assert.deepEqual(await pos.getPosCreditCustomers(),[])
  assert.match((await pos.createPosSale({...sale,paymentMethod:'Crédito',customerId:id,creditDueDate:'2099-01-01'})).error,/suspendido/)
  assert.match((await credits.saveCredit({customerId:id,amount:500})).message,/suspendido/)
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
