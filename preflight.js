// Ensayo de una compra. El corte de SECOP II y el saldo de este ejercicio
// son libros separados. Ninguna acción produce un giro o una reserva oficial.
import {parsePlan} from './plan.js'

const contractId = 'CO1.PCCNTR.9900826'
const invoiceNumber = 'CCFE5691'
const entities = [
  ['municipio', 'Municipio de Manizales', 'MUNICIPIO DE MANIZALES'],
  ['infi', 'InfiManizales', 'INSTITUTO DE FINANCIAMIENTO PROMOCIÓN Y DESARROLLO DE MANIZALES - INFI-MANIZALES'],
  ['dtsc', 'DTSC', 'DIRECCIÓN TERRITORIAL DE SALUD DE CALDAS']
]
const checks = ['rues','rut','owners','experience','background']
const sum = (rows, key) => rows.reduce((total, r) => total + r[key], 0)
const cop = n => '$' + n.toLocaleString('es-CO')
const norm = v => typeof v === 'string' ? v.trim().toUpperCase() : ''
const status = (ok,message) => ({ok,message})
const reject = message => status(false,message)
const allow = message => status(true,message)

function init(s) {
  s.documented = false
  s.actors = structuredClone(s.executors)
  for (const actor of s.actors) actor.active = true
  for (const group of s.groups) { group.delta = 0; delete group.percent }
  Object.assign(s, {
    registered:false, checks:{}, late:false, vendorLimit:s.contract.contracted,
    reserved:false, invoiced:false, receipt:false, released:false,
    receiptProof:null, dian:false
  })
}

function applyPlan(s,csv) {
  // Agrupar las mismas cuantías por rubro evita volver a almacenar los expedientes.
  const amounts = s.groups.map(g=>({category:g.category,contracted:g.amount}))
  let plan
  try {
    plan = parsePlan(csv,amounts,{includeContributions:true})
  } catch {
    // Los errores originales pueden incluir texto libre introducido en el CSV.
    return reject('Revisa la plantilla, las referencias y la suma de los topes. Se conserva el plan anterior.')
  }
  s.actors = plan.contributions.map(({name,amount},i)=>{
    const known = entities.find(names=>names.some(n=>norm(n)===norm(name)))
    return {id:'aporte-'+(i+1), name:known?.[1]??'Aporte '+(i+1),
      role:'Aportante', amount, active:true}
  })
  s.documented = true
  for (const group of s.groups) {
    group.percent=plan.rows.find(r=>r.category===group.category).percent
    group.delta=0
  }
  return allow('Plan local aplicado. Los aportes se agrupan en un fondo común. La autenticidad de los soportes requiere revisión.')
}

// Se usan como pesos iniciales los importes contratados por rubro, sin
// redondear primero los porcentajes. Cada delta es un cambio en puntos
// porcentuales. Restos mayores evita que desaparezca un peso del total.
function calculate(s) {
  const base = BigInt(sum(s.groups,'amount'))
  const denominator = base * 100n
  s.total = sum(s.actors.filter(a=>a.active),'amount')
  const rows = s.groups.map(g => {
    const weight = s.documented
      ? BigInt(g.percent+g.delta)*base
      : BigInt(g.amount)*100n + BigInt(g.delta)*base
    if (weight < 0n || weight > denominator) throw Error('Porcentaje fuera de rango.')
    const numerator = weight * BigInt(s.total)
    const selected = g.category === s.contract.category
    return {
      category:g.category, percent:Number(weight)/Number(base),
      limit:Number(numerator/denominator), rest:numerator%denominator,
      assigned:g.assigned + (selected && s.reserved ? s.contract.contracted : 0),
      billed:g.billed + (selected && s.invoiced ? s.invoice.amount : 0),
      paid:g.paid + (selected && s.released ? s.invoice.amount : 0)
    }
  })
  const remaining = s.total - sum(rows,'limit')
  const ranked = [...rows].sort((a,b)=>Number(b.rest-a.rest))
  if (sum(s.groups,'delta') !== 0 || (s.documented && sum(s.groups,'percent')!==100) ||
    remaining < 0 || remaining >= rows.length) throw Error('Los topes no suman 100 %.')
  for (let i=0;i<remaining;i++) ranked[i].limit++
  s.rows = rows.map(({rest,...r})=>({
    ...r, available:Math.max(0,r.limit-r.assigned), excess:Math.max(0,r.assigned-r.limit)
  }))
  s.row = s.rows.find(r=>r.category===s.contract.category)
  for (const actor of s.executors) {
    actor.assigned = actor.amount - (actor.entity===s.contract.entity && !s.reserved ? s.contract.contracted : 0)
  }
  // El CSV acredita aportes al fondo, no el origen individual de cada pago.
  if (!s.documented) for (const actor of s.actors) {
    actor.assigned = s.executors.find(x=>x.id===actor.id).assigned
    const funding = actor.active ? actor.amount : 0
    actor.available = Math.max(0,funding-actor.assigned)
    actor.excess = Math.max(0,actor.assigned-funding)
  }
  for (const k of ['assigned','paid','billed']) s[k] = sum(s.rows,k)
  s.available = Math.max(0,s.total-s.assigned)
  s.excess = Math.max(0,s.assigned-s.total)
}

// Conservar totales por actor y por rubro para auditar incluso un cambio de
// topes que no afecte al rubro de la compra. No guardar los archivos adjuntos.
function record(s, type, decision, at, reason) {
  s.last = {
    seq:s.log.length+1, at, type, ...decision,
    reason:type==='shift' && typeof reason === 'string' ? reason.trim().slice(0,250) : '',
    contract:s.contract.id, invoice:s.invoice.number, total:s.total, assigned:s.assigned,
    billed:s.billed, paid:s.paid, active:s.actors.filter(a=>a.active).map(a=>a.id),
    late:s.late, vendorLimit:s.vendorLimit, documented:s.documented,
    limits:s.rows.map(({category,percent,limit,assigned})=>({category,percent,limit,assigned}))
  }
  if (type==='plan' && decision.ok) s.last.contributions=s.actors.map(a=>a.amount)
  if (type==='receipt' && decision.ok) s.last.hash = s.receiptProof.hash
  s.log.push(s.last)
  return s
}

export function createPreflight(ledger, at = new Date().toISOString()) {
  const {contracts,invoices} = ledger
  const contract = contracts.find(c=>c.id===contractId)
  const invoice = invoices.find(f=>f.contract===contractId && f.number===invoiceNumber)
  if (!contract?.vendor || !invoice?.cufe || invoice.state!=='Pagado' ||
      !(invoice.amount>0 && invoice.amount<contract.contracted) ||
      contracts.some(c=>![c.contracted,c.billed,c.paid].every(Number.isSafeInteger) ||
        c.paid<0 || c.billed<c.paid || c.contracted<c.billed) ||
      new Set(contracts.map(c=>c.id)).size!==contracts.length) {
    throw Error('El corte no permite reproducir este caso. Revisa el contrato y la factura.')
  }
  const actors = entities.map(([id,name,entity])=>{
    const rows = contracts.filter(c=>c.entity===entity)
    return {id,name,entity,amount:sum(rows,'contracted'),role:'Contratante',contracts:rows.map(c=>c.id)}
  })
  if (actors.some(a=>!a.amount) || !Number.isSafeInteger(sum(actors,'amount')) ||
      sum(actors,'amount')!==sum(contracts,'contracted')) throw Error('Verifica la cobertura por entidad.')
  // Se retiran únicamente las etapas del contrato que se va a reproducir.
  // El resto del corte es contexto, no una reconstrucción cronológica.
  const groups = [...new Set(contracts.map(c=>c.category))].map(category=>{
    const all = contracts.filter(c=>c.category===category)
    const others = all.filter(c=>c.id!==contractId)
    return {category,amount:sum(all,'contracted'),assigned:sum(others,'contracted'),
      billed:sum(others,'billed'),paid:sum(others,'paid')}
  })
  const s = {contract:{...contract,sites:[...contract.sites]}, invoice:{...invoice}, executors:actors, groups,
    sourceUpdated:ledger.meta?.sourceUpdated, simulation:true, log:[]}
  init(s)
  calculate(s)
  return record(s,'start',allow('Ensayo local con importes de SECOP II. Los topes y las validaciones son de prueba.'),at)
}

function providerBlock(s) {
  if (!s.registered || checks.some(k=>s.checks[k]!==true)) return 'Completa la validación simulada del proveedor.'
  if (s.contract.contracted > s.vendorLimit) return 'La inscripción tardía limita esta compra a '+cop(s.vendorLimit)+' en el ensayo.'
}

function capBlock(s, reserve) {
  const required = reserve ? s.contract.contracted : 0
  const actor = s.actors.find(a=>a.entity===s.contract.entity)
  if (s.row.excess) return 'Rubro bloqueado. Lo asignado supera el tope en '+cop(s.row.excess)+'.'
  if (required>s.row.available) return 'Cupo insuficiente en '+s.row.category+'. Faltan '+cop(required-s.row.available)+'.'
  if (!s.documented && (!actor?.active || required>actor.available)) return 'El aporte de la entidad contratante no cubre la compra.'
  if (s.excess || required>s.available) return 'Los aportes activos no cubren las asignaciones.'
}

function decide(s,a) {
  switch (a.type) {
    case 'plan':
      return applyPlan(s,a.csv)
    case 'reset':
      init(s)
      return allow('Se reinició el ensayo. Se conserva el historial de cambios.')
    case 'actor': {
      const actor = s.actors.find(x=>x.id===a.id)
      if (!actor) return reject('Entidad fuera del corte.')
      actor.active = !actor.active
      const label = s.documented ? actor.name : 'el aporte de ensayo de '+actor.name
      return allow((actor.active ? 'Se incorporó ' : 'Se retiró ')+label+'. Los topes se recalcularon.')
    }
    case 'shift': {
      const from = s.groups.find(g=>g.category===a.from)
      const to = s.groups.find(g=>g.category===a.to)
      if (!from || !to || from===to || !Number.isInteger(a.percent) || a.percent<=0 || a.percent>100 ||
          s.rows.find(r=>r.category===a.from).percent<a.percent) return reject('Revisa los rubros y los puntos disponibles.')
      from.delta-=a.percent
      to.delta+=a.percent
      return allow('Se transfirió '+a.percent+' '+(a.percent===1?'punto porcentual':'puntos porcentuales')+' de '+a.from+' a '+a.to+'.')
    }
    case 'register': {
      if (s.reserved || s.registered) return reject('El proveedor ya está inscrito en este ensayo.')
      s.late = s.late || a.late===true
      // Regla ilustrativa de inscripción tardía limitada al importe del primer cobro.
      s.vendorLimit = s.late ? s.invoice.amount : s.contract.contracted
      s.checks = Object.fromEntries(checks.map(k=>[k,a.checks===undefined || a.checks?.[k]===true]))
      s.registered = checks.every(k=>s.checks[k])
      if (!s.registered) return reject('Validación simulada incompleta. El proveedor queda en revisión.')
      return allow('Proveedor inscrito a partir de SECOP II. Verificaciones de registro simuladas.')
    }
    case 'reserve': {
      if (s.reserved) return reject('Este contrato ya ocupa cupo. No se duplicó la asignación.')
      const block = providerBlock(s) || capBlock(s,true)
      if (block) return reject(block)
      s.reserved=true
      return allow('Reserva de ensayo por '+cop(s.contract.contracted)+'. El cupo se descontó una sola vez.')
    }
    case 'invoice': {
      if (!s.reserved) return reject('Primero reserva el importe del contrato.')
      const doc = a.doc===undefined ? s.invoice : a.doc
      const sameContract = [s.contract.id,s.contract.ref].some(v=>norm(v)===norm(doc?.contract))
      const sameNumber = norm(doc?.number)===norm(s.invoice.number)
      const sameCufe = norm(doc?.cufe)===norm(s.invoice.cufe)
      if (s.invoiced && (sameCufe || sameContract && sameNumber)) {
        return reject('Cobro duplicado. Ya figura '+(sameCufe?'el CUFE':'el número de factura en este contrato')+'. No se libera otro pago.')
      }
      const block = providerBlock(s) || capBlock(s,false)
      if (block) return reject(block)
      if (!Number.isSafeInteger(doc?.amount) || doc.amount<=0) return reject('Importe inválido.')
      if (doc.amount > s.contract.contracted-(s.invoiced?s.invoice.amount:0)) return reject('El cobro supera el valor asignado pendiente de facturar.')
      if (!sameContract || !sameNumber || !sameCufe || doc.amount!==s.invoice.amount) return reject('El documento no coincide con la factura de SECOP II seleccionada para este ensayo.')
      if (a.dian===false) return reject('La validación simulada de la DIAN está pendiente.')
      s.invoiced=true
      s.dian=true
      return allow('Factura cotejada con SECOP II. Verificación DIAN simulada. Falta la constancia de entrega.')
    }
    case 'receipt': {
      if (!s.invoiced) return reject('Primero revisa la factura.')
      if (s.receipt) return reject('Ya hay una constancia asociada al cobro.')
      const proof = a.proof
      if (proof!==undefined && (!norm(proof?.hash) || !norm(proof?.receiver))) {
        return reject('La constancia local requiere huella del archivo e identificación de quien recibe.')
      }
      s.receiptProof = {invoice:s.invoice.number,simulated:proof===undefined,
        hash:proof?.hash??null,receiverProvided:!!proof?.receiver}
      s.receipt=true
      return allow(proof ? 'Constancia local vinculada. El contenido requiere revisión humana.' :
        'Constancia simulada. El corte de SECOP II no incluye el acta de entrega.')
    }
    case 'release': {
      if (s.released) return reject('Pago duplicado. El cobro ya se liberó en el ensayo.')
      if (!s.reserved || !s.invoiced || !s.dian) return reject('Falta la asignación o la factura revisada.')
      if (!s.receipt || s.receiptProof?.invoice!==s.invoice.number) return reject('Falta la constancia de entrega. Pago bloqueado.')
      const block = providerBlock(s) || capBlock(s,false)
      if (block) return reject(block)
      if (s.row.billed>s.row.assigned || s.row.paid+s.invoice.amount>s.row.billed) return reject('La factura no cuadra con lo asignado.')
      s.released=true
      return allow('Pago de ensayo conciliado. No se giró dinero ni se descontó nuevamente el cupo.')
    }
    default: return reject('Acción desconocida.')
  }
}

export function stepPreflight(state, action, at = new Date().toISOString()) {
  const s = structuredClone(state)
  // Recalcular también al leer un estado serializado. Los campos derivados de
  // una pantalla anterior no autorizan las operaciones de la siguiente.
  calculate(s)
  const result = decide(s,action)
  calculate(s)
  return record(s,action.type,result,at,action.reason)
}
