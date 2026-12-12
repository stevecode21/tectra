import {Buffer} from 'node:buffer'
import {casePath,changeCase} from '../../../server/operations.mjs'
import {agency} from '../../../entities.js'

const sessionName='__Secure-tectra'
const cookie=(jwt='',seconds=0)=>`${sessionName}=${jwt}; Path=/api; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict`
const headers={
  'Cache-Control':'private, no-store',
  'CDN-Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; sandbox"
}
const reply=(data,status=200,extra={})=>Response.json(data,{status,headers:{...headers,...extra}})
const issue=(error,status)=>reply({error},status)
const invalid=()=>issue('Correo o contraseña incorrectos.',401)
const unavailable=()=>issue('No se pudo contactar con la bandeja. Vuelve a intentarlo.',503)
const denied=()=>reply({error:'Inicia sesión para acceder a la bandeja.'},401,{'Set-Cookie':cookie()})
const jwtPattern=/^[\w-]+\.[\w-]+\.[\w-]+$/

async function read(req,max){
  const stop=(status,message)=>{throw Object.assign(Error(message),{status})}
  if(req.headers.get('content-type')?.split(';')[0]!=='application/json')
    stop(415,'Se requiere JSON.')
  const tooBig=()=>stop(413,'El archivo supera el tamaño permitido.')
  if(Number(req.headers.get('content-length'))>max)tooBig()
  if(!req.body)stop(400,'Faltan datos.')
  const parts=[]
  let size=0
  for await(const part of req.body){
    size+=part.length
    if(size>max)tooBig()
    parts.push(part)
  }
  try{
    const obj=JSON.parse(Buffer.concat(parts).toString('utf8'))
    if(obj&&typeof obj==='object'&&!Array.isArray(obj))return obj
  }catch{}
  stop(400,'Revisa el contenido de la solicitud.')
}

// Los únicos destinos salientes son Auth, PostgREST y Storage de este proyecto.
// No reenviar al cliente las credenciales de servicio ni el token de renovación.
export function createHandler({url,origin,publicKey,serviceKey,ledger,request=fetch}){
  const auth=(path,token,body)=>request(url+'/auth/v1/'+path,{
    method:body?'POST':'GET',redirect:'error',headers:{
      apikey:publicKey,'Content-Type':'application/json',
      ...(token?{Authorization:'Bearer '+token}:{})
    },body:body?JSON.stringify(body):undefined
  })
  const admin=(path,method,body,type='application/json')=>request(url+path,{
    method,redirect:'error',headers:{apikey:serviceKey,
      ...(serviceKey.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+serviceKey}),
      'Content-Type':type},body
  })
  async function rpc(name,args){
    const result=await admin('/rest/v1/rpc/tectra_'+name,'POST',JSON.stringify(args))
    if(!result.ok)throw Error('Database error')
    return result.json()
  }
  async function member(token,account){
    // Solo se lee session_id de tokens recién emitidos o ya verificados por Auth.
    if(!account?.id||!account.email||!jwtPattern.test(token))return null
    const {session_id}=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString())
    if(!session_id)return null
    const entity=await rpc('entity',{p_user:account.id,p_session:session_id})
    return agency(entity)?.id===entity&&entity?{email:account.email,entity}:null
  }
  async function login(req){
    const {email,password}=await read(req,2048)
    if(typeof email!=='string'||!email.trim()||email.length>254||
      typeof password!=='string'||!password||password.length>512)return invalid()
    const res=await auth('token?grant_type=password',null,{email:email.trim(),password})
    if(res.status===429)return issue('Demasiados intentos. Espera unos minutos.',429)
    if(!res.ok)return res.status>=500?unavailable():invalid()
    const {access_token,expires_in,user:account}=await res.json()
    const user=await member(access_token,account)
    if(!user){
      await auth('logout?scope=local',access_token,{})
      return invalid()
    }
    return reply({user},200,{'Set-Cookie':cookie(access_token,Math.min(3600,expires_in))})
  }
  return async req=>{
    try{
      if(!url||!serviceKey||!publicKey||!origin)return unavailable()
      const path=new URL(req.url).pathname.replace(/^\/(?:functions\/v1\/)?tectra\//,'/api/')
      const readOnly=req.method==='GET'
      const site=req.headers.get('sec-fetch-site')
      const from=req.headers.get('origin')
      if(((!readOnly||from)&&from!==origin)||site==='cross-site'||site==='same-site')
        return issue('Abre Tectra desde la dirección de tu entidad.',403)
      const session=path==='/api/session'
      if(session&&req.method==='POST')return await login(req)
      const token=req.headers.get('cookie')?.split(/;\s*/).find(v=>v.startsWith(sessionName+'='))?.slice(sessionName.length+1)
      if(session&&req.method==='DELETE'){
        if(token&&jwtPattern.test(token)){
          const result=await auth('logout?scope=local',token,{})
          if(!result.ok&&![401,403,404].includes(result.status))return unavailable()
        }
        return reply({user:null},200,{'Set-Cookie':cookie()})
      }
      let account,user
      if(token&&jwtPattern.test(token)){
        const result=await auth('user',token)
        if(result.status>=500||result.status===429)return unavailable()
        if(result.ok){
          account=await result.json()
          user=await member(token,account)
        }
      }
      if(session&&readOnly)return reply({user:user||null},200,token&&!user?{'Set-Cookie':cookie()}:{})
      if(!user)return denied()
      const fileMatch=readOnly&&path.match(/^\/api\/files\/([a-f0-9-]{36})$/)
      const list=readOnly&&path==='/api/cases'
      if(!list&&!fileMatch&&!(req.method==='POST'&&casePath.test(path)))return issue('Ruta no disponible.',404)
      const {entity}=user
      const {revision,rows}=await rpc('snapshot',{p_entity:entity})
      if(list)return reply({rows})
      const objectPath='/storage/v1/object/tectra/'+entity+'/'
      if(fileMatch){
        const id=fileMatch[1]
        if(!rows.some(r=>r.files.some(f=>f.id===id)))return issue('Archivo no disponible.',404)
        const file=await admin(objectPath+id,'GET')
        if(!file.ok)return issue('Archivo no disponible.',404)
        return new Response(file.body,{headers:{...headers,'Content-Type':'application/octet-stream','Content-Disposition':'attachment'}})
      }
      const uploading=path==='/api/cases'||path.endsWith('/files')
      const body=await read(req,uploading?14*1024*1024:1024)
      const {row,source,file}=changeCase(rows,ledger,user,path,body)
      if(file){
        const uploaded=await admin(objectPath+file.meta.id,'POST',file.bytes,'application/octet-stream')
        if(!uploaded.ok)return issue('No se pudo guardar el original en el almacenamiento privado.',503)
      }
      // Ante un fallo de red con resultado desconocido no borrar el original:
      // la transacción podría haberse confirmado aunque no llegara la respuesta.
      const saved=await rpc('commit',{p_user:account.id,p_entity:entity,p_revision:revision,p_row:row,p_source:source??null})
      if(saved!==true){
        if(file&&saved===false)await admin(objectPath+file.meta.id,'DELETE')
        return issue('La bandeja cambió. Actualiza los expedientes e inténtalo de nuevo.',409)
      }
      return reply({row})
    }catch(err){
      if([400,403,404,409,413,415,422].includes(err.status))
        return reply({error:err.message,caseId:err.caseId},err.status)
      return unavailable()
    }
  }
}
