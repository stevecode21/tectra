import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
const table='https://www.datos.gov.co/resource/jbjy-vk9h.json'
const keys = 'nombre_entidad,ciudad,departamento,proceso_de_compra,tipo_de_contrato,id_contrato,referencia_del_contrato,estado_contrato,descripcion_del_proceso,objeto_del_contrato,modalidad_de_contratacion,fecha_de_firma,fecha_de_inicio_del_contrato,fecha_de_fin_del_contrato,tipodocproveedor,proveedor_adjudicado,valor_del_contrato,valor_facturado,valor_pagado,urlproceso,ultima_actualizacion'
const date="fecha_de_firma >= '2026-08-10T00:00:00' AND fecha_de_firma < '2026-12-13T00:00:00'"
const match = ['SISMO','SÍSM','SISMIC','TERREMOTO','TELÚR','TELUR','CALAMIDAD','EMERGENCIA'].flatMap(v=>['objeto_del_contrato','descripcion_del_proceso'].map(k=>"upper("+k+") like '%"+v+"%'")).join(' OR ')
const condition=date+" AND ciudad='Manizales' AND ("+match+")"
const params=new URLSearchParams({'$select':keys,'$where':condition,'$limit':'2000','$order':'fecha_de_firma,id_contrato'})
mkdirSync('.tmp',{recursive:true})
const cached=process.argv.includes('--cached')
const get=url=>execFileSync('curl',['--max-time','70','-fsS',url],{maxBuffer:20e6})
const metaFile='.tmp/secop-meta.json', candidatesFile='.tmp/secop-candidates.json'
const metadata=JSON.parse(cached?readFileSync(metaFile):get('https://www.datos.gov.co/api/views/jbjy-vk9h.json'))
if(!cached) writeFileSync(metaFile, JSON.stringify({rowsUpdatedAt:metadata.rowsUpdatedAt,license:metadata.license}))
const rows=JSON.parse(cached?readFileSync(candidatesFile):get(table+'?'+params))
if(!rows.length||rows.length>=2000) throw Error('Verifique la conexión y paginación de SECOP')
for (const r of rows) {
  if(r.tipodocproveedor!=='NIT'&&!/S\.?A\.?S\.?$/i.test(r.proveedor_adjudicado||'')) delete r.proveedor_adjudicado
}
writeFileSync('.tmp/secop-candidates.json',JSON.stringify(rows,null,2))

// Solo usar el objeto contractual publicado y no el domicilio del proveedor.
// El campo ciudad indica la sede de la entidad, no las coordenadas de ejecución.
// Las etiquetas y nombres cortos son editoriales; object conserva el texto original.
const municipal='MUNICIPIO DE MANIZALES'
const infi='INSTITUTO DE FINANCIAMIENTO PROMOCIÓN Y DESARROLLO DE MANIZALES - INFI-MANIZALES'
const department='DIRECCIÓN TERRITORIAL DE SALUD DE CALDAS'
const places={
  9868340:['chipre','bolivar','ciac','fundadores','galeria'],
  9868223:['catedral','inmaculada'],
  9976579:['sanjorge'],10126364:['avanzada'],10150739:['avanzada'],
  10156722:['estambul'],10172054:['belen']
}
const omit = {
  9809009:'Misma referencia 2608131019. Registro terminado sin pagos publicados. Se conserva CO1.PCCNTR.9809806, modificado posteriormente.',
  9837785:'Misma referencia 2608201040, objeto, proveedor e importe. Se conserva CO1.PCCNTR.9857841 con inicio y actualización posterior.',
  9831031:'Terminal de transportes. El objeto menciona un evento sísmico sin fecha, insuficiente para vincularlo a este sismo.',
  9976806:'El objeto indica un evento sísmico de magnitud 7,4 pero no identifica su fecha.',
  10001711:'Destino en San José, Caldas.',
  10165415:'Destino en Belalcázar, Caldas.',
  10165710:'Destino en Anserma, Caldas.'
}
const numeric=v=>{
  if(v==null||String(v).trim()==='')return null
  if(!Number.isSafeInteger(Number(v)) || Number(v)<0) throw Error('Valor que requiere revisar la unidad monetaria '+v)
  return Number(v)
}
const classifications=[
  ['Arrendamientos',/SUBSIDIOS DE ARRENDAMIENTO.*REUBICACIÓN TEMPORAL DE COMERCIANTES/,'Reubicación de comerciantes'],
  ['Arrendamientos',/SUBSIDIOS DE ARRENDAMIENTO.*FAMILIAS Y COMERCIANTES/,'Subsidios de septiembre y octubre'],
  ['Arrendamientos',/SUBSIDIOS DE ARRENDAMIENTO/,'Alojamiento temporal de familias'],
  ['Obras y escombros',/^RECOLECCIÓN/,'Retiro y disposición de escombros'],
  ['Obras y escombros',/DEMOLICIÓN CONTROLADA/,'Demolición controlada y retiro de residuos'],
  ['Obras y escombros',/^EL INTERVENTOR/,'Interventoría de la Torre 46'],
  ['Obras y escombros',/^REPARAR LAS PANTALLAS/,'Reparación de la Torre 46'],
  ['Obras y escombros',/DESMONTE CONTROLADO/,'Retiro de elementos en dos templos'],
  ['Obras y escombros',/ESTAMBUL/,'Adecuación de sede de la DTSC en Estambul'],
  ['Obras y escombros',/BARRIO BELÉN/,'Adecuación de sede de la DTSC en Belén'],
  ['Respuesta y atención',/VALLAS/,'Vallas de seguridad para zonas de intervención'],
  ['Respuesta y atención',/CAPACIDAD OPERATIVA/,'Atención operativa de la emergencia'],
  ['Respuesta y atención',/CONTIGO MANIZALES/,'Acompañamiento psicosocial y familiar'],
  ['Respuesta y atención',/TRABAJADORA SOCIAL/,'Orientación y acompañamiento social'],
  ['Respuesta y atención',/SERVICIO DE TRANSPORTE/,'Traslado de equipos de evaluación'],
  ['Respuesta y atención',/ARTICULACIÓN OPERATIVA/,'Coordinación de la recuperación de viviendas y comercios'],
  ['Reactivación económica',/REACTIVACIÓN ECONÓMICA/,'Logística para reubicar comerciantes'],
  ['Reactivación económica',/TRÁMITE DE LOS APORTES/,'Verificación de bienes para la reposición comercial'],
  ['Reactivación económica',/EVALUACIONES DE DAÑOS Y VALORACIONES/,'Revisión de daños del comercio'],
  ['Evaluación técnica',/DIAGNÓSTICO ESTRUCTURAL DETALLADO/,'Diagnóstico estructural de cinco sedes'],
  ['Evaluación técnica',/BARRIO SAN JORGE/,'Evaluación estructural en San Jorge'],
  ['Evaluación técnica',/SEGUIMIENTO Y CONTROL/,'Seguimiento técnico y presupuestal de reparaciones'],
  ['Evaluación técnica',/ARQUITECTO/,'Evaluación arquitectónica de inmuebles'],
  ['Evaluación técnica',/INGENIERO CIVIL/,'Evaluación de ingeniería en edificaciones']
]
function filter(row,key,text){
  if(omit[key])return omit[key]
  if(row.nombre_entidad===municipal&&row.proveedor_adjudicado===infi) return 'Convenio interadministrativo entre dos entidades del recorte. Se excluye para evitar sumar transferencias y contratos derivados.'
  if(![municipal,infi].includes(row.nombre_entidad)&&!(row.nombre_entidad===department&&text.includes('MANIZALES')))return 'Destino municipal no acreditado o ajeno al recorte de entidades.'
  if(!/10\)? DE AGOSTO(?: DE 2026|$)/.test(text)||!/(S[IÍ]SM|TEL[ÚU]RICO|TERREMOTO|CALAMIDAD P[UÚ]BLICA)/.test(text))return 'Objeto sin vínculo explícito y fechado con la emergencia.'
  if(!(Number(row.valor_del_contrato)>0)) return 'Importe contractual cero o ausente.'
  if(!row.urlproceso?.url||!row.id_contrato||!row.referencia_del_contrato) return 'Falta referencia pública verificable.'
}
const included=[],excluded=[]
for(const r of rows){
  const id=r.id_contrato, key=id.split('.').at(-1), ref=r.referencia_del_contrato
  const text=r.objeto_del_contrato?.toUpperCase().replace(/\s+/g,' ').trim()||''
  const reason=filter(r,key,text)
  if(reason){excluded.push({id,ref,reason,url:r.urlproceso?.url??null});continue}
  const found=classifications.find(([,re])=>re.test(text))
  if(!found)throw Error('Revisar nueva clasificación '+id+' '+text)
  const [category,,title]=found
  const sites=places[key]||[]
  const bill=numeric(r.valor_facturado),paid=numeric(r.valor_pagado),contracted=numeric(r.valor_del_contrato)
  if(included.some(c=>c.id===id||c.entity===r.nombre_entidad&&c.ref===ref))throw Error('Revisar referencias repetidas '+id)
  included.push({
    id,ref,entity:r.nombre_entidad,city:r.ciudad,department:r.departamento,process:r.proceso_de_compra,
    date:r.fecha_de_firma.slice(0,10),updated:r.ultima_actualizacion?.slice(0,10)??null,start:r.fecha_de_inicio_del_contrato?.slice(0,10)??null,end:r.fecha_de_fin_del_contrato?.slice(0,10)??null,
    status:r.estado_contrato,type:r.tipo_de_contrato,method:r.modalidad_de_contratacion,
    title,object:r.objeto_del_contrato.replace(/\s+/g,' ').trim(),category,
    vendor:r.proveedor_adjudicado??null,contracted,billed:bill,paid,url:r.urlproceso.url,
    site:sites.length===1?sites[0]:null,sites
  })
}
const totals={}
for(const key of ['contracted','billed','paid']){
  const known=included.filter(r=>r[key]!==null)
  totals[key]={sum:known.reduce((acc,r)=>acc+r[key],0),reported:known.length,positive:known.filter(r=>r[key]>0).length}
}
const meta={
  name:'SECOP II · Contratos electrónicos',source:'https://www.datos.gov.co/Estad-sticas-Nacionales/SECOP-II-Contratos-Electr-nicos/jbjy-vk9h',
  attribution:'Agencia Nacional de Contratación Pública · Colombia Compra Eficiente, SECOP II. Extracto con clasificación, selección de campos y referencias territoriales de Tectra.',
  license:metadata.license?.name??null, licenseUrl:metadata.license?.termsLink?.replace('http:','https:')??null,
  sourceUpdated:new Date(metadata.rowsUpdatedAt*1000).toISOString(),from:'2026-08-10',through:'2026-12-12',currency:'COP',
  sourceQuery:table+'?'+params,fields:{contracted:'valor_del_contrato',billed:'valor_facturado',paid:'valor_pagado'},
  scope:'Contratos con cuantía positiva del Municipio de Manizales, INFI-Manizales y obras de la DTSC expresamente localizadas en la ciudad. El objeto indica el sismo o la calamidad del 10 de agosto. Es una selección de SECOP II, no representa el gasto total ni el presupuesto de la emergencia.',
  dateContext:'https://impuestos.manizales.gov.co/Documentos/Decreto_0316_del_25_de_septiembre_de_2026-20261001151936.139.pdf#page=5',
  notes:['El campo ciudad identifica la sede de la entidad, no el lugar del gasto. Los puntos corresponden a menciones del objeto, sin distribución por sede del valor común.','Clasificaciones y títulos interpretados del objeto. El importe pagado corresponde a lo reportado en SECOP II. El cero publicado no demuestra ausencia de desembolsos. Los valores no informados se conservan nulos.','Se omiten nombres de particulares. No se incluyen transferencias entre entidades del recorte ni acuerdos sin cuantía. Las agrupaciones por rubro son editoriales.'],
  candidates:rows.length,count:included.length,totals,excluded
}
writeFileSync('.tmp/secop.json',JSON.stringify(included,null,2)+'\n')
writeFileSync('.tmp/secop-manifest.json',JSON.stringify(meta,null,2)+'\n')
console.log(included.length,excluded.length,totals)
console.log(excluded.map(e=>e.id.split('.').at(-1)))
