import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { extraerLocal, fundamentar } from './modelo.mjs'

const read = name => JSON.parse(readFileSync(new URL('../public/data/'+name+'.json', import.meta.url),'utf8'))
const invoices = read('plan-pagos')
const bill = invoices.find(r => r.number==='CCFE5691')
const {vendor,entity} = read('secop').find(c => c.id===bill.contract)
const {number,contract,amount,issued:date,cufe} = bill
// Texto compuesto a partir de campos públicos. No es una factura original.
const literal = amount.toLocaleString('es-CO')+',00'
const text = [
  'Factura electrónica de venta '+number,
  'El proveedor '+vendor+' presenta su factura a la entidad '+entity,
  'Contrato '+contract,
  'Total a pagar $'+literal,
  'Fecha de emisión '+date,
  'CUFE '+cufe
].join('\n')
const expected = {vendor,entity,number,contract,amount,date,cufe}

test('solo admite campos literales y copia el CUFE desde la fuente', () => {
  const raw = {...expected,amount:literal,cufe:'',receiver:'Persona ausente'}
  assert.deepEqual(fundamentar(text,raw),expected)
})

test('rechaza cruces de rol, fechas de pago, totales parciales y códigos ambiguos', () => {
  const doc = text.replace('Total a pagar','Subtotal').replace('Fecha de emisión','Fecha de pago')
             + '\nCUFE '+invoices.find(r=>r.cufe && r.cufe!==cufe).cufe
  const raw = {vendor:entity,entity:vendor,receiver:vendor,number:contract,contract:number,date,amount:literal}
  assert.deepEqual(fundamentar(doc,raw),{})
  assert.deepEqual(fundamentar(text,{amount:literal.slice(0,-3),contract:contract.split('.').at(-1)}),{cufe})
})

test('si no se suministra un texto, no se inicia el modelo', async () => {
  assert.deepEqual(await extraerLocal('  '),{})
  assert.deepEqual(await extraerLocal(null),{})
})

// La integración real es optativa. Los entornos sin Apple Intelligence no la ejecutan.
test('Apple Intelligence lee los datos públicos de CCFE5691', {skip:!process.env.TECTRA_PROBAR_MODELO}, async () => {
  const result = await extraerLocal(text)
  assert.equal(result.number,number)
  assert.equal(result.contract,contract)
  for(const [field,value] of Object.entries(result)) assert.equal(value,expected[field])
})
