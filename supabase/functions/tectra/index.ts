import {createHandler} from './handler.mjs'
import {createLedger} from '../../../ledger.js'
import contracts from '../../../public/data/secop.json' with {type:'json'}
import payments from '../../../public/data/plan-pagos.json' with {type:'json'}
import manifest from '../../../public/data/manifiesto.json' with {type:'json'}

const env=(key:string)=>Deno.env.get(key)||''
const defaultKey=(name:string)=>JSON.parse(env(name)||'{}').default
Deno.serve(createHandler({
  ledger:createLedger(contracts,payments,manifest),
  origin:env('TECTRA_ORIGIN')||'https://tectra-mu.vercel.app',
  url:env('SUPABASE_URL'),
  publicKey:defaultKey('SUPABASE_PUBLISHABLE_KEYS')||env('SUPABASE_ANON_KEY'),
  serviceKey:defaultKey('SUPABASE_SECRET_KEYS')||env('SUPABASE_SERVICE_ROLE_KEY')
}))
