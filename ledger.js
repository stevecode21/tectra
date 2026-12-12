// La única base monetaria del visor es el cruce de las dos tablas de SECOP II.
export const normalize=value=>String(value??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
export function summary(rows){
  const result={}
  for(const key of ['contracted','billed','paid']){
    result[key]=rows.reduce((sum,c)=>sum+c[key],0)
  }
  return result
}
export const invoiceId=row=>row.contract+'~'+row.seq
export function createLedger(contracts,invoices,meta) {
  const byId=new Map(contracts.map(c=>[c.id,c]))
  const byPayment=new Map(invoices.map(f=>[invoiceId(f),f]))
  const related=id=>invoices.filter(f=>f.contract===id)
  if(byId.size!==contracts.length||contracts.length!==meta.count||byPayment.size!==invoices.length||
    meta.paymentSource.unique!==invoices.length||invoices.some(f=>!byId.has(f.contract)||!Number.isFinite(f.amount)))throw Error('Corte de SECOP II incompleto')
  const alerts=[]
  for(const f of invoices)if(f.copies>1)alerts.push({title:'Registro repetido en origen',contract:f.contract,invoice:invoiceId(f),
    note:'SECOP II contiene '+f.copies+' filas iguales para el mismo contrato e ID de pago. Se contó una sola vez. La repetición no demuestra un doble pago.'})
  for(const f of invoices)if(f.received&&f.issued&&f.received<f.issued)alerts.push({
    title:'Recepción anterior a emisión',contract:f.contract,invoice:invoiceId(f),
    note:'La fecha de recepción de la factura precede a la emisión. Contrasta las fechas con el documento original.'})
  for(const c of contracts){
    const sum=states=>related(c.id).filter(f=>states.includes(f.state)).reduce((s,f)=>s+Math.round(f.amount*100),0)/100
    if(![c.contracted,c.billed,c.paid].every(v=>Number.isFinite(v)&&v>=0)||
       sum(['Pagado'])!==c.paid||sum(['Pagado','Aprobado'])!==c.billed)throw Error('Discrepancia entre cortes de SECOP II')
    if(references(c,contracts)?.aboveRange)alerts.push({title:'Importe por verificar',contract:c.id,
      note:'Este contrato supera el rango de otros con objeto, entidad y fechas coincidentes. Verifica cantidades y precios unitarios antes de concluir que hay sobrecostos.'})
    if(c.end&&c.end<c.date)alerts.push({title:'Fechas por verificar',contract:c.id,
      note:'La fecha de terminación registrada es anterior a la firma. Revisa el expediente para aclarar la secuencia.'})
    if(c.billed>c.contracted||c.paid>c.billed)alerts.push({title:'Revisar importes',contract:c.id,
      note:'Verifica la relación entre el importe contratado, el facturado y el pagado.'})
  }
  const totals=summary(contracts)
  for(const k in totals)if(totals[k]!==meta.totals[k].sum)throw Error('El manifiesto no corresponde a estos datos')
  const categories=[...new Set(contracts.map(c=>c.category))].map(name=>{
    const rows=contracts.filter(c=>c.category===name)
    return {name,rows,...summary(rows)}
  }).sort((a,b)=>b.contracted-a.contracted)
  return {contracts,invoices,byId,byPayment,related,alerts,totals,meta,categories}
}

// El número solo no identifica una factura. Hay varios proveedores con facturas 001.
export function compareInvoice(doc,ledger,selectedId){
  const {invoices,contracts,byId}=ledger
  const byCode=doc.cufe?invoices.filter(f=>f.cufe&&normalize(f.cufe)===normalize(doc.cufe)):[]
  const linked=contracts.filter(c=>[c.ref,c.id].some(v=>normalize(v)===normalize(doc.contract)))
  const contract=byCode.length===1?byId.get(byCode[0].contract):linked.length===1?linked[0]:byId.get(selectedId)
  const warnings=[]
  if(byCode.length>1)warnings.push('El CUFE figura en más de un registro.')
  if(contract&&doc.contract&&!linked.includes(contract))warnings.push('La referencia del archivo no coincide con el contrato consultado.')
  if(selectedId&&contract&&selectedId!==contract.id)warnings.push('El archivo remite a otro contrato.')
  const byNumber=doc.number&&contract?invoices.filter(f=>f.contract===contract.id&&normalize(f.number)===normalize(doc.number)):[]
  const matches=Array.from(new Set([...byCode,...byNumber]))
  if(matches.length){
    warnings.push(byCode.length?'Este CUFE ya figura en SECOP II.':'El número de factura ya figura en este contrato.')
    if(matches.some(f=>f.cufe&&doc.cufe&&normalize(f.cufe)!==normalize(doc.cufe)))warnings.push('El CUFE difiere del publicado.')
    if(matches.some(f=>doc.number&&normalize(f.number)!==normalize(doc.number)))warnings.push('El número difiere del publicado.')
    if(matches.some(f=>doc.amount!=null&&doc.amount!==f.amount))warnings.push('El importe difiere del publicado.')
  }else if(contract&&doc.amount!=null&&doc.amount>contract.contracted-contract.billed){
    warnings.push('El importe supera el valor pendiente de facturar del contrato.')
  }
  if(!doc.number&&!doc.cufe)warnings.push('Falta un número o CUFE para buscar coincidencias.')
  if(!doc.amount)warnings.push('Revisa el importe en el documento original.')
  return {contract,matches,warnings}
}

// Comparación estricta de importes, sin inferir cantidades o precios unitarios.
export function references(c,contracts){
  if(!c.start||!c.end||c.start>c.end||!c.object)return null
  const peers=contracts.filter(p=>p.id!==c.id&&p.entity===c.entity&&p.city===c.city&&
    p.type===c.type&&p.object===c.object&&p.start===c.start&&p.end===c.end&&p.contracted>0)
  if(peers.length<2)return null
  const amounts=peers.map(p=>p.contracted).sort((a,b)=>a-b)
  const middle=Math.floor(peers.length/2)
  const median=(amounts[middle]+amounts[Math.floor((peers.length-1)/2)])/2
  return {peers,median,aboveRange:c.contracted>amounts.at(-1)}
}
