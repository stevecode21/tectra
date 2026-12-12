import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {createHandler} from '../supabase/functions/tectra/handler.mjs'
import {createLedger} from '../ledger.js'
import contracts from '../public/data/secop.json' with {type:'json'}
import payments from '../public/data/plan-pagos.json' with {type:'json'}
import manifest from '../public/data/manifiesto.json' with {type:'json'}

const ledger=createLedger(contracts,payments,manifest)
const invoice=ledger.invoices.find(f=>f.contract==='CO1.PCCNTR.9994955'&&f.copies>1)
const original=Buffer.from(JSON.stringify(invoice))
const upload={kind:'invoice',name:'extracto.json',content:original.toString('base64')}
const url='https://supabase.invalid'
const origin='https://tectra.invalid'
const publicKey='public-test',serviceKey='sb_secret_test'

// Los dobles de Auth, PostgREST y Storage son independientes por prueba. La
// sesión puede revocarse aunque Auth aún devuelva una identidad para el JWT.
function fixture(t){
  const user={id:randomUUID(),email:'usuario@tectra.invalid'}
  const credentials={email:user.email,password:randomUUID()}
  const session=randomUUID()
  const token='test.'+Buffer.from(JSON.stringify({session_id:session})).toString('base64url')+'.test'
  const cookie='__Secure-tectra='+token
  const state={entity:'infi',revoked:false,conflict:false,uncertain:false}
  const calls=[],files=new Map(),db=new Map()
  async function request(target,{method,headers,redirect,body}){
    const path=target.slice(url.length)
    calls.push({target,path,headers,redirect,method})
    if(path==='/auth/v1/token?grant_type=password'){
      const {email,password}=JSON.parse(body)
      if(email!==credentials.email||password!==credentials.password)return Response.json({}, {status:400})
      return Response.json({user,access_token:token,refresh_token:'refresh-test',expires_in:7200})
    }
    if(path.startsWith('/auth/v1/')){
      if(headers.Authorization!=='Bearer '+token)return Response.json({}, {status:401})
      if(path==='/auth/v1/user')return Response.json(user)
      if(path==='/auth/v1/logout?scope=local'&&method==='POST'){
        state.revoked=true
        return new Response(null,{status:204})
      }
    }
    if(path.startsWith('/rest/v1/rpc/tectra_')&&method==='POST'){
      const {p_user,p_session,p_entity,p_revision,p_row,p_source}=JSON.parse(body)
      if(path.endsWith('_entity')){
        return Response.json(p_user===user.id&&p_session===session&&!state.revoked?state.entity:null)
      }
      const data=db.get(p_entity)??{rows:[],revision:0}
      if(path.endsWith('_snapshot'))return Response.json(data)
      if(path.endsWith('_commit')){
        if(p_user!==user.id||p_entity!==state.entity)return Response.json({},{status:403})
        if(state.conflict||p_revision!==data.revision)return Response.json(false)
        const updated=[p_row,p_source].filter(Boolean)
        data.rows=[...updated,...data.rows.filter(r=>!updated.some(v=>v.id===r.id))]
        data.revision++
        db.set(p_entity,data)
        if(state.uncertain)throw Error('Se perdió la respuesta después de confirmar.')
        return Response.json(true)
      }
    }
    if(path.startsWith('/storage/v1/object/tectra/')){
      if(method==='POST')files.set(path,Buffer.from(body))
      if(method==='GET'&&files.has(path))return new Response(files.get(path))
      if(method==='DELETE')files.delete(path)
      return Response.json({})
    }
    return Response.json({},{status:404})
  }
  // Comprobar fuera de request, pues la función convierte las excepciones en 503.
  t.after(()=>{
    for(const {target,path,headers,redirect} of calls){
      assert.equal(new URL(target).origin,url)
      assert.equal(redirect,'error')
      const auth=path.startsWith('/auth/v1/')
      assert.equal(headers.apikey,auth?publicKey:serviceKey)
      if(!auth)assert.equal(headers.Authorization,undefined)
    }
  })
  const handler=createHandler({url,origin,publicKey,serviceKey,ledger,request})
  async function send(path,body,{method=body?'POST':'GET',headers={},prefix='/functions/v1/tectra'}={}){
    const response=await handler(new Request(url+prefix+path,{
      method,headers:{origin,cookie,'content-type':'application/json',...headers},
      body:body&&JSON.stringify(body)
    }))
    assert.match(response.headers.get('cache-control'),/private, no-store/)
    assert.equal(response.headers.get('cdn-cache-control'),'no-store')
    assert.equal(response.headers.get('x-content-type-options'),'nosniff')
    const json=response.headers.get('content-type').includes('application/json')
    const data=json?await response.json():Buffer.from(await response.arrayBuffer())
    if(json)for(const key of [token,serviceKey,'refresh-test',credentials.password]){
      assert.ok(!JSON.stringify(data).includes(key))
    }
    return {status:response.status,data,headers:response.headers}
  }
  return {send,user,credentials,cookie,calls,files,state}
}

test('Auth inicia sesión con una cookie privada y el cierre invalida el JWT para la bandeja',async t=>{
  const {send,credentials,cookie,state}=fixture(t)
  const anonymous={headers:{cookie:''}}
  assert.deepEqual((await send('/session',null,anonymous)).data,{user:null})
  assert.equal((await send('/cases',null,anonymous)).status,401)
  assert.equal((await send('/session',{...credentials,password:'incorrecta'},anonymous)).status,401)
  const login=await send('/session',{...credentials,entity:'municipio'},anonymous)
  assert.equal(login.status,200)
  assert.deepEqual(login.data,{user:{email:credentials.email,entity:'infi'}})
  const setCookie=login.headers.get('set-cookie')
  assert.equal(setCookie.split(';')[0],cookie)
  for(const value of ['HttpOnly','Secure','SameSite=Strict','Path=/api','Max-Age=3600']){
    assert.ok(setCookie.split('; ').includes(value))
  }
  assert.deepEqual((await send('/session',null,{prefix:'/tectra'})).data,login.data)
  const logout=await send('/session',null,{method:'DELETE'})
  assert.equal(logout.status,200)
  assert.match(logout.headers.get('set-cookie'),/Max-Age=0/)
  assert.ok(state.revoked)
  assert.equal((await send('/cases')).status,401)
  assert.deepEqual((await send('/session')).data,{user:null})
})

test('Sin membresía, con sesión revocada o con token desconocido no hay acceso a datos',async t=>{
  const {send,credentials,state,calls}=fixture(t)
  state.entity=null
  assert.equal((await send('/session',credentials)).status,401)
  assert.ok(state.revoked)
  state.entity='infi'
  assert.equal((await send('/cases',upload)).status,401)
  assert.equal((await send('/files/'+randomUUID())).status,401)
  state.revoked=false
  const badCookie={headers:{cookie:'__Secure-tectra=test.dGVzdA.test'}}
  assert.equal((await send('/cases',null,badCookie)).status,401)
  assert.ok(!calls.some(c=>c.path.includes('_snapshot')||c.path.startsWith('/storage/')))
})

test('El origen, el formato y el tamaño se comprueban antes de guardar',async t=>{
  const {send,calls,files}=fixture(t)
  for(const headers of [{origin:''},{origin:'https://otro.invalid'},{'sec-fetch-site':'cross-site'},{'sec-fetch-site':'same-site'}]){
    assert.equal((await send('/cases',upload,{headers})).status,403)
  }
  assert.equal(calls.length,0)
  assert.equal((await send('/cases',upload,{headers:{'content-type':'text/plain'}})).status,415)
  assert.equal((await send('/cases',upload,{headers:{'content-length':'15000000'}})).status,413)
  assert.equal((await send('/extract',{text:'texto'})).status,404)
  assert.equal(files.size,0)
})

test('SECOP II se contrasta con el original, descarta campos manipulados y evita duplicados',async t=>{
  const {send,user,files,calls}=fixture(t)
  const result=await send('/cases',{...upload,entity:'municipio',counted:true,history:[],
    fields:{amount:1,contract:'otro'},issues:[]})
  assert.equal(result.status,200)
  const {row}=result.data
  assert.equal(row.fields.amount,invoice.amount)
  assert.equal(row.contract,invoice.contract)
  assert.equal(row.counted,false)
  assert.match(row.issues.join(' '),/CUFE.*SECOP II/)
  assert.equal(row.history[0].email,user.email)
  const file=row.files[0]
  assert.equal(file.hash,createHash('sha256').update(original).digest('hex'))
  assert.equal(file.content,undefined)
  assert.deepEqual(files.get('/storage/v1/object/tectra/infi/'+file.id),original)
  const download=await send('/files/'+file.id)
  assert.equal(download.headers.get('content-disposition'),'attachment')
  assert.deepEqual(download.data,original)
  for(const content of [upload.content,Buffer.from(JSON.stringify(invoice,null,2)).toString('base64')]){
    const duplicate=await send('/cases',{...upload,content})
    assert.equal(duplicate.status,409)
    assert.equal(duplicate.data.caseId,row.id)
  }
  assert.equal(calls.filter(c=>c.path.endsWith('_commit')).length,1)
  assert.deepEqual((await send('/cases')).data.rows,[row])
})

test('Una entidad ajena no puede ver, descargar, incorporar ni revisar el expediente',async t=>{
  const {send,state,calls}=fixture(t)
  const {row}=(await send('/cases',upload)).data
  state.entity='municipio'
  assert.deepEqual((await send('/cases?entity=infi')).data.rows,[])
  assert.equal((await send('/files/'+row.files[0].id)).status,404)
  assert.equal((await send('/cases',{...upload,entity:'infi'})).status,403)
  assert.equal((await send('/cases/'+row.id+'/review',{version:1})).status,404)
  assert.equal(calls.filter(c=>c.path.startsWith('/storage/')).length,1)
})

test('Un conflicto confirmado descarta solo el archivo nuevo de Storage',async t=>{
  const {send,state,files,calls}=fixture(t)
  const {row}=(await send('/cases',upload)).data
  state.conflict=true
  const receipt={kind:'receipt',name:'recibido.json',content:Buffer.from(JSON.stringify({
    contract:invoice.contract,number:invoice.number,amount:invoice.amount,receiver:'usuario@tectra.invalid'
  })).toString('base64')}
  assert.equal((await send('/cases/'+row.id+'/files',receipt)).status,409)
  const storage=calls.filter(c=>c.path.startsWith('/storage/'))
  assert.deepEqual(storage.map(c=>c.method),['POST','POST','DELETE'])
  assert.equal(storage[1].path,storage[2].path)
  assert.deepEqual([...files.keys()],[storage[0].path])
  assert.deepEqual((await send('/cases')).data.rows,[row])
})

test('Si se pierde la respuesta de PostgreSQL, se conserva el original de la operación incierta',async t=>{
  const {send,state,files}=fixture(t)
  state.uncertain=true
  assert.equal((await send('/cases',upload)).status,503)
  const [row]=(await send('/cases')).data.rows
  assert.equal(files.size,1)
  assert.deepEqual((await send('/files/'+row.files[0].id)).data,original)
})
