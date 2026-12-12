// Este lector procesa los documentos en la pestaña. La bandeja gestiona
// por separado su análisis adicional y el archivo de los soportes.
import {readDocument, parseInvoiceText} from './read-document.js'

const MAX_BYTES = 10 * 1024 ** 2
const MAX_PAGES = 12
const MAX_TEXT = 200_000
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

export function extractFields(text) {
  if (typeof text!=='string' || text.length>MAX_TEXT) throw Error('Prueba un documento más corto.')
  // Tolera columnas cercanas y rótulos en su propia línea. No se infiere
  // ninguna cifra corregida a partir de caracteres que se parezcan a dígitos.
  const normalized=text.normalize('NFKC').replace(/[ \t]+/g,' ')
    .replace(/(?<!\bde|\bdel|\bla|\btotal|\bfecha|\bvalor) (?=(?:n\.?i\.?t\.?|proveedor|entidad|contrato|factura|CUFE|recibido por|total a pagar) *:)/gi,'\n')
    .replace(/:[ \t]*\r?\n[ \t]*(?=[^:\n]{1,140}$)/gm,': ')
    .replace(/^(?:importe|valor|monto|neto) a pagar\b/gim,'Total a pagar')
    .replace(/^valor (?:de )?(?:la )?factura\s*:/gim,'Total factura:')
    .replace(/^(?:fecha (?:de )?(?:entrega|recepci[oó]n|recibo)|fecha)\s*:/gim,'Fecha de emisión:')
    .replace(/^(CUFE(?:\s*-\s*SHA384)?\s*:\s*[a-f0-9]{16,95})\r?\n([a-f0-9]{1,80})$/gim,'$1$2')
  const lines=normalized.split(/\r?\n/).map(s=>s.trim())
  const fields=optionalInvoice(()=>parseInvoiceText(lines.filter(line=>line.length<1000).join('\n')))
  const read = re => single(lines.map(line=>line.match(re)?.[1]))
  const entity=read(/^(?:entidad(?: contratante)?|contratante|adquiriente|adquirente|comprador|cliente)\s*:\s*(.+)$/i)
  const supplierNit=read(/^n\.?i\.?t\.? (?:del? )?(?:proveedor|contratista|emisor)\s*:?\s*([\d. -]+)$/i)
  return compact({
    ...fields,
    vendor:read(/^(?:proveedor(?: adjudicado)?|emisor|contratista|raz[oó]n social del proveedor)\s*:\s*(.+)$/i)
      ?? (!entity ? read(/^raz[oó]n social\s*:\s*(.+)$/i) : undefined),
    nit:cleanNit(supplierNit??read(/^n\.?i\.?t\.?\s*:?\s*([\d. -]+)$/i)),
    entity,
    receiver:read(/^(?:recib[ií](?:[oó])?(?: a satisfacci[oó]n)?|recibido(?: a satisfacci[oó]n)? por|receptor|(?:nombre de )?quien recibe|recibe)\s*:\s*(.+)$/i),
  })
}

async function fromJSON(text) {
  let data
  try { data=JSON.parse(text.replace(/^\uFEFF/,'')) } catch { throw Error('Revisa el formato del documento JSON.') }
  if (Array.isArray(data) && data.length===1) data=data[0]
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Se necesita un documento JSON a la vez.')
  if (data.acta && typeof data.acta==='object' && !Array.isArray(data.acta)) {
    if (data.invoice || data.factura || Object.keys(data).length!==1) throw Error('Se necesita un documento JSON a la vez.')
    data=data.acta
  }
  const records = [data,data.factura,data.invoice].filter(x=>x && typeof x==='object' && !Array.isArray(x))
  const read = (...keys)=>single(records.flatMap(x=>keys.map(k=>x[k])))
  // Reutiliza las comprobaciones de importes, moneda e identificadores del visor.
  const file = new File([JSON.stringify(data)],'documento.json')
  let invoice
  try { invoice=await readDocument(file) } catch(e) {
    if (!e.message.startsWith('No se identificaron datos de factura')) throw e
  }
  const {format,...fields}=invoice??{}
  return compact({...fields,
    vendor:read('vendor','proveedor','proveedor_adjudicado','contratista','emisor','razon_social','razonSocial'),
    nit:cleanNit(read('nit','nitProveedor','nit_proveedor','NIT')),
    entity:read('entity','entidad','nombre_entidad','entidad_contratante','comprador'),
    receiver:read('receiver','recibe','quien_recibe','receptor','recibido_por','recibidoPor')
  })
}

async function fromUBL(file) {
  // La validación inicial rechaza DTD y documentos que no sean facturas UBL.
  const {format,...fields}=await readDocument(file)
  const parse = text=>new DOMParser().parseFromString(text,'application/xml').documentElement
  const first=(node,name)=>[...(node?.children??[])].find(el=>el.localName===name)
  const child=(node,...path)=>path.reduce(first,node)
  let root=parse(await file.text())
  if (root.localName==='AttachedDocument') {
    root=parse(child(root,'Attachment','ExternalReference','Description').textContent.trim())
  }
  const seller=child(root,'AccountingSupplierParty','Party')
  const buyer=child(root,'AccountingCustomerParty','Party')
  const company=(party,tag)=>single(['PartyLegalEntity','PartyTaxScheme']
    .map(type=>child(party,type,tag)?.textContent))
  return compact({...fields,
    vendor:company(seller,'RegistrationName'),
    entity:company(buyer,'RegistrationName'),
    nit:cleanNit(company(seller,'CompanyID'))
  })
}

async function startOCR(onProgress) {
  onProgress('Preparando el lector local en español…')
  const {default:tesseract}=await import('tesseract.js')
  const base = new URL(import.meta.env.BASE_URL+'ocr/',location.origin).href
  return new Promise((resolve,reject)=>{
    let failed=false
    const fail=()=>{
      failed=true
      clearTimeout(timer)
      reject(Error('No se pudo iniciar el lector local. Recarga la página o usa el XML original.'))
    }
    const timer=setTimeout(fail,45000)
    tesseract.createWorker('spa',tesseract.OEM.LSTM_ONLY,{
      langPath:base, workerPath:base+'worker.min.js', corePath:base+'tesseract-core-lstm.wasm.js',
      workerBlobURL:false, cacheMethod:'none', errorHandler:fail,
      logger:({status,progress})=>{
        if (status==='recognizing text') onProgress('Leyendo con OCR local · '+Math.round(progress*100)+' %')
      }
    }).then(worker=>{
      clearTimeout(timer)
      if (failed) worker.terminate()
      else resolve(worker)
    },fail)
  })
}

function surface(width,height) {
  if (!Number.isFinite(width+height) || width<=0 || height<=0) throw Error('No se pudieron leer las dimensiones de la página.')
  const scale=Math.min(2,Math.sqrt(6_000_000/(width*height)),3200/Math.max(width,height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.ceil(width*scale)
  canvas.height=Math.ceil(height*scale)
  return {canvas,scale}
}

async function readPhoto(file,ocr) {
  const bytes=new Uint8Array(await file.slice(0,8).arrayBuffer())
  const png=[137,80,78,71,13,10,26,10].every((n,i)=>n===bytes[i])
  const jpg=bytes[0]===255 && bytes[1]===216 && bytes[2]===255
  if (!png && !jpg) throw Error('Se necesita una imagen JPG o PNG válida.')
  let image
  try { image=await createImageBitmap(file) } catch { throw Error('No se pudo abrir la imagen. Usa una foto JPG o PNG legible.') }
  try {
    const {canvas}=surface(image.width,image.height)
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#fff'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    return await ocr(canvas)
  } finally {image.close()}
}

function linesFrom(items) {
  const lines=[]
  let line='',last
  for (const item of items) {
    if (typeof item.str!=='string') continue
    const y=item.transform[5], x=item.transform[4]
    if (last && Math.abs(y-last.y)>2) {lines.push(line); line=''; last=null}
    if (last && x-last.end>1) line+=' '
    line+=item.str
    last={y,end:x+item.width}
    if (item.hasEOL) {lines.push(line); line=''; last=null}
  }
  return [...lines,line].join('\n').trim()
}

async function readPDF(file,ocr,onProgress) {
  const [pdf,worker]=await Promise.all([import('pdfjs-dist'),import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdf.GlobalWorkerOptions.workerSrc=worker.default
  const task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,
    enableXfa:false, maxImageSize:48_000_000})
  let text=''
  try {
    const doc=await task.promise
    if (doc.numPages>MAX_PAGES) throw Error('Carga un documento de hasta '+MAX_PAGES+' páginas.')
    for (let i=1;i<=doc.numPages;i++) {
      onProgress('Leyendo página '+i+' de '+doc.numPages+'…')
      const page=await doc.getPage(i)
      try {
        const layer=linesFrom((await page.getTextContent()).items)
        // En un escaneo el texto seleccionable puede ser solo el pie de página.
        if (layer.length>60 || Object.keys(extractFields(layer)).length) text+=layer+'\n'
        else {
          const {width,height}=page.getViewport({scale:1})
          const {canvas,scale}=surface(width,height)
          await page.render({canvas,viewport:page.getViewport({scale})}).promise
          text+=await ocr(canvas)+'\n'
        }
        if (text.length>MAX_TEXT) throw Error('Prueba un documento más corto.')
      } finally {page.cleanup()}
    }
    return text
  } catch(e) {
    if (e.name==='PasswordException') throw Error('El PDF está protegido. Usa una copia sin contraseña.')
    if (e.name==='Error') throw e
    throw Error('No se pudo leer el PDF. Usa el XML o una foto legible.')
  } finally {await task.destroy()}
}

export async function readIntake(file,onProgress=()=>{}) {
  if (!file?.size || file.size>MAX_BYTES) throw Error('Elige un documento no vacío de hasta 10 MB.')
  const ext=file.name.split('.').at(-1).toLowerCase()
  onProgress('Identificando el documento…')
  if (ext==='xml' || ext==='json') {
    const fields=ext==='xml' ? await fromUBL(file) : await fromJSON(await file.text())
    // El extracto evita incluir el XML firmado o datos personales innecesarios.
    return {fields,text:JSON.stringify(fields,null,2),method:ext==='xml'?'XML UBL':'JSON'}
  }
  let worker
  const ocr=async canvas=>{
    worker??=await startOCR(onProgress)
    try {return (await worker.recognize(canvas)).data.text}
    catch {throw Error('No se pudo leer la imagen. Prueba una foto más nítida.')}
    finally {canvas.width=canvas.height=0}
  }
  try {
    let text
    if (ext==='pdf') text=await readPDF(file,ocr,onProgress)
    else if (ext==='txt') text=await file.text()
    else if (['jpg','jpeg','png'].includes(ext)) text=await readPhoto(file,ocr)
    else throw Error('Usa PDF, JPG, PNG, XML UBL, JSON o TXT.')
    text=text.trim()
    if (!text) throw Error('No se encontró texto legible. Usa una imagen más nítida o el XML original.')
    return {text,fields:extractFields(text),method:worker?'OCR neuronal local · Español':ext==='pdf'?'PDF con texto':'Texto'}
  } finally {await worker?.terminate()}
}
