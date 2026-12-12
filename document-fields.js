// Funciones puras compartidas por el lector del navegador y la bandeja privada.
const scalar = v => typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : ''
const id = v => {
  const s = scalar(v)
  return s && s.length <= 150 && !/[\r\n<>]/.test(s) ? s : null
}
const unique = values => {
  const choices = new Set(values.filter(v => v != null && v !== ''))
  return choices.size === 1 ? [...choices][0] : null
}

function dateISO(value) {
  let s = scalar(value)
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) s = s.slice(0, 10)
  s = s.replace(/^(\d{2})[/-](\d{2})[/-](\d{4})$/, '$3-$2-$1')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const date = new Date(s + 'T00:00:00Z')
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === s ? s : null
}

// XML usa punto decimal sin agrupadores. Los PDF colombianos suelen usar 1.200,00.
function pesos(value, xml = false) {
  let s = scalar(value)
  if (!xml) {
    s = s.replace(/^(?:COP\s*)?\$?\s*/i,'').replace(/\s*(?:COP|PESOS(?:\s+M\/?CTE\.?)?)$/i,'')
    if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(s)) s = s.replaceAll('.','')
    else if (/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(s)) s = s.replaceAll(',','')
    s = s.replace(',', '.')
  }
  if (!/^\d+(?:\.\d{1,2}0*)?$/.test(s)) return null
  const n = Number(s)
  return n <= Number.MAX_SAFE_INTEGER && (Number.isInteger(n) || n < Number.MAX_SAFE_INTEGER / 100) ? n : null
}

function checkCurrency(values) {
  for (const v of values) {
    if (scalar(v) && scalar(v).toUpperCase() !== 'COP') throw Error('La factura debe estar expresada en pesos colombianos.')
  }
}

function requireInvoice(data) {
  if (!data.number && !data.cufe && !data.contract && data.amount == null) {
    throw Error('No se identificaron datos de factura. Prueba el XML UBL, un JSON o un PDF con texto seleccionable.')
  }
  return data
}

function invoiceFields(doc) {
  if (Array.isArray(doc) && doc.length===1 && doc[0]?.id_del_contrato) doc=doc[0]
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error('Se requiere una sola factura en formato JSON.')
  const docs = [doc,doc.invoice,doc.factura].filter(o => o && typeof o === 'object' && !Array.isArray(o))
  const values = keys => docs.flatMap(o => keys.map(k => o[k]))
  checkCurrency(values(['currency','currencyID','moneda','DocumentCurrencyCode']))
  return requireInvoice({
    number: unique(values(['number','invoice','invoiceNumber','invoice_number','factura','numero','numeroFactura','numero_factura','numero_de_factura','ID']).map(id)),
    cufe: unique(values(['cufe','CUFE','uuid','UUID']).map(id)),
    amount: unique([...values(['amount','monto','total','totalAPagar','valorFactura','valor_factura','valor_total','valor_a_pagar','PayableAmount']),
      ...docs.map(o=>o.LegalMonetaryTotal?.PayableAmount)].map(v=>pesos(v))),
    contract: unique([...values(['contract','contrato','contractId','contract_id','id_contrato','id_del_contrato','numeroContrato','numero_contrato']),
      ...docs.map(o=>o.ContractDocumentReference?.ID)].map(id)),
    date: unique(values(['date','fecha','fechaEmision','fecha_emision','fecha_de_emision','issued','issueDate','IssueDate']).map(dateISO)),
    format: 'JSON',
  })
}

const compact = obj => Object.fromEntries(Object.entries(obj).filter(([,v])=>v != null && v !== ''))
const single = values => {
  const set = new Set(values.filter(v=>typeof v==='string'||typeof v==='number')
    .map(v=>String(v).trim()).filter(s=>s && s.length<=200 && !/[\r\n<>]/.test(s)))
  return set.size===1 ? [...set][0] : undefined
}

function cleanNit(value) {
  const digits=value?.replace(/[. ]/g,'')
  return digits && /^\d{7,12}(?:-\d)?$/.test(digits) ? digits : undefined
}

function optionalInvoice(read) {
  // Un acta puede identificar a quien recibe sin tener importe o factura.
  // Conservamos los demás errores, en particular los de moneda y formato.
  try {
    const {format,...fields}=read()
    return compact(fields)
  } catch (e) {
    if (!e.message.startsWith('No se identificaron datos de factura')) throw e
    return {}
  }
}

function intakeFields(data) {
  if (Array.isArray(data) && data.length===1) data=data[0]
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Se necesita un documento JSON a la vez.')
  if (data.acta && typeof data.acta==='object' && !Array.isArray(data.acta)) {
    if (data.invoice || data.factura || Object.keys(data).length!==1) throw Error('Se necesita un documento JSON a la vez.')
    data=data.acta
  }
  const records = [data,data.factura,data.invoice].filter(x=>x && typeof x==='object' && !Array.isArray(x))
  const read = (...keys)=>single(records.flatMap(x=>keys.map(k=>x[k])))
  // Reutiliza las comprobaciones de importes, moneda e identificadores del visor.
  const fields=optionalInvoice(()=>invoiceFields(data))
  return compact({...fields,
    vendor:read('vendor','proveedor','proveedor_adjudicado','contratista','emisor','razon_social','razonSocial'),
    nit:cleanNit(read('nit','nitProveedor','nit_proveedor','NIT')),
    entity:read('entity','entidad','nombre_entidad','entidad_contratante','comprador'),
    receiver:read('receiver','recibe','quien_recibe','receptor','recibido_por','recibidoPor')
  })
}

export {id, unique, dateISO, pesos, checkCurrency, requireInvoice, invoiceFields, compact, single, cleanNit, optionalInvoice, intakeFields}
