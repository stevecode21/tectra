import {test} from 'node:test'
import assert from 'node:assert/strict'
import middleware from '../middleware.js'

test('La pasarela solo transmite la sesión de Tectra y la credencial anónima del servidor',()=>{
  const original=process.env.SUPABASE_ANON_KEY
  const request=path=>new Request('https://tectra.invalid'+path,{headers:{
    authorization:'identidad-cliente',cookie:'otra=privada; __Secure-tectra=sesion',
    origin:'https://tectra.invalid','sec-fetch-site':'same-origin','content-type':'application/json'
  }})
  try{
    delete process.env.SUPABASE_ANON_KEY
    assert.equal(middleware(request('/api/session')).status,503)
    process.env.SUPABASE_ANON_KEY='anon-prueba'
    const {headers}=middleware(request('/api/session?destino=otro'))
    assert.equal(headers.get('x-middleware-request-cookie'),'__Secure-tectra=sesion')
    assert.equal(headers.get('x-middleware-request-authorization'),'Bearer anon-prueba')
    assert.equal(headers.get('x-middleware-request-origin'),'https://tectra.invalid')
    assert.equal(headers.get('x-middleware-request-sec-fetch-site'),'same-origin')
    assert.match(headers.get('x-middleware-rewrite'),/^https:\/\/[a-z]+\.supabase\.co\/functions\/v1\/tectra\/session$/)
    assert.equal(headers.get('cache-control'),'private, no-store')
    assert.equal(middleware(request('/api/otra')).status,404)
  }finally{
    if(original===undefined)delete process.env.SUPABASE_ANON_KEY
    else process.env.SUPABASE_ANON_KEY=original
  }
})
