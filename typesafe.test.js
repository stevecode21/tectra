import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLedger} from './ledger.js'
import {requestFor,overlap,overlaps,evidence,ingest,verifiedScores} from './typesafe.js'
const load=name=>JSON.parse(readFileSync(new URL('./public/data/'+name+'.json',import.meta.url)))
const records=load('secop'),ledger=createLedger(records,load('plan-pagos'),load('manifiesto'))
const record=load('typesafe')
const e=evidence(ledger,record)

test('La evaluación local se corresponde con los cuatro objetos y preguntas publicadas',()=>{
  assert.deepEqual(requestFor(records,record.request.model),record.request)
  const {state}=record.request
  assert.ok(!state.includes('CUFE')&&!state.includes('CO1.PCCNTR.')&&!state.includes(e.c.vendor))
  assert.deepEqual(e.scores,{A_C:.96,B_C:.89,D_C:.07,mismo_lote:.05})
  assert.deepEqual(e.candidates.map(r=>r.contract.id),[e.a.id,e.b.id])
  assert.equal(e.candidates[0].window.days,47)
})

test('Se omiten las puntuaciones si faltan, están fuera de rango o cambió el texto de origen',()=>{
  assert.equal(verifiedScores(records,null),null)
  const other=structuredClone(record)
  other.response.answers.A_C.noul=1.3
  assert.equal(verifiedScores(records,other),null)
  const updated=structuredClone(records)
  updated.find(c=>c.id===e.a.id).object+='.'
  assert.equal(verifiedScores(updated,record),null)
  const result=evidence(ledger,null)
  assert.equal(result.pair.days,32)
  assert.deepEqual(result.candidates,[])
})

test('Dos entidades distintas comparten proveedor, objeto, municipio y 32 fechas inclusivas',()=>{
  assert.equal(e.b.contracted+e.c.contracted,1_135_214_542)
  assert.equal(e.b.paid+e.c.paid,0)
  assert.equal(e.pair.start,'2026-09-29')
  assert.equal(e.pair.end,'2026-10-30')
  assert.equal(e.pair.days,32)
  assert.equal(overlaps(records).length,1)
  assert.equal(overlaps([e.b,{...e.c,entity:e.b.entity}]).length,0)
  assert.equal(overlap(e.b,{...e.c,start:'2026-10-31'}),null)
  assert.equal(overlap(e.b,{...e.c,start:null}),null)
})

test('La segunda fila se detiene sin modificar el original ni simular un doble giro',()=>{
  assert.equal(e.f.state,'Enviado Por Proveedor')
  assert.equal(e.f.paidOn,null)
  assert.equal(e.f.copies,2)
  const first=ingest([],e.copies[0])
  const second=ingest(first.queue,e.copies[1])
  assert.equal(first.ok,true)
  assert.equal(second.ok,false)
  assert.ok(second.identical&&second.repeated)
  assert.equal(second.queue.length,1)
  assert.equal(second.queue[0].amount,593_314_020)
  assert.equal(ingest(first.queue,{...e.f,seq:'2'}).ok,false)
  assert.equal(e.f.copies,2)
})
