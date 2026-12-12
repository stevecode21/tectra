import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,readFileSync} from 'node:fs'
import {randomUUID,createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {createLedger} from '../ledger.js'
import {types,assess,cleanFields,checkAttachment,canLink} from '../contrast.js'
import {agency} from '../entities.js'
import {readIntake} from '../intake-reader.js'
import {createAuth,privateDir} from './auth.mjs'

const maximum=10*1024*1024
const stop=(status,message)=>{throw Object.assign(new Error(message),{status})}
const send=(res,value)=>{
  res.setHeader('Content-Type','application/json; charset=utf-8')
  res.end(JSON.stringify(value))
}
async function input(req,max){
  if(req.headers['content-type']?.split(';')[0]!=='application/json')stop(415,'Se requiere JSON.')
  if(Number(req.headers['content-length'])>max)stop(413,'El archivo supera el tamaño permitido.')
  const chunks=[]
  let length=0
  for await(const chunk of req){
    length+=chunk.length
    if(length>max)stop(413,'El archivo supera el tamaño permitido.')
    chunks.push(chunk)
  }
  try{
    const data=JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if(data&&typeof data==='object'&&!Array.isArray(data))return data
  }catch{}
  stop(400,'Revisa el archivo e inténtalo de nuevo.')
}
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
  if(ext==='json')try{JSON.parse(bytes.toString('utf8').trim())}catch{stop(400,'Revisa el JSON.')}
  const id=randomUUID(),hash=createHash('sha256').update(bytes).digest('hex')
  const method=typeof data.method==='string'?data.method.slice(0,100):''
  return {bytes,meta:{id,hash,name,method,kind:data.kind,fields:cleanFields(data.fields)}}
}
function openStore(dir){
  if(dir===process.cwd()||dir.startsWith(process.cwd()+'/'))throw Error('La bandeja debe guardarse fuera del proyecto.')
  mkdirSync(dir,{recursive:true,mode:0o700})
  const db=new DatabaseSync(join(dir,'bandeja.sqlite'))
  db.exec(`PRAGMA busy_timeout=4000;
    CREATE TABLE IF NOT EXISTS cases (id TEXT PRIMARY KEY, entity TEXT NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, entity TEXT NOT NULL, case_id TEXT NOT NULL REFERENCES cases(id), hash TEXT NOT NULL, content BLOB NOT NULL, UNIQUE(entity,hash));`)
  return db
}
function all(db,entity){
  return db.prepare('SELECT data FROM cases WHERE entity = ? ORDER BY rowid DESC').all(entity).map(r=>JSON.parse(r.data))
}
function change(db,ledger,user,path,body){
  const {email,entity}=user
  const at=new Date().toISOString()
  db.exec('BEGIN IMMEDIATE')
  try{
    const rows=all(db,entity)
    const fresh=path==='/api/cases'
    const row=fresh?{id:randomUUID(),created:at,files:[],history:[]}:rows.find(r=>r.id===path.split('/')[3])
    if(!row)stop(404,'No se encontró el expediente.')
    if(!fresh&&row.reviewed)stop(409,'La revisión ya se cerró.')
    let file
    if(path.endsWith('/link')){
      const source=rows.find(other=>other.id===body.source)
      if(!canLink(row,source,ledger))stop(422,'No hay un soporte compatible disponible en esta bandeja.')
      source.linkedTo=row.id
      source.history.push({email,at,action:'Vinculado a '+(row.fields.number||row.files[0].name)})
      db.prepare('UPDATE cases SET data=? WHERE id=? AND entity=?').run(JSON.stringify(source),source.id,entity)
      row.files.push({...source.files[0],source:source.id})
      row.history.push({email,at,action:'Se vinculó '+source.files[0].name})
    }else if(path.endsWith('/review')){
      if(body.version!==row.history.length)stop(409,'El expediente cambió. Actualiza la bandeja.')
      if(row.kind==='invoice'&&!row.issues.length&&!row.files.some(f=>f.kind==='receipt'))
        stop(422,'Falta la constancia de entrega para cerrar la revisión.')
      row.reviewed=true
      row.history.push({email,at,action:row.issues.length?'Revisado con alertas':'Revisado'})
    }else{
      if(!Object.hasOwn(types,body.kind)||!fresh&&body.kind==='invoice')stop(400,'Selecciona un soporte válido.')
      file=attachment(body)
      const {meta}=file
      const prior=db.prepare('SELECT case_id FROM files WHERE entity=? AND hash=?').get(entity,meta.hash)
      if(prior)throw Object.assign(new Error('Este archivo ya está en la bandeja. Se conservó una sola copia.'),{status:409,caseId:prior.case_id})
      if(fresh){
        const result=assess(body,ledger,rows,entity)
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
    if(fresh)db.prepare('INSERT INTO cases VALUES (?,?,?)').run(row.id,entity,JSON.stringify(row))
    else db.prepare('UPDATE cases SET data=? WHERE id=? AND entity=?').run(JSON.stringify(row),row.id,entity)
    if(file)db.prepare('INSERT INTO files VALUES (?,?,?,?,?)').run(file.meta.id,entity,row.id,file.meta.hash,file.bytes)
    db.exec('COMMIT')
    return {row}
  }catch(error){db.exec('ROLLBACK');throw error}
}

export function createInbox({dir=privateDir(),root=resolve('public/data'),model}={}){
  const read=name=>JSON.parse(readFileSync(join(root,name+'.json'),'utf8'))
  const ledger=createLedger(...['secop','plan-pagos','manifiesto'].map(read))
  const auth=createAuth({dir})
  let db,busy=false
  const middleware=async(req,res,next)=>{
    const path=req.url.split('?')[0]
    if(!path.startsWith('/api/'))return next()
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox")
    try{
      const host=req.headers.host
      const origin=(req.socket.encrypted?'https://':'http://')+host
      const readOnly=req.method==='GET'
      if(!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host)||
        (req.headers.origin||!readOnly)&&req.headers.origin!==origin||
        ['cross-site','same-site'].includes(req.headers['sec-fetch-site']))stop(403,'Usa la aplicación desde su dirección local.')
      if(path==='/api/session')return await auth.handle(req,res,path,readOnly?null:await input(req,2048))
      const user=auth.user(req)
      if(!user)stop(401,'Inicia sesión para acceder a la bandeja.')
      if(path==='/api/extract'&&req.method==='POST'){
        if(busy||!model)return send(res,{fields:{}})
        const {text}=await input(req,100000)
        if(typeof text!=='string')stop(400,'Falta el texto del documento.')
        busy=true
        try{return send(res,{fields:cleanFields(await model(text.slice(0,18000)))})}
        finally{busy=false}
      }
      db??=openStore(dir)
      if(readOnly&&path==='/api/cases')return send(res,{rows:all(db,user.entity)})
      if(readOnly&&/^\/api\/files\/[a-f0-9-]+$/.test(path)){
        const file=db.prepare('SELECT content FROM files WHERE id=? AND entity=?').get(path.split('/')[3],user.entity)
        if(!file)stop(404,'Archivo no disponible.')
        res.setHeader('Content-Type','application/octet-stream')
        res.setHeader('Content-Disposition','attachment')
        return res.end(file.content)
      }
      if(req.method==='POST'&&/^\/api\/cases(?:\/[a-f0-9-]+\/(?:files|review|link))?$/.test(path)){
        const uploading=path==='/api/cases'||path.endsWith('/files')
        const body=await input(req,uploading?14*1024*1024:1024)
        if(uploading&&typeof body.name==='string'&&/\.json$/i.test(body.name)){
          const {bytes}=attachment(body)
          try{
            body.fields=(await readIntake(new File([bytes],'archivo.json'))).fields
            body.method='JSON'
          }catch{stop(422,'El servidor no pudo interpretar el JSON original.')}
        }
        if(auth.user(req)?.email!==user.email)stop(401,'La sesión venció.')
        return send(res,change(db,ledger,user,path,body))
      }
      stop(404,'Ruta no disponible.')
    }catch(err){
      res.statusCode=err.status||500
      send(res,{error:err.status?err.message:'No se pudo procesar la solicitud. Revisa la configuración local.',caseId:err.caseId})
    }
  }
  middleware.close=()=>db?.close()
  return middleware
}
