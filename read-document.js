// Se procesa el archivo en el navegador. Ningún documento sale del equipo.
const MAX_BYTES = 10 * 1024 * 1024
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

function fromJSON(text) {
  let doc
  try { doc = JSON.parse(text.replace(/^\uFEFF/, '')) } catch { throw Error('Revisa el formato de la factura JSON.') }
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

function fromUBL(text, wrapped = false) {
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(text)) throw Error('No se admiten DTD ni entidades XML.')
  const xml = new DOMParser().parseFromString(text, 'application/xml')
  if (xml.getElementsByTagNameNS('*','parsererror').length) throw Error('La factura XML no tiene un formato válido.')
  const root = xml.documentElement
  const nodes = (node, name) => [...(node?.children ?? [])].filter(el=>el.localName===name)
  const first = (node, name) => nodes(node,name)[0]
  const val = (node, name) => unique(nodes(node,name).map(n=>id(n.textContent)))
  if (root.localName === 'AttachedDocument' && !wrapped) {
    const attachment = first(root,'Attachment')
    const body = first(first(attachment,'ExternalReference'),'Description')?.textContent?.trim()
    if (!body) throw Error('El adjunto no contiene una factura XML UBL legible.')
    return fromUBL(body, true)
  }
  if (root.localName !== 'Invoice') throw Error('Se necesita una factura UBL, no una respuesta de validación ni una nota crédito.')
  const payable = nodes(root,'LegalMonetaryTotal').flatMap(t=>nodes(t,'PayableAmount'))
  checkCurrency([...nodes(root,'DocumentCurrencyCode').map(n=>n.textContent),...payable.map(n=>n.getAttribute('currencyID'))])
  return requireInvoice({
    number: val(root,'ID'),
    cufe: val(root,'UUID'),
    amount: unique(payable.map(n=>pesos(n.textContent,true))),
    contract: unique(nodes(root,'ContractDocumentReference').map(n=>val(n,'ID'))),
    date: dateISO(val(root,'IssueDate')),
    format: 'XML UBL',
  })
}

// Se buscan rótulos completos. Ni un subtotal ni una orden de compra bastan
// para inferir el importe a pagar o el número del contrato.
export function parseInvoiceText(text) {
  const fields = {number:[],cufe:[],amount:[],contract:[],date:[]}
  const lines = text.normalize('NFKC').split(/[\n\r]+/).map(s=>s.trim().replace(/\s+/g,' ')).filter(Boolean)
  for (const line of lines) {
    const number = line.match(/^(?:(?:n[uú]mero|nro\.?|no\.?) (?:de )?)?factura(?: electr[oó]nica)?(?: de venta)?\s*(?:n(?:ro\.?|o\.?|°|[uú]mero)|#)?\s*[:#-]?\s*([\w./-]*\d[\w./-]*)$/i)
    if (number) fields.number.push(id(number[1]))
    const cufe = line.match(/^CUFE(?:\s*-\s*SHA384)?\s*[:#-]?\s*([a-z0-9][a-z0-9-]{7,127})$/i)
    if (cufe) fields.cufe.push(cufe[1])
    const contract = line.match(/^(?:(?:ID|n[uú]mero|nro\.?|no\.?) (?:del? )?)?contrato(?: SECOP(?: II)?)?\s*(?:n(?:ro\.?|o\.?|°|[uú]mero)|#)?\s*[:#-]?\s*([\w./-]*\d[\w./-]*)$/i)
    if (contract) fields.contract.push(id(contract[1]))
    const date = line.match(/^fecha (?:de )?(?:emisi[oó]n|expedici[oó]n|factura)\s*:?\s*(\d{4}-\d{2}-\d{2}|\d{2}[-/]\d{2}[-/]\d{4})(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/i)
    if (date) fields.date.push(dateISO(date[1]))
    const total = line.match(/^(?:valor )?total(?: a pagar| (?:de (?:la )?)?factura)?\s*:?\s*((?:COP\s*)?\$?\s*[\d.,]+(?:\s*(?:COP|PESOS(?: M\/?CTE\.?)?))?)$/i)
    if (total) fields.amount.push(pesos(total[1]))
    if (/^(?:moneda|divisa|(?:valor )?total(?: a pagar| (?:de (?:la )?)?factura)?)\s*:?\s*\$?\s*(?:USD|EUR|MXN|CLP|GBP|PEN|BRL|€)\b/i.test(line))
      throw Error('La factura debe estar expresada en pesos colombianos.')
  }
  return requireInvoice({ ...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,unique(v)])), format:'PDF' })
}

async function fromPDF(file) {
  const [pdf, worker] = await Promise.all([import('pdfjs-dist'),import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdf.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,enableXfa:false})
  const lines=[]
  try {
    const doc=await task.promise
    for (let pageNum=1; pageNum<=doc.numPages; pageNum++) {
      const page=await doc.getPage(pageNum)
      const content=await page.getTextContent()
      let line='', last
      for (const item of content.items) {
        if (typeof item.str!=='string') continue
        const y=item.transform[5]
        if (last && Math.abs(y-last.y)>2) { lines.push(line); line=''; last=null }
        if (last && item.transform[4]-last.end>1) line+=' '
        line+=item.str
        last={y,end:item.transform[4]+item.width}
        if(item.hasEOL){lines.push(line);line='';last=null}
      }
      if(line)lines.push(line)
      page.cleanup()
    }
  } catch(error) {
    if(error.name==='PasswordException')throw Error('El PDF está protegido. Usa la factura XML UBL o una copia sin contraseña.')
    throw Error('No se pudo leer el PDF. Prueba la factura XML UBL o JSON.')
  } finally {
    await task.destroy()
  }
  return parseInvoiceText(lines.join('\n'))
}

export async function readDocument(file) {
  if (!file?.size || file.size>MAX_BYTES) throw Error('Usa una factura no vacía de hasta 10 MB.')
  const ext=file.name.split('.').at(-1).toLowerCase()
  if (ext==='pdf')return fromPDF(file)
  if (ext==='xml')return fromUBL(await file.text())
  if (ext==='json')return fromJSON(await file.text())
  throw Error('Elige una factura en XML UBL, JSON o PDF.')
}
