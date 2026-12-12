import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
const rows=JSON.parse(readFileSync(process.argv[2]||'.tmp/secop.json'))
const ids=[...new Set(rows.map(r=>r.id_contrato||r.id))]
if(!ids.length||ids.some(id=>!/^CO1\.PCCNTR\.\d+$/.test(id))) throw Error('Identificadores de contrato inválidos')
const fetchJson=url=>JSON.parse(execFileSync('curl',['-fLsS','--retry','2','--max-time','50',url],{maxBuffer:10000000}))
const origin='https://www.datos.gov.co'
const meta=fetchJson(origin+'/api/views/uymx-8p3j')
const invoices=[]
for(let i=0;i<ids.length;i+=35){
  const q=new URLSearchParams({
    $select:'id_del_contrato,id_de_pago,numero_de_factura,fecha_de_emision,fecha_de_recepcion,valor_neto_de_la_factura,valor_total_de_la_factura,valor_a_pagar,estado,fecha_real_de_pago,plan_de_recepci_n,fecha_estimada_de_pago,cufe',
    $where:"id_del_contrato in ('"+ids.slice(i,i+35).join("','")+"')",
    $order:'id_del_contrato,id_de_pago',$limit:'10000'
  })
  const list=fetchJson(origin+'/resource/uymx-8p3j.json?'+q)
  if(list.length>=10000)throw Error('Consulta truncada')
  invoices.push(...list)
}
const output={updated:new Date(meta.rowsUpdatedAt*1000).toISOString(),invoices}
writeFileSync('.tmp/plan-pagos.json',JSON.stringify(output,null,2))
console.log(output.updated,invoices.length,[...new Set(invoices.map(r=>r.estado))],new Set(invoices.map(r=>r.id_del_contrato)).size)
