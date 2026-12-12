import {rewrite} from '@vercel/functions'

export const config={matcher:'/api/:path*'}
const destination='https://eurumntyaxnbmutmuyjf.supabase.co/functions/v1/tectra'

// La clave anon identifica al cliente de la API de Supabase. La identidad
// del funcionario se verifica por separado en la función, con Supabase Auth.
export default function middleware(request){
  const path=new URL(request.url).pathname.slice('/api'.length)
  const noStore={'Cache-Control':'private, no-store','CDN-Cache-Control':'no-store'}
  if(!/^\/(?:session|cases(?:\/[a-f0-9-]+\/(?:files|review|link))?|files\/[a-f0-9-]+)$/.test(path))
    return Response.json({error:'Ruta no disponible.'},{status:404,headers:noStore})
  const anon=process.env.SUPABASE_ANON_KEY
  if(!anon)return Response.json({error:'La bandeja no está configurada en este entorno.'},{status:503,headers:noStore})
  const headers=new Headers({Authorization:'Bearer '+anon})
  for(const name of ['content-type','origin','sec-fetch-site']){
    const value=request.headers.get(name)
    if(value)headers.set(name,value)
  }
  const session=request.headers.get('cookie')?.split(/;\s*/).find(c=>c.startsWith('__Secure-tectra='))
  if(session)headers.set('cookie',session)
  return rewrite(destination+path,{request:{headers},headers:noStore})
}
