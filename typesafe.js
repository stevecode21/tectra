// Caso acotado a cuatro objetos públicos. El modelo no recibe proveedores,
// documentos de identidad, archivos del usuario, CUFE ni importes.
export const sample=['9838100','9869727','9994955','9868223'].map(n=>'CO1.PCCNTR.'+n)
export function requestFor(contracts,model='jev-preview'){
  const state=sample.map((id,i)=>{
    const c=contracts.find(c=>c.id===id)
    if(!c?.object)throw Error('Falta el objeto de '+id)
    return 'ABCD'[i]+'. '+c.object
  }).join('\n\n')
  const questions=Object.fromEntries(['A','B','D'].map(x=>[x+'_C',{type:'noul',
    instructions:'¿Los objetos '+x+' y C incluyen ambos el cargue, transporte y disposición final de residuos de construcción y demolición, aunque tengan otros entregables? Evalúa solo los textos.'}]))
  questions.mismo_lote={type:'noul',instructions:'¿Los textos identifican explícitamente un mismo lote físico de residuos, con dirección de origen, fecha de retiro y cantidad, en dos contratos? La similitud del servicio no basta.'}
  return {model,state,questions}
}
export function verifiedScores(contracts,record){
  if(!record?.response?.model||!record.request?.model)return null
  const request=requestFor(contracts,record.request.model)
  if(record.request.state!==request.state)return null
  const scores={}
  for(const [name,q] of Object.entries(request.questions)){
    const original=record.request.questions?.[name],answer=record.response.answers?.[name]
    if(original?.type!==q.type||original?.instructions!==q.instructions||answer?.type!=='noul'||
      !Number.isFinite(answer.noul)||answer.noul<0||answer.noul>1)return null
    scores[name]=answer.noul
  }
  return scores
}
export function overlap(a,b){
  if(![a.start,a.end,b.start,b.end].every(Boolean))return null
  const start=[a.start,b.start].sort()[1],end=[a.end,b.end].sort()[0]
  const days=(Date.parse(end)-Date.parse(start))/86400000+1
  return days>0?{start,end,days}:null
}
// La comparación entre actores funciona aunque no haya servicio del modelo.
export function overlaps(contracts){
  const pairs=[]
  for(let i=0;i<contracts.length;i++)for(const b of contracts.slice(i+1)){
    const a=contracts[i]
    if(!a.vendor||a.vendor!==b.vendor||a.entity===b.entity||a.city!==b.city||a.object!==b.object)continue
    const window=overlap(a,b)
    if(window)pairs.push({ids:[a.id,b.id],...window})
  }
  return pairs
}
export function evidence(ledger,record){
  if(sample.some(id=>!ledger.byId.has(id)))return null
  const [a,b,c,d]=sample.map(id=>ledger.byId.get(id))
  const pair=overlaps(ledger.contracts).find(p=>p.ids.includes(b.id)&&p.ids.includes(c.id))
  const f=ledger.related(c.id).find(r=>r.copies>1&&r.cufe)
  if(!pair||!f)return null
  const copies=ledger.meta.paymentSource.repeatedRows?.filter(row=>row.contract===f.contract&&row.seq===f.seq)
  if(copies?.length!==f.copies||!copies.every(row=>row.cufe===f.cufe&&row.amount===f.amount&&row.state===f.state))return null
  const scores=verifiedScores(ledger.contracts,record)
  // Umbral de selección para lectura humana. No autoriza ni rechaza pagos.
  const candidates=scores?[a,b,d].map((contract,i)=>({contract,score:scores[['A_C','B_C','D_C'][i]],window:overlap(contract,c)}))
    .filter(r=>r.contract.city===c.city&&r.score>=.8&&r.window):[]
  return {a,b,c,d,pair,f,copies,scores,candidates,record:scores?record:null}
}
// Reproducimos la ingestión de las copias observadas, sin crear facturas.
// Un alta en la bandeja nunca constituye una orden de giro.
export function ingest(queue,row){
  const identical=queue.some(r=>r.contract===row.contract&&r.seq===row.seq)
  const repeated=queue.some(r=>r.cufe&&row.cufe&&r.cufe.toLowerCase()===row.cufe.toLowerCase())
  const ok=!identical&&!repeated
  return {ok,identical,repeated,queue:ok?[...queue,{...row,copies:1}]:queue}
}
