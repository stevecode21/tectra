import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLedger} from './ledger.js'
import {createPreflight,stepPreflight} from './preflight.js'

const read = name=>JSON.parse(readFileSync(new URL('./public/data/'+name+'.json',import.meta.url)))
const ledger = createLedger(read('secop'),read('plan-pagos'),read('manifiesto'))
const initial = createPreflight(ledger)
const step = (s, action)=>stepPreflight(s,typeof action==='string'?{type:action}:action)
const flow = (...actions)=>actions.reduce(step,initial)
const municipality = {type:'actor',id:'municipio'}
const rebalance = {type:'shift',from:initial.row.category,to:'Obras y escombros',percent:1,reason:'Revisar límites'}
const undo = {...rebalance,from:rebalance.to,to:rebalance.from}
const sum = (items, field)=>items.reduce((acc,i)=>acc+i[field],0)

test('El ensayo separa CAMACOL del resto del corte y asigna cada peso una sola vez',()=>{
  assert.equal(initial.simulation,true)
  assert.equal(initial.contract.id,'CO1.PCCNTR.9900826')
  assert.equal(initial.invoice.number,'CCFE5691')
  assert.equal(initial.actors.length,3)
  assert.equal(initial.total,ledger.totals.contracted)
  assert.equal(initial.available,initial.contract.contracted)
  assert.equal(initial.row.available,initial.contract.contracted)
  assert.equal(initial.row.assigned+initial.row.available,initial.row.limit)
  assert.equal(initial.billed+initial.invoice.amount,ledger.totals.billed)
  assert.equal(initial.paid+initial.invoice.amount,ledger.totals.paid)
  assert.notEqual(initial.contract,ledger.byId.get(initial.contract.id))
  assert.equal(sum(initial.rows,'limit'),initial.total)
  assert.equal(sum(initial.rows,'excess'),0)
  assert.ok(Math.abs(sum(initial.rows,'percent')-100)<1e-10)
  assert.equal(initial.actors.flatMap(a=>a.contracts).length,ledger.contracts.length)
})

test('Sin proveedor o con validaciones simuladas incompletas no hay asignación',()=>{
  assert.equal(flow('reserve').last.ok,false)
  const incomplete=flow({type:'register',checks:{rues:true,rut:true}})
  assert.equal(incomplete.registered,false)
  assert.equal(step(incomplete,'reserve').reserved,false)
  const late=flow({type:'register',late:true},'reserve')
  assert.equal(late.registered,true)
  assert.ok(late.vendorLimit<late.contract.contracted)
  assert.equal(late.reserved,false)
  assert.match(late.last.message,/tardía/)
  assert.equal(step(late,'register').last.ok,false)
})

test('Un recorte conserva las asignaciones, bloquea el rubro y es reversible',()=>{
  const reduced=flow('register',municipality)
  assert.ok(reduced.row.excess>0)
  assert.equal(reduced.row.available,0)
  assert.equal(reduced.row.assigned,initial.row.assigned)
  assert.equal(reduced.total,initial.total-initial.actors.find(a=>a.id==='municipio').amount)
  const blocked=step(reduced,'reserve')
  assert.equal(blocked.last.ok,false)
  assert.equal(blocked.reserved,false)
  assert.equal(blocked.paid,initial.paid)
  const reserved=step(step(blocked,municipality),'reserve')
  assert.equal(reserved.last.ok,true)
  assert.equal(reserved.row.available,0)
  assert.equal(reserved.row.excess,0)
  assert.equal(reserved.assigned,initial.total)
  assert.equal(step(reserved,'reserve').last.ok,false)
})

test('La reasignación cambia los topes al peso y conserva su motivo en el historial',()=>{
  const s=flow('register',rebalance,'reserve')
  assert.ok(s.row.limit<initial.row.limit)
  assert.equal(s.total,initial.total)
  assert.equal(sum(s.rows,'limit'),initial.total)
  assert.equal(s.reserved,false)
  assert.equal(s.log.at(-2).reason,rebalance.reason)
  assert.equal(s.log.at(-2).limits.find(r=>r.category===s.row.category).limit,s.row.limit)
  assert.equal(step(s,undo).row.limit,initial.row.limit)
  for(const percent of [0,-1,0.1,100,NaN]){
    const invalid=step(s,{...rebalance,percent})
    assert.equal(invalid.last.ok,false)
    assert.deepEqual(invalid.rows,s.rows)
  }
})

test('Cada combinación de aportes conserva el saldo del conjunto, incluso si se retiran todos',()=>{
  for(let mask=0;mask<8;mask++){
    let s=flow(rebalance)
    for(const [i,actor] of s.actors.entries()){
      if(mask & (1<<i))s=step(s,{type:'actor',id:actor.id})
    }
    assert.equal(sum(s.rows,'limit'),s.total)
    assert.equal(s.available-s.excess,s.total-s.assigned)
    assert.equal(sum(s.rows,'available')-sum(s.rows,'excess'),s.total-s.assigned)
    assert.equal(sum(s.actors,'assigned'),s.assigned)
    assert.equal(s.assigned,initial.assigned)
    assert.ok(s.rows.every(r=>r.limit>=0 && r.assigned>=r.billed && r.billed>=r.paid))
  }
})

test('Se rechazan una factura sin reserva, un exceso, otra referencia o una DIAN simulada pendiente',()=>{
  assert.equal(flow('invoice').last.ok,false)
  const r=flow('register','reserve')
  for(const doc of [null,{...r.invoice,amount:r.contract.contracted+1},{...r.invoice,contract:''},{...r.invoice,cufe:''}]){
    const blocked=step(r,{type:'invoice',doc})
    assert.equal(blocked.last.ok,false)
    assert.equal(blocked.billed,r.billed)
    assert.equal(blocked.invoiced,false)
  }
  assert.equal(step(r,{type:'invoice',dian:false}).invoiced,false)
})

test('Se exige constancia y se vuelven a consultar los topes justo antes de liberar',()=>{
  const billed=flow('register','reserve','invoice')
  assert.equal(step(billed,'release').released,false)
  assert.equal(step(billed,{type:'receipt',proof:{hash:'huella'}}).receipt,false)
  const receipt=step(billed,{type:'receipt',proof:{hash:'huella',receiver:'Revisión local'}})
  assert.equal(receipt.receiptProof.simulated,false)
  assert.equal(receipt.last.hash,'huella')
  assert.equal(receipt.paid,initial.paid)
  const blocked=step(step(receipt,rebalance),'release')
  assert.equal(blocked.released,false)
  assert.equal(blocked.paid,initial.paid)
  assert.equal(blocked.billed,billed.billed)
  assert.equal(step(step(blocked,undo),'release').released,true)
})

test('La factura y el pago no consumen cupo dos veces ni cambian el corte fuente',()=>{
  const original=JSON.stringify(ledger.contracts)
  const reserved=flow('register','reserve')
  const released=flow('register','reserve','invoice','receipt','release')
  assert.ok(released.released && released.receiptProof.simulated)
  assert.equal(released.available,reserved.available)
  assert.equal(released.assigned,reserved.assigned)
  assert.equal(released.row.billed,released.invoice.amount+initial.row.billed)
  assert.equal(released.billed,ledger.totals.billed)
  assert.equal(released.paid,ledger.totals.paid)
  assert.equal(JSON.stringify(ledger.contracts),original)
  assert.equal(initial.log.length,1)
  assert.equal(initial.registered,false)
})

test('La segunda presentación se bloquea por CUFE o por número dentro del mismo contrato',()=>{
  const released=flow('register','reserve','invoice','receipt','release')
  const persisted=JSON.parse(JSON.stringify(released))
  const {contract,invoice}=released
  for(const action of ['invoice','release',
    {type:'invoice',doc:{number:invoice.number,contract:contract.ref}},
    {type:'invoice',doc:{cufe:invoice.cufe.toUpperCase()}}]){
    const s=step(persisted,action)
    assert.equal(s.last.ok,false)
    assert.match(s.last.message,/duplicado/)
    assert.equal(s.billed,released.billed)
    assert.equal(s.paid,released.paid)
    assert.equal(s.log.length,released.log.length+1)
  }
  const reset=step(persisted,'reset')
  assert.equal(reset.released,false)
  assert.equal(reset.log.length,persisted.log.length+1)
  assert.deepEqual(reset.rows,initial.rows)
})

function planCsv() {
  const caps = initial.rows.map(r=>'tope;'+r.category+';20;Documento local;Corte')
  const donations = initial.actors.map((a,i)=>'aporte;Nombre privado '+i+';'+a.amount+';Referencia privada;Identificador privado')
  return ['tipo;nombre;valor;fuente;referencia',...donations,...caps].join('\n')
}

test('El CSV usa los mismos porcentajes y el mismo redondeo que el cuadro general',async()=>{
  const {parsePlan} = await import('./plan.js')
  const csv = planCsv()
  const plan = parsePlan(csv,ledger.contracts)
  assert.deepEqual(Object.keys(plan),['total','rows','sources'])
  const s = flow({type:'plan',csv},'register','reserve')
  assert.equal(s.documented,true)
  assert.equal(s.reserved,true)
  assert.equal(s.total,plan.total)
  assert.deepEqual(s.rows.map(({billed,paid,...r})=>r),plan.rows)
  assert.equal(sum(s.executors,'assigned'),s.assigned)
  assert.equal(s.actors[0].name,'Aporte 1')
  assert.doesNotMatch(JSON.stringify(s),/Nombre privado|Referencia privada|Identificador privado/)
  const shifted = step(s,rebalance)
  assert.equal(shifted.row.percent,19)
  assert.equal(sum(shifted.rows,'limit'),plan.total)
  assert.equal(step(shifted,'reset').documented,false)
})

test('Un nuevo CSV respeta obligaciones previas y bloquea por falta de saldo incluso si cabe en el rubro',()=>{
  const csv = planCsv()
  const s = flow('register',{type:'plan',csv},{type:'actor',id:'aporte-3'},'reserve')
  assert.ok(s.row.available>s.contract.contracted)
  assert.equal(s.reserved,false)
  assert.match(s.last.message,/aportes activos/)
  const reserved=step(step(s,{type:'actor',id:'aporte-3'}),'reserve')
  assert.equal(reserved.reserved,true)
  const lower=step(reserved,{type:'plan',csv:csv.replace(';'+initial.actors[0].amount+';',';0;')})
  assert.equal(lower.last.ok,true)
  assert.ok(lower.row.excess>0)
  assert.equal(lower.assigned,reserved.assigned)
  assert.equal(step(lower,'invoice').last.ok,false)
  assert.equal(step(lower,'reset').total,initial.total)
})

test('Se conserva el plan ante un CSV inválido sin filtrar su contenido al historial',()=>{
  const csv = planCsv()
  const before=flow({type:'plan',csv})
  const blocked=step(before,{type:'plan',csv:csv.replace(';20;',';21;'),reason:csv})
  assert.equal(blocked.last.ok,false)
  assert.deepEqual(blocked.rows,before.rows)
  assert.doesNotMatch(JSON.stringify(blocked.log),/Nombre privado|Referencia privada|Identificador privado/)
})
