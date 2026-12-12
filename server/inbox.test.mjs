import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash, randomBytes} from 'node:crypto'
import {mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Readable} from 'node:stream'
import {fileURLToPath} from 'node:url'
import {manageUser} from './auth.mjs'
import {createInbox} from './inbox.mjs'
import {assess, checkAttachment, cleanFields, sameInvoice} from '../contrast.js'
import {createLedger} from '../ledger.js'

const root = fileURLToPath(new URL('../public/data/', import.meta.url))
const ledger = createLedger(...['secop','plan-pagos','manifiesto'].map(name =>
  JSON.parse(readFileSync(join(root, name + '.json'), 'utf8'))))
const published = ledger.invoices.find(f => f.contract === 'CO1.PCCNTR.9994955' && f.copies > 1)
const contract = ledger.byId.get(published.contract)
const host = '127.0.0.1:5173'
const session = '/api/session'
const cases = '/api/cases'

function upload(kind, fields, original = fields) {
  return {
    name: kind + '.json', method: 'JSON', kind, fields,
    content: Buffer.from(JSON.stringify(original)).toString('base64'),
  }
}

// Prueba la cadena de middleware con un stream HTTP local, sin abrir puertos.
function fixture(t, model) {
  const dir = mkdtempSync(join(tmpdir(), 'tectra-bandeja-'))
  let inbox = createInbox({dir, root, model})
  t.after(() => {
    inbox.close()
    rmSync(dir, {recursive: true, force: true})
  })
  function restart() {
    inbox.close()
    inbox = createInbox({dir, root, model})
  }
  async function send(url, cookie, body, options = {}) {
    const bytes = body === undefined ? null : Buffer.from(JSON.stringify(body))
    const req = Readable.from(bytes ? [bytes] : [])
    req.method = options.method ?? (bytes ? 'POST' : 'GET')
    req.url = url
    req.socket = {remoteAddress: '127.0.0.1'}
    req.headers = {host, cookie, 'content-type': 'application/json',
      origin: bytes ? 'http://' + host : undefined, ...options.headers}
    const headers = {}
    const res = {
      statusCode: 200,
      setHeader(name, value) { headers[name.toLowerCase()] = value },
      end(content) {
        this.data = headers['content-type'] === 'application/octet-stream' ? Buffer.from(content) : JSON.parse(content)
      },
    }
    await inbox(req, res, () => assert.fail('La ruta de API no llegó al middleware'))
    assert.match(headers['cache-control'], /no-store/)
    return {code: res.statusCode, data: res.data, cookie: headers['set-cookie']?.split(';')[0], headers}
  }
  async function user(entity, local = entity) {
    const email = local + '@tectra.invalid'
    const password = randomBytes(24).toString('base64url')
    await manageUser(dir, email, entity, password)
    async function login() {
      const result = await send(session, null, {email, password})
      assert.equal(result.code, 200)
      assert.deepEqual(result.data, {user: {email, entity}})
      return result.cookie
    }
    return {email, login, cookie: await login()}
  }
  return {send, user, restart}
}

test('La API privada requiere sesión, origen local y JSON. Cerrar la sesión invalida la cookie', async t => {
  const inputs = []
  const {send, user} = fixture(t, async text => {
    inputs.push(text)
    return {...published, counted: true}
  })
  assert.equal((await send(cases)).code, 401)
  assert.equal((await send(cases, null, {})).code, 401)
  assert.equal((await send('/api/extract', null, {text: ''})).code, 401)
  assert.deepEqual(inputs, [])
  assert.equal((await send(session, null, {}, {headers: {origin: undefined}})).code, 403)
  const {cookie} = await user('dtsc')
  for (const headers of [
    {origin: undefined}, {origin: 'http://localhost:3000'}, {host: 'otro.invalid'}, {'sec-fetch-site': 'cross-site'},
  ]) {
    assert.equal((await send(cases, cookie, {}, {headers})).code, 403)
  }
  assert.equal((await send(cases, cookie, {}, {headers: {'content-type': 'text/plain'}})).code, 415)
  assert.equal((await send(cases, cookie, {}, {headers: {'content-length': '15000000'}})).code, 413)
  const text = JSON.stringify(published)
  assert.equal((await send('/api/extract', cookie, {})).code, 400)
  const extraction = await send('/api/extract', cookie, {text})
  assert.deepEqual(inputs, [text])
  assert.deepEqual(extraction.data.fields, cleanFields(published))
  assert.deepEqual((await send(cases, cookie)).data.rows, [])
  assert.equal((await send(session, cookie, {}, {method: 'DELETE'})).code, 200)
  assert.equal((await send(cases, cookie)).code, 401)
  assert.equal((await send(session, cookie)).data.user, null)
})

test('SECOP II conserva una sola factura, compara el CUFE, aísla entidades y persiste el original', async t => {
  const {send, user, restart} = fixture(t)
  const infi = await user('infi')
  const municipio = await user('municipio')
  const fields = cleanFields({...published, date: published.issued})
  const file = upload('invoice', fields, published)
  const posted = await send(cases, infi.cookie, {...file, counted: true, history: [], issues: [], entity: 'municipio'})
  assert.equal(posted.code, 200)
  const {row} = posted.data
  assert.equal(row.contract, published.contract)
  assert.equal(row.counted, false)
  assert.equal(row.matches.length, 1)
  assert.equal(row.matches[0].cufe, published.cufe)
  assert.match(row.issues.join(' '), /CUFE.*SECOP II/)
  assert.equal(row.history.length, 1)
  assert.equal(row.history[0].email, infi.email)
  const bytes = Buffer.from(file.content, 'base64')
  assert.equal(row.files[0].hash, createHash('sha256').update(bytes).digest('hex'))
  assert.equal(row.files[0].content, undefined)
  const path = '/api/files/' + row.files[0].id
  const fileResult = await send(path, infi.cookie)
  assert.equal(fileResult.headers['content-disposition'], 'attachment')
  assert.equal(fileResult.headers['x-content-type-options'], 'nosniff')
  assert.deepEqual(fileResult.data, bytes)
  const reencoded = {...file, content: Buffer.from(JSON.stringify(published, null, 2)).toString('base64')}
  for (const copy of [file, reencoded]) {
    const result = await send(cases, infi.cookie, copy)
    assert.equal(result.code, 409)
    assert.equal(result.data.caseId, row.id)
  }
  assert.equal((await send(cases, municipio.cookie, {...file, entity: 'infi'})).code, 403)
  assert.deepEqual((await send(cases + '?entity=infi', municipio.cookie)).data.rows, [])
  assert.equal((await send(path, municipio.cookie)).code, 404)
  assert.equal((await send(path)).code, 401)
  const foreignPath = cases + '/' + row.id
  assert.equal((await send(foreignPath + '/review', municipio.cookie, {version: 1})).code, 404)
  assert.equal((await send(foreignPath + '/files', municipio.cookie, file)).code, 404)
  restart()
  assert.equal((await send(cases, infi.cookie)).code, 401)
  const fresh = await infi.login()
  assert.deepEqual((await send(cases, fresh)).data.rows, [row])
  assert.deepEqual((await send(path, fresh)).data, bytes)
})

test('Un recibido inconsistente no modifica el expediente. Cierre con versión y trazabilidad por funcionario', async t => {
  const {send, user} = fixture(t)
  const original = await user('infi')
  const reviewer = await user('infi', 'revision')
  const f = ledger.invoices.find(i => i.number === 'CCFE5691')
  const fields = cleanFields({...f, date: f.issued})
  const {row} = (await send(cases, original.cookie, upload('invoice', fields, f))).data
  const path = cases + '/' + row.id
  const receipt = {...fields, receiver: reviewer.email, date: f.received}
  for (const diff of [{receiver: ''}, {amount: f.amount + 1}, {contract: published.contract}, {date: '2026-01-01'}]) {
    const res = await send(path + '/files', reviewer.cookie, upload('receipt', {...receipt, ...diff}))
    assert.equal(res.code, 422)
  }
  const accepted = await send(path + '/files', reviewer.cookie, upload('receipt', receipt))
  assert.equal(accepted.code, 200)
  assert.equal(accepted.data.row.files.length, 2)
  assert.equal(accepted.data.row.history.length, 2)
  assert.equal(accepted.data.row.history[1].email, reviewer.email)
  assert.equal((await send(path + '/review', original.cookie, {version: 1})).code, 409)
  const closed = await send(path + '/review', reviewer.cookie, {version: 2})
  assert.ok(closed.data.row.reviewed)
  assert.equal(closed.data.row.history.length, 3)
  assert.equal((await send(path + '/review', original.cookie, {version: 3})).code, 409)
  assert.equal((await send(path + '/files', original.cookie, upload('supplier', {}))).code, 409)
  assert.deepEqual((await send(cases, original.cookie)).data.rows, [closed.data.row])
})

test('Los saldos privados usan solo facturas nuevas sin alertas y nunca amplían el saldo público', async t => {
  const {user, send} = fixture(t)
  const {cookie} = await user('infi')
  const balance = contract.contracted - contract.billed
  // Importes de frontera exclusivos de esta base efímera. Nunca se publican en el corte.
  function bill(number, amount, ref = contract.id) {
    return upload('invoice', {contract: ref, number: 'SOLO-PRUEBA-' + number, amount})
  }
  const original = await send(cases, cookie, bill(1, balance - 100))
  assert.equal(original.data.row.counted, true)
  const premature=await send(cases+'/'+original.data.row.id+'/review',cookie,{version:1})
  assert.equal(premature.code,422)
  assert.equal(original.data.row.remaining, balance)
  const copy = await send(cases, cookie, bill(1, balance - 100, contract.ref))
  assert.equal(copy.code, 409)
  const overflow = await send(cases, cookie, bill(2, 101))
  assert.equal(overflow.data.row.counted, false)
  assert.equal(overflow.data.row.prior, balance - 100)
  assert.equal(overflow.data.row.remaining, 100)
  assert.ok(overflow.data.row.issues.length)
  const final = await send(cases, cookie, bill(3, 100))
  assert.equal(final.data.row.counted, true)
  const next = await send(cases, cookie, bill(4, 1))
  assert.equal(next.data.row.remaining, 0)
  assert.equal(next.data.row.counted, false)
  assert.equal((await send(cases, cookie)).data.rows.length, 4)
})

test('El contraste descarta campos ajenos, alerta sobre diferencias y exige soportes coherentes', () => {
  const fields = cleanFields({...published, amount: published.amount - 1, date: published.issued, counted: true})
  assert.equal(fields.counted, undefined)
  assert.deepEqual(cleanFields({amount: -1, date: 'incorrecta', number: '', vendor: 1}), {})
  assert.ok(sameInvoice(fields, {cufe: fields.cufe.toUpperCase()}))
  assert.ok(!sameInvoice(fields, {number: fields.number}))
  const row = assess({kind: 'invoice', fields}, ledger, [], 'infi')
  assert.match(row.issues.join(' '), /importe difiere/i)
  assert.equal(row.counted, false)
  assert.deepEqual(checkAttachment(row, 'supplier', {vendor: contract.vendor}, ledger), [])
  assert.ok(checkAttachment(row, 'supplier', {}, ledger).length)
  assert.ok(checkAttachment(row, 'receipt', {receiver: 'revision@tectra.invalid'}, ledger).length)
})

test('El recibido puede llegar antes de la factura y se vincula sin duplicar el archivo',async t=>{
  const {send,user}=fixture(t)
  const {cookie}=await user('infi')
  const receipt={contract:published.contract,number:published.number,receiver:'revision@prueba.invalid',amount:published.amount}
  const first=await send(cases,cookie,upload('receipt',receipt))
  const bill=await send(cases,cookie,upload('invoice',published))
  const source=first.data.row
  const path=cases+'/'+bill.data.row.id+'/link'
  const linked=await send(path,cookie,{source:source.id})
  assert.equal(linked.code,200)
  assert.equal(linked.data.row.files[1].id,source.files[0].id)
  assert.equal((await send(path,cookie,{source:source.id})).code,422)
  const rows=(await send(cases,cookie)).data.rows
  assert.equal(rows.find(r=>r.id===source.id).linkedTo,bill.data.row.id)
  const base={...bill.data.row,fields:{...bill.data.row.fields,nit:'99999999'}}
  assert.ok(checkAttachment(base,'receipt',{...receipt,nit:'88888888'},ledger).length)
  assert.ok(checkAttachment(base,'receipt',{...receipt,entity:'MUNICIPIO DE MANIZALES'},ledger).length)
})
