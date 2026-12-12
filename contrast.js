import {compareInvoice, normalize} from './ledger.js'
import {agency,pesos} from './entities.js'

export const types={invoice:'Factura',receipt:'Constancia de entrega',supplier:'Soporte del proveedor'}
const keys=['number','cufe','contract','amount','date','vendor','nit','entity','receiver']
export function cleanFields(source){
  const fields={}
  for(const key of keys){
    const value=source?.[key]
    if(key==='amount'){
      if(value>0 && Number.isSafeInteger(Math.round(value*100)) && Math.round(value*100)/100===value)fields.amount=value
    }else if(typeof value==='string'&&value.trim()&&value.length<=350){
      if(key==='date'&&(!/^\d{4}-\d\d-\d\d$/.test(value)||!Number.isFinite(Date.parse(value))))continue
      fields[key]=value.trim()
    }
  }
  return fields
}
const same=(a,b)=>!!a&&!!b&&normalize(a)===normalize(b)
const word=s=>normalize(s).replace(/[^a-z0-9]/g,'')
export function sameInvoice(a,b){
  return same(a.cufe,b.cufe)||same(a.number,b.number)&&
    (same(a.contract,b.contract)||same(a.nit,b.nit))
}

// Los resultados del lector son alegaciones del documento. Se vuelve a
// contrastar en el servidor sin aceptar totales o alertas del navegador.
export function assess(input,ledger,cases,entity){
  const {kind,selected}=input
  const f=cleanFields(input.fields)
  const bill=kind==='invoice'
  const found=compareInvoice(f,ledger,selected)
  const c=found.contract
  const available=ledger.contracts.filter(r=>agency(r.entity)?.id===entity)
  const numberMatches=available.filter(r=>ledger.related(r.id).some(x=>same(x.number,f.number)))
  const suggestion=!c&&!f.contract&&numberMatches.length===1?numberMatches[0].id:null
  const notes=[],issues=[]
  if(c&&agency(c.entity)?.id!==entity)issues.push('El contrato pertenece a otra entidad. Verifica cuál es la entidad responsable.')
  if(!c)issues.push('No se pudo asociar el documento con un contrato del corte.')
  if(c&&selected&&c.id!==selected)issues.push('El archivo apunta a otro contrato.')
  if(c&&f.contract&&![c.id,c.ref].some(n=>same(n,f.contract)))issues.push('El contrato leído difiere del seleccionado.')
  if(c&&f.vendor&&c.vendor&&word(c.vendor)!==word(f.vendor))issues.push('La razón social leída difiere de la publicada. Revisa el proveedor.')
  if(c&&f.entity&&!Object.values(agency(c.entity)||{}).some(s=>word(s)===word(f.entity)))issues.push('El nombre de la entidad difiere del registrado. Verifica su identidad.')
  if(bill){
    issues.push(...found.warnings)
    if(f.cufe&&!/^[a-f0-9]{96}$/i.test(f.cufe))issues.push('El formato del CUFE requiere revisión.')
    if(!f.cufe)notes.push('Sin CUFE. Solo se puede buscar por número dentro del contrato.')
    if(found.matches.some(m=>m.issued&&f.date&&m.issued!==f.date))issues.push('La fecha de emisión difiere de SECOP II.')
    if(found.matches.some(m=>m.copies>1))issues.push('El registro ya se repite en el plan de pagos de SECOP II.')
  }else if(!Object.keys(f).length)issues.push('No se identificaron campos verificables en el archivo.')
  const privateMatch=bill&&cases.find(r=>r.kind==='invoice'&&sameInvoice({...f,contract:c?.id||f.contract},{...r.fields,contract:r.contract||r.fields.contract}))
  if(privateMatch)issues.push('La factura ya figura en la bandeja de esta entidad.')
  let remaining=null, prior=0
  if(c&&bill){
    prior=cases.filter(r=>r.kind==='invoice'&&r.contract===c.id&&r.counted).reduce((s,r)=>s+Math.round(r.fields.amount*100),0)/100
    remaining=Math.round((c.contracted-c.billed-prior)*100)/100
    if(!found.matches.length&&f.amount>remaining&&prior>0)issues.push('Supera el saldo tras considerar '+pesos(prior)+' en facturas privadas sin coincidencia pública.')
  }
  return {fields:f,contract:c?.id||null,issues:[...new Set(issues)],notes,
    matches:bill?found.matches:[],privateId:privateMatch?.id||null,remaining,prior,suggestion,
    counted:bill&&!issues.length&&!!f.amount}
}

export function checkAttachment(row,kind,f,ledger){
  const c=ledger.byId.get(row.contract)
  const errors=[]
  if(f.entity&&(c?!Object.values(agency(c.entity)||{}).some(s=>word(s)===word(f.entity)):
    row.fields.entity&&word(row.fields.entity)!==word(f.entity)))errors.push('La entidad del soporte no corresponde al expediente.')
  if(f.nit&&row.fields.nit&&!same(f.nit,row.fields.nit))errors.push('El NIT del soporte difiere del de la factura.')
  if(f.vendor&&(c?.vendor||row.fields.vendor)&&word(f.vendor)!==word(c?.vendor||row.fields.vendor))errors.push('Revisa el nombre del proveedor frente al contrato.')
  if(f.contract&&!(c?[c.ref,c.id]:[row.fields.contract]).some(n=>same(n,f.contract)))errors.push('La referencia de contrato del soporte es distinta.')
  if(kind==='receipt'){
    if(f.number&&row.fields.number&&!same(f.number,row.fields.number))errors.push('El número de factura del recibido no coincide.')
    if(f.cufe&&row.fields.cufe&&!same(f.cufe,row.fields.cufe))errors.push('El CUFE del recibido no coincide.')
    if(f.amount&&row.fields.amount&&f.amount!==row.fields.amount)errors.push('El valor leído en el recibido difiere de la factura.')
    if(f.date&&row.fields.date&&f.date<row.fields.date)errors.push('La recepción indicada es anterior a la emisión.')
    if(!f.receiver)errors.push('No se pudo identificar quién recibió la entrega.')
    if(!(f.contract&&[c?.ref,c?.id,row.fields.contract].some(n=>same(n,f.contract))||
      same(f.cufe,row.fields.cufe)||same(f.number,row.fields.number)))errors.push('El recibido no identifica el contrato ni la factura.')
  }
  if(kind==='supplier'){
    if(!f.vendor&&!f.nit)errors.push('Falta identificar al proveedor en el soporte.')
  }
  return errors
}

export function canLink(row,source,ledger){
  if(!row||row.reviewed||row.kind!=='invoice'||!source||source.kind==='invoice'||source.linkedTo)return false
  if(source.contract&&source.contract!==row.contract)return false
  if(source.kind==='supplier'&&!source.contract&&!same(source.fields.nit,row.fields.nit))return false
  return !checkAttachment(row,source.kind,source.fields,ledger).length
}
