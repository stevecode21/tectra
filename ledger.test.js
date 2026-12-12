import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { references, compareInvoice, createLedger, invoiceId, summary } from './ledger.js'
import { sites } from './sites.js'

const read = name => JSON.parse(readFileSync(new URL('./public/data/' + name + '.json', import.meta.url), 'utf8'))
const contracts = read('secop')
const invoices = read('plan-pagos')
const meta = read('manifiesto')
const ledger = createLedger(contracts,invoices,meta)
const amount = rows => rows.reduce((sum,f) => sum + Math.round(f.amount * 100),0) / 100
const published = invoices.find(f => f.cufe && f.number)
const purchase = ledger.byId.get(published.contract)
const isDecemberCut = meta.through === '2026-12-12' && meta.paymentSource.sourceUpdated === '2026-12-11T22:18:36.000Z'

test('El corte del 12 de diciembre separa lo contratado, facturado y pagado en COP', { skip: !isDecemberCut }, () => {
  assert.equal(ledger.contracts.length,83)
  assert.equal(ledger.invoices.length,77)
  assert.equal(meta.paymentSource.raw,78)
  assert.deepEqual(ledger.totals,{ contracted:15_015_117_165, billed:337_908_290, paid:163_008_290 })
  assert.equal(amount(invoices.filter(f => f.state === 'Aprobado')),174_900_000)
  assert.equal(invoices.filter(f => f.state === 'Pagado').length,13)
  assert.equal(invoices.filter(f => f.state === 'Enviado Por Proveedor').length,40)
})

test('Cada registro es trazable a SECOP II y tiene identificadores únicos por contrato y pago', () => {
  assert.equal(meta.currency,'COP')
  assert.equal(ledger.byId.size,meta.count)
  assert.equal(ledger.byPayment.size,meta.paymentSource.unique)
  for(const c of contracts){
    assert.match(c.id,/^CO1\.PCCNTR\.\d+$/)
    assert.equal(new URL(c.url).hostname,'community.secop.gov.co')
    assert.equal(ledger.byId.get(c.id),c)
  }
  for(const f of invoices) {
    assert.ok(ledger.byId.has(f.contract))
    assert.equal(ledger.byPayment.get(invoiceId(f)),f)
    assert.ok(f.amount >= 0 && Number.isFinite(f.amount))
    if (f.cufe) assert.match(f.cufe,/^[0-9a-f]{96}$/i)
  }
})

test('El cruce concilia cada contrato sin sumar envíos del proveedor como facturación o giro', () => {
  for(const c of contracts) {
    const rows=ledger.related(c.id)
    assert.deepEqual(rows,invoices.filter(f=>f.contract===c.id))
    assert.equal(amount(rows.filter(f=>f.state==='Pagado')),c.paid,c.id)
    assert.equal(amount(rows.filter(f=>['Pagado','Aprobado'].includes(f.state))),c.billed,c.id)
  }
  assert.equal(amount(invoices.filter(f=>f.state==='Pagado')),ledger.totals.paid)
  assert.ok(contracts.some(c=>!c.billed && ledger.related(c.id).some(f=>f.state==='Enviado Por Proveedor')))
})

test('El objeto de gasto no duplica contratos ni pagos al agrupar por rubro', () => {
  assert.deepEqual(summary(ledger.categories),ledger.totals)
  assert.deepEqual(ledger.categories.flatMap(g=>g.rows.map(c=>c.id)).sort(), contracts.map(c=>c.id).sort())
  for(const [i,group] of ledger.categories.entries()){
    assert.ok(group.rows.every(c=>c.category===group.name))
    assert.ok(!i || group.contracted<=ledger.categories[i-1].contracted)
  }
  assert.deepEqual(summary([]),{contracted:0,billed:0,paid:0})
})

test('La copia de origen se cuenta una vez por contrato e ID de pago y se conserva como alerta', () => {
  assert.equal(invoices.reduce((s,f)=>s+f.copies,0),meta.paymentSource.raw)
  const duplicates = invoices.filter(f=>f.copies>1)
  if(isDecemberCut) assert.deepEqual(duplicates.map(invoiceId),['CO1.PCCNTR.9994955~1'])
  for (const row of duplicates) {
    const key=invoiceId(row)
    assert.equal(ledger.related(row.contract).filter(f=>invoiceId(f)===key).length,1)
    assert.ok(ledger.alerts.some(a=>a.invoice===key&&a.contract===row.contract&&/repetido/i.test(a.title)))
  }
})

test('Las ubicaciones compartidas remiten al contrato íntegro sin atribuir importes por inmueble', () => {
  const known=new Set(sites.map(s=>s.id))
  assert.equal(known.size,sites.length)
  for (const s of sites) assert.ok([s.x,s.z,s.r].every(Number.isFinite) && s.r>0)
  for (const c of contracts) {
    assert.equal(new Set(c.sites).size,c.sites.length)
    assert.ok(c.sites.every(id=>known.has(id)))
    assert.equal(c.site,c.sites.length===1?c.sites[0]:null)
  }
  const located=contracts.filter(c=>c.sites.length)
  const shared=located.filter(c=>c.sites.length>1)
  const bySite=sites.flatMap(s=>contracts.filter(c=>c.sites.includes(s.id)))
  const distinct=[...new Map(bySite.map(c=>[c.id,c])).values()]
  assert.deepEqual(summary(distinct),summary(located))
  assert.ok(summary(bySite).contracted>summary(located).contracted)
  if(isDecemberCut) {
    assert.equal(located.length,7)
    assert.equal(summary(located).contracted,1_332_952_341)
    assert.deepEqual(shared.map(c=>c.sites.length).sort(),[2,5])
    assert.deepEqual(ledger.byId.get('CO1.PCCNTR.9868223').sites.toSorted(),['catedral','inmaculada'])
  }
})

test('La carga rechaza contratos repetidos y pagos duplicados o huérfanos aun con igual cantidad de filas', () => {
  const firstTwice = rows => [rows[0], ...rows.slice(0,-1)]
  assert.throws(()=>createLedger(firstTwice(contracts),invoices,meta),/incompleto/)
  assert.throws(()=>createLedger(contracts,firstTwice(invoices),meta),/incompleto/)
  const orphan=[{...invoices[0],contract:'sin referencia'},...invoices.slice(1)]
  assert.throws(()=>createLedger(contracts,orphan,meta),/incompleto/)
})

test('Un importe alterado rompe el cruce y un manifiesto desfasado impide mostrar totales', () => {
  const i=invoices.findIndex(f=>f.state==='Pagado')
  const changed=invoices.with(i,{...invoices[i],amount:invoices[i].amount + 1})
  assert.throws(()=>createLedger(contracts,changed,meta),/Discrepancia/)
  const other=structuredClone(meta)
  other.totals.paid.sum++
  assert.throws(()=>createLedger(contracts,invoices,other),/manifiesto/)
})

test('El CUFE completo encuentra su contrato aunque el documento no incluya una referencia', () => {
  const r=compareInvoice({cufe:' '+published.cufe.toUpperCase()+' ', amount:published.amount},ledger)
  assert.equal(r.contract,purchase)
  assert.deepEqual(r.matches,[published])
  assert.ok(r.warnings.some(w=>/CUFE ya figura/.test(w)))
  assert.ok(!r.warnings.some(w=>/importe difiere/.test(w)))
  assert.deepEqual(compareInvoice({cufe:published.cufe.slice(0,-1)},ledger).matches,[])
})

test('El número 001 se repite en distintos contratos y por sí solo no permite identificar una factura', () => {
  const rows=invoices.filter(f=>f.number==='001')
  assert.ok(new Set(rows.map(r=>r.contract)).size>1)
  const unlinked=compareInvoice({number:'001',amount:rows[0].amount},ledger)
  assert.equal(unlinked.contract,undefined)
  assert.deepEqual(unlinked.matches,[])
  for(const row of rows) {
    const contract=ledger.byId.get(row.contract)
    for(const reference of [contract.ref,contract.id]){
      const result=compareInvoice({number:'001',contract:reference,amount:row.amount},ledger)
      assert.equal(result.contract,contract)
      assert.deepEqual(result.matches,[row])
      assert.ok(result.warnings.some(w=>/número de factura ya figura/i.test(w)))
    }
    assert.deepEqual(compareInvoice({number:'001'},ledger,contract.id).matches,[row])
    assert.ok(!compareInvoice({number:'1'},ledger,contract.id).matches.includes(row))
  }
})

test('La comparación alerta cuando el CUFE contradice la referencia, el contrato abierto, el número o el importe', () => {
  const other=contracts.find(c=>c.id!==purchase.id)
  const result=compareInvoice({cufe:published.cufe,contract:other.ref,number:published.number+'X',amount:published.amount+1},ledger,other.id)
  assert.equal(result.contract,purchase)
  assert.deepEqual(result.matches,[published])
  for(const cause of [/referencia/,/otro contrato/,/número difiere/,/importe difiere/]) {
    assert.ok(result.warnings.some(w=>cause.test(w)),String(cause))
  }
  const byRef=compareInvoice({contract:purchase.id,number:published.number,cufe:published.cufe.slice(1)},ledger)
  assert.deepEqual(byRef.matches,[published])
  assert.ok(byRef.warnings.some(w=>/CUFE difiere/.test(w)))
})

test('La validación compara una nueva factura con el saldo por facturar, no con el saldo por pagar', () => {
  const c=contracts.find(c=>c.billed>c.paid && c.contracted>c.billed)
  const pending=c.contracted-c.billed
  const evaluate=value=>compareInvoice({contract:c.ref,number:'SIN-COINCIDENCIA',amount:value},ledger)
  assert.equal(evaluate(pending).matches.length,0)
  assert.ok(!evaluate(pending).warnings.some(w=>/supera/.test(w)))
  assert.ok(evaluate(pending+1).warnings.some(w=>/supera/.test(w)))
  const missing=compareInvoice({contract:c.ref},ledger)
  assert.ok(missing.warnings.some(w=>/Falta un número/.test(w)))
  assert.ok(missing.warnings.some(w=>/importe/.test(w)))
})

test('Las fechas inconsistentes generan avisos vinculados a los soportes',()=>{
  const dates=invoices.filter(f=>f.received&&f.issued&&f.received<f.issued)
  for(const f of dates)assert.ok(ledger.alerts.some(a=>a.invoice===invoiceId(f)&&a.title.includes('Recepción')))
  if(isDecemberCut) assert.equal(dates.length,3)
})

test('Una descarga del visor permite volver al mismo cobro, sin escribir datos',async()=>{
  const {readDocument}=await import('./read-document.js')
  for(const row of invoices){
    const doc=await readDocument(new File([JSON.stringify(row)],'cobro.json'))
    assert.equal(doc.amount,row.amount)
    assert.equal(doc.date,row.issued)
    assert.ok(compareInvoice(doc,ledger).matches.includes(row))
  }
})

test('Importes de referencia exigen igual objeto, tipo, entidad, ciudad y plazo',()=>{
  const c=contracts.find(c=>c.ref==='2026-09-110')
  const result=references(c,contracts)
  assert.equal(result.median,19800000)
  assert.equal(result.aboveRange,false)
  assert.equal(result.peers.length,3)
  assert.ok(!result.peers.some(p=>p.ref==='2026-09-100'))
  assert.equal(references({...c,contracted:result.median+1},contracts).aboveRange,true)
  assert.equal(references({...c,start:null},contracts),null)
  assert.equal(references(contracts.find(c=>c.ref==='2026-09-124'),contracts),null)
})
