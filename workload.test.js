import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLedger,invoiceId} from './ledger.js'
import {entities} from './entities.js'
import {workload} from './workload.js'

const read=name=>JSON.parse(readFileSync(new URL('./public/data/'+name+'.json',import.meta.url),'utf8'))
const ledger=createLedger(...['secop','plan-pagos','manifiesto'].map(read))
const user={entity:'infi'}
const december=ledger.meta.through==='2026-12-12'&&ledger.meta.paymentSource.sourceUpdated==='2026-12-11T22:18:36.000Z'

test('El corte concilia envíos, aprobaciones sin pago y totales por entidad', {skip:!december},()=>{
  const expected={
    infi:[66,65,4,28,1_829_216_129,24,174_900_000,5_480_281_200,337_908_290,163_008_290],
    municipio:[15,12,1,12,1_711_714_867,0,0,9_318_964_542,0,0],
    dtsc:[2,0,0,0,0,0,0,215_871_423,0,0]
  }
  for(const org of entities){
    const w=workload(ledger,{entity:org.id})
    assert.equal(w.org,org)
    assert.deepEqual([w.contracts.length,w.invoices.length,w.alerts.length,w.submitted.length,w.submittedAmount,
      w.approved.length,w.approvedAmount,w.totals.contracted,w.totals.billed,w.totals.paid],expected[org.id])
    assert.equal(w.totals.paid+w.approvedAmount,w.totals.billed)
  }
})

test('Cada cobro y alerta se muestra en su entidad, con los avisos primero y sin reordenar SECOP',()=>{
  const before=structuredClone([ledger.contracts,ledger.invoices,ledger.alerts])
  for(const org of entities){
    const w=workload(ledger,{entity:org.id})
    assert.ok(w.contracts.every(c=>c.entity===org.entity))
    assert.ok([...w.invoices,...w.alerts].every(r=>ledger.byId.get(r.contract).entity===org.entity))
    assert.deepEqual(w.submitted,w.invoices.filter(f=>f.state==='Enviado Por Proveedor'))
    assert.deepEqual(w.approved,w.invoices.filter(f=>f.state==='Aprobado'))
    const flagged=f=>w.alerts.some(a=>a.invoice===invoiceId(f))
    for(const [i,row] of w.invoices.entries()){
      if(!i)continue
      const previous=w.invoices[i-1]
      if(flagged(row)===flagged(previous))assert.ok(previous.amount>=row.amount)
      else assert.ok(flagged(previous))
    }
  }
  assert.deepEqual([ledger.contracts,ledger.invoices,ledger.alerts],before)
})

test('La suma de centavos conserva la precisión en cada estado',()=>{
  const agency=workload(ledger,user).org
  const contracts=[0.1,0.2].map((amount,id)=>({id,entity:agency.entity,contracted:amount*2,billed:amount,paid:0}))
  const invoices=contracts.flatMap(c=>['Aprobado','Enviado Por Proveedor'].map((state,seq)=>({
    contract:c.id,seq,state,amount:c.billed
  })))
  const w=workload({contracts,invoices,alerts:[]},user)
  assert.equal(w.approvedAmount,0.3)
  assert.equal(w.submittedAmount,0.3)
  assert.deepEqual(w.totals,{contracted:0.6,billed:0.3,paid:0})
})

test('El CUFE identifica un cobro y un número repetido exige contrato, sin mezclar los saldos privados',()=>{
  const base=workload(ledger,user)
  const published=base.invoices.find(f=>f.cufe)
  const [first,other]=base.invoices.filter(f=>f.number==='001'&&f.contract!==published.contract)
  assert.notEqual(first.contract,other.contract)
  const byCode={kind:'invoice',contract:null,fields:{cufe:' '+published.cufe.toUpperCase()+' ',amount:published.amount}}
  const byNumber={kind:'invoice',contract:first.contract,fields:{number:' 001 ',amount:first.amount},reviewed:true}
  const ambiguous={kind:'invoice',contract:null,fields:{number:'001'}}
  const w=workload(ledger,user,[byNumber,ambiguous,byCode])
  assert.deepEqual(w.byContract.get(published.contract),[byCode])
  assert.deepEqual(w.byInvoice.get(invoiceId(published)),[byCode])
  assert.deepEqual(w.byInvoice.get(invoiceId(first)),[byNumber])
  assert.ok(!w.byInvoice.has(invoiceId(other)))
  assert.equal(w.byInvoice.size,2)
  assert.deepEqual(w.open,[byCode,ambiguous])
  assert.deepEqual(w.totals,base.totals)
  assert.equal(w.approvedAmount,base.approvedAmount)
  assert.equal(w.submittedAmount,base.submittedAmount)
})

test('La cola prioriza hallazgos y distingue documentos revisados, recibidos pendientes y soportes vinculados',()=>{
  const contract=workload(ledger,user).contracts[0].id
  const bill={kind:'invoice',contract,files:[{kind:'invoice'}],issues:[]}
  const flagged={...bill,issues:['Revisar fechas'],files:[...bill.files,{kind:'receipt'}]}
  const reviewed={...flagged,reviewed:true}
  const linked={kind:'receipt',contract,linkedTo:'expediente'}
  const standalone={kind:'supplier',contract:null}
  const rows=Object.freeze([reviewed,bill,linked,standalone,flagged])
  const w=workload(ledger,user,rows)
  assert.deepEqual(w.open,[flagged,bill,standalone])
  assert.deepEqual(w.flagged,[flagged])
  assert.deepEqual(w.missing,[bill])
  assert.deepEqual(w.byContract.get(contract),[flagged,bill,reviewed,linked])
  assert.ok(!w.byContract.has(null))
})

test('Una identidad desconocida o un contrato de otra entidad no exponen tareas',()=>{
  const contract=workload(ledger,{entity:'municipio'}).contracts[0].id
  for(const account of [null,{entity:'otra'},user]){
    const w=workload(ledger,account,[{kind:'invoice',contract},{kind:'receipt',entity:'municipio'}])
    assert.deepEqual(w.open,[])
    assert.equal(w.byInvoice.size,0)
    assert.equal(w.byContract.size,0)
    if(account!==user)assert.equal(w.contracts.length,0)
  }
})
