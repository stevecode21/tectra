import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createLedger} from '../ledger.js'
import {cleanFields} from '../contrast.js'
import {casePath,changeCase} from './operations.mjs'
import {createAuth,privateDir} from './auth.mjs'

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
  const {entity}=user
  db.exec('BEGIN IMMEDIATE')
  try{
    const {row,source,file}=changeCase(all(db,entity),ledger,user,path,body)
    if(source)db.prepare('UPDATE cases SET data=? WHERE id=? AND entity=?').run(JSON.stringify(source),source.id,entity)
    if(path==='/api/cases')db.prepare('INSERT INTO cases VALUES (?,?,?)').run(row.id,entity,JSON.stringify(row))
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
      if(req.method==='POST'&&casePath.test(path)){
        const uploading=path==='/api/cases'||path.endsWith('/files')
        const body=await input(req,uploading?14*1024*1024:1024)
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
