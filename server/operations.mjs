import {Buffer} from 'node:buffer'
import {randomUUID,createHash} from 'node:crypto'
import {types,assess,cleanFields,checkAttachment,canLink} from '../contrast.js'
import {agency} from '../entities.js'
import {intakeFields} from '../document-fields.js'

const maximum=10*1024*1024
const stop=(status,message)=>{throw Object.assign(new Error(message),{status})}
export const casePath=/^\/api\/cases(?:\/[a-f0-9-]+\/(?:files|review|link))?$/

function attachment(data){
  const name=typeof data.name==='string'?data.name.replace(/[\\/\x00-\x1f]/g,'').slice(-180):''
  if(!/\.(?:json|xml|pdf|png|jpe?g|txt)$/i.test(name)||typeof data.content!=='string')stop(400,'Elige un archivo compatible.')
  const bytes=Buffer.from(data.content,'base64')
  if(!bytes.length||bytes.length>maximum)stop(413,'El documento debe pesar entre 1 byte y 10 MB.')
  const ext=name.split('.').pop().toLowerCase()
  const starts={png:'89504e470d0a1a0a',pdf:'25504446',jpeg:'ffd8ff',jpg:'ffd8ff'}
  const text=()=>bytes.toString('utf8',0,512).trim()
  if(starts[ext]&&!bytes.toString('hex',0,12).startsWith(starts[ext])||
    ext==='xml'&&!text().startsWith('<')||ext==='json'&&!/^[\[{]/.test(text())||!starts[ext]&&bytes.includes(0))
    stop(400,'El contenido del archivo no corresponde al formato indicado.')
  let fields=data.fields
  let method=typeof data.method==='string'?data.method.slice(0,100):''
  if(ext==='json'){
    // Los campos del navegador no pueden sustituir el contenido original.
    let original
    try{original=JSON.parse(bytes.toString('utf8').trim())}catch{stop(400,'Revisa el JSON.')}
    try{fields=intakeFields(original)}catch{stop(422,'El servidor no pudo interpretar el JSON original.')}
    method='JSON'
  }
  const id=randomUUID(),hash=createHash('sha256').update(bytes).digest('hex')
  return {bytes,meta:{id,hash,name,method,kind:data.kind,fields:cleanFields(fields)}}
}

// rows es la copia privada de una sola entidad. El adaptador guarda los
// cambios juntos y descarta la copia si la transacción no se confirma.
export function changeCase(rows,ledger,user,path,body){
  if(!casePath.test(path))stop(404,'Ruta no disponible.')
  if(!body||typeof body!=='object'||Array.isArray(body))stop(400,'Revisa el archivo e inténtalo de nuevo.')
  const {email,entity}=user
  const at=new Date().toISOString()
  const fresh=path==='/api/cases'
  const row=fresh?{id:randomUUID(),created:at,files:[],history:[]}:rows.find(r=>r.id===path.split('/')[3])
  if(!row)stop(404,'No se encontró el expediente.')
  if(!fresh&&row.reviewed)stop(409,'La revisión ya se cerró.')
  let file,source
  if(path.endsWith('/link')){
    source=rows.find(other=>other.id===body.source)
    if(!canLink(row,source,ledger))stop(422,'No hay un soporte compatible disponible en esta bandeja.')
    source.linkedTo=row.id
    source.history.push({email,at,action:'Vinculado a '+(row.fields.number||row.files[0].name)})
    row.files.push({...source.files[0],source:source.id})
    row.history.push({email,at,action:'Se vinculó '+source.files[0].name})
  }else if(path.endsWith('/review')){
    if(body.version!==row.history.length)stop(409,'El expediente cambió. Actualiza la bandeja.')
    if(row.kind==='invoice'&&!row.issues.length&&!row.files.some(f=>f.kind==='receipt'))
      stop(422,'Falta la constancia de entrega para cerrar la revisión.')
    row.reviewed=true
    row.history.push({email,at,action:row.issues.length?'Revisado con alertas':'Revisado'})
  }else{
    if(typeof body.kind!=='string'||!Object.hasOwn(types,body.kind)||!fresh&&body.kind==='invoice')stop(400,'Selecciona un soporte válido.')
    file=attachment(body)
    const {meta}=file
    const prior=rows.find(r=>r.files.some(f=>!f.source&&f.hash===meta.hash))
    if(prior)throw Object.assign(new Error('Este archivo ya está en la bandeja. Se conservó una sola copia.'),{status:409,caseId:prior.id})
    if(fresh){
      const result=assess({kind:body.kind,fields:meta.fields,selected:body.selected},ledger,rows,entity)
      if(result.contract&&agency(ledger.byId.get(result.contract).entity)?.id!==entity)
        stop(403,'El contrato corresponde a otra entidad. Verifica el documento antes de archivarlo.')
      if(result.privateId)throw Object.assign(new Error('La factura ya figura en esta bandeja. Abre el expediente original para adjuntar soportes.'),{status:409,caseId:result.privateId})
      Object.assign(row,result,{kind:body.kind})
    }else{
      const errors=checkAttachment(row,body.kind,meta.fields,ledger)
      if(errors.length)stop(422,errors.join(' '))
    }
    row.files.push(meta)
    row.history.push({email,at,action:types[body.kind]+' · '+meta.name})
  }
  if(fresh)rows.unshift(row)
  return {row,source,file}
}
