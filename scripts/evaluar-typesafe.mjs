// Una evaluación por ejecución. Nunca se serializan credenciales en el visor.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {requestFor,sample,verifiedScores} from '../typesafe.js'
const contracts=JSON.parse(await readFile('public/data/secop.json','utf8'))
const request=requestFor(contracts,process.env.TYPESAFE_MODEL||'jev-preview')
if(process.argv.includes('--preview')){
  console.log(JSON.stringify(request,null,2))
}else{
  const key=process.env.TYPESAFE_API_KEY
  if(!key)throw Error('Configura TYPESAFE_API_KEY en la terminal local o usa --preview para ver el contenido sin enviarlo.')
  const res=await fetch('https://api.typesafe.ai/v1/systemone',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(request)
  })
  if(!res.ok)throw Error('TypeSafe respondió HTTP '+res.status+'. El corte permanece sin cambios.')
  const {model,answers,usage,evaluation_time_ms}=await res.json()
  const item={origin:'API de TypeSafe · System One',date:new Date().toISOString(),sample,request,response:{model,answers,usage,evaluation_time_ms}}
  const scores=verifiedScores(contracts,item)
  if(!scores)throw Error('Las respuestas están incompletas. Se conserva el corte.')
  await mkdir('.tmp',{recursive:true})
  await writeFile('.tmp/typesafe.json',JSON.stringify(item,null,2)+'\n')
  console.log(model,scores,'Revisa .tmp/typesafe.json antes de sustituir public/data/typesafe.json.')
}
