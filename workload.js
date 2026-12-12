import {agency} from './entities.js'
import {invoiceId,normalize} from './ledger.js'

const sum=(rows,key='amount')=>rows.reduce((cents,row)=>cents+Math.round(row[key]*100),0)/100
const pending=row=>!row.reviewed&&!row.linkedTo
const hasIssues=row=>!!row.issues?.length
const priority=(a,b)=>Number(pending(b))-Number(pending(a))||
  Number(hasIssues(b))-Number(hasIssues(a))||(b.fields?.amount??0)-(a.fields?.amount??0)

function add(index,key,row){
  if(!index.has(key))index.set(key,[])
  index.get(key).push(row)
}

// El corte público es la única fuente de importes. Los documentos privados
// permiten abrir la revisión asociada, incluso si el cobro ya se publicó.
export function workload(ledger,user,rows=[]){
  const org=agency(user?.entity)
  const contracts=ledger.contracts.filter(c=>org&&c.entity===org.entity)
  const ids=new Set(contracts.map(c=>c.id))
  const invoices=ledger.invoices.filter(f=>ids.has(f.contract))
  const alerts=ledger.alerts.filter(a=>ids.has(a.contract))
  const amount=a=>a.invoice?ledger.byPayment.get(a.invoice).amount:ledger.byId.get(a.contract).contracted
  alerts.sort((a,b)=>amount(b)-amount(a))
  const alertedContracts=new Set(alerts.map(a=>a.contract))
  const alertedInvoices=new Set(alerts.map(a=>a.invoice))
  contracts.sort((a,b)=>Number(alertedContracts.has(b.id))-Number(alertedContracts.has(a.id))||b.contracted-a.contracted)
  invoices.sort((a,b)=>Number(alertedInvoices.has(invoiceId(b)))-Number(alertedInvoices.has(invoiceId(a)))||b.amount-a.amount)
  const totals={contracted:sum(contracts,'contracted'),billed:sum(contracts,'billed'),paid:sum(contracts,'paid')}
  const submitted=invoices.filter(f=>f.state==='Enviado Por Proveedor')
  const approved=invoices.filter(f=>f.state==='Aprobado')

  // /api/cases ya aísla cada entidad. Un documento aún sin contrato sigue
  // siendo una tarea, aunque no tenga coincidencias en el corte actual.
  const cases=rows.filter(row=>org&&(!row.entity||agency(row.entity)===org)&&
    (!ledger.byId.has(row.contract)||ids.has(row.contract))).sort(priority)
  const open=cases.filter(pending)
  const flagged=open.filter(hasIssues)
  const missing=open.filter(row=>row.kind==='invoice'&&!row.files?.some(file=>file.kind==='receipt'))
  const byContract=new Map(),byInvoice=new Map()
  // El número se repite entre contratos. Un CUFE exacto tiene prioridad
  // cuando la referencia o el número leído contradicen el registro público.
  const codes=new Map(),numbers=new Map()
  for(const f of invoices){
    if(f.cufe)add(codes,normalize(f.cufe),f)
    if(f.number)add(numbers,f.contract+'~'+normalize(f.number),f)
  }
  for(const row of cases){
    const code=normalize(row.fields?.cufe),number=normalize(row.fields?.number)
    const matches=codes.get(code)??numbers.get(row.contract+'~'+number)??[]
    const contract=matches.length===1?matches[0].contract:row.contract
    if(ids.has(contract))add(byContract,contract,row)
    for(const f of matches)add(byInvoice,invoiceId(f),row)
  }
  return {org,contracts,invoices,alerts,totals,submitted,submittedAmount:sum(submitted),
    approved,approvedAmount:sum(approved),open,flagged,missing,byContract,byInvoice}
}
