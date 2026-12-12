// Generación local del corte verificable. No modifica ninguna fuente.
import {readFileSync,writeFileSync} from 'node:fs'
const read=name=>JSON.parse(readFileSync('.tmp/'+name+'.json'))
const contracts=read('secop'), manifest=read('secop-manifest'), payments=read('plan-pagos')
const ids=new Set(contracts.map(c=>c.id))
if (ids.size!==contracts.length||manifest.count!==ids.size)throw Error('La selección contiene referencias repetidas o desactualizadas')
const initial=[]
const rows=new Map(), source='https://www.datos.gov.co/Estad-sticas-Nacionales/SECOP-II-Plan-de-pagos/uymx-8p3j'
const amount=v=>{
  if(v==null || v==='')return null
  const n=Number(v)
  if(!Number.isSafeInteger(n*100)||n<0)throw Error('Valor no interpretable en COP '+v)
  return n
}
const day=iso=>iso?.slice(0,10)||null
for(const raw of payments.invoices){
  const id=raw.id_del_contrato
  if(!ids.has(id))continue
  const key=id+':'+raw.id_de_pago
  const row={
    contract:id,seq:raw.id_de_pago,number:raw.numero_de_factura??null,amount:amount(raw.valor_a_pagar),
    total:amount(raw.valor_total_de_la_factura),issued:day(raw.fecha_de_emision),received:day(raw.fecha_de_recepcion),
    paidOn:day(raw.fecha_real_de_pago),state:raw.estado,
    cufe:/^[0-9a-f]{96}$/i.test(raw.cufe)?raw.cufe.toLowerCase():null
  }
  initial.push(row)
  if(rows.has(key)){
    const {copies,...other}=rows.get(key)
    if(JSON.stringify(row)!==JSON.stringify(other)) throw Error('Conciliar manualmente los estados del pago '+key)
    rows.get(key).copies++
  }else rows.set(key,{...row,copies:1})
}
const invoices=[...rows.values()]
for(const c of contracts) {
  const related=invoices.filter(x=>x.contract===c.id)
  const total=states=>related.filter(x=>states.includes(x.state)).reduce((s,x)=>s+Math.round(x.amount*100),0)/100
  if(c.paid!==total(['Pagado'])||c.billed!==total(['Pagado','Aprobado']))throw Error('Los cortes aún no coinciden para '+c.id)
}
manifest.paymentSource={source,repeatedRows:initial.filter(row=>rows.get(row.contract+':'+row.seq).copies>1),sourceUpdated:payments.updated,unique:invoices.length,raw:invoices.reduce((a,b)=>a+b.copies,0),
  method:'Se cruza el ID del contrato con el plan de pagos. Una fila por ID de pago dentro del contrato. Las copias de los mismos campos no se suman. Las facturas enviadas no se contabilizan como pagos.'}
const write=(name,v)=>writeFileSync('public/data/'+name+'.json',JSON.stringify(v,null,2)+'\n')
write('secop',contracts)
write('plan-pagos',invoices)
write('manifiesto',manifest)
console.log(manifest.paymentSource, manifest.totals)
