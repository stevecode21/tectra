import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {extractFields,readIntake} from './intake-reader.js'
import {intakeAssets} from './intake-assets.mjs'

const file = (content,ext='txt')=>new File([content],'soporte.'+ext)
const payments = JSON.parse(readFileSync(new URL('./public/data/plan-pagos.json',import.meta.url)))
const invoice = payments.find(x=>x.number==='CCFE5691')

test('Los cobros del corte conservan contrato, identificación, fecha e importe al cargarlos',async()=>{
  for (const row of payments) {
    const {fields,method}=await readIntake(file(JSON.stringify(row),'JSON'))
    assert.equal(method,'JSON')
    for (const key of ['contract','number','amount','cufe']) if (row[key]!=null) assert.equal(fields[key],row[key])
    if (row.issued) assert.equal(fields.date,row.issued)
  }
  assert.deepEqual(await readIntake(file(JSON.stringify([invoice]),'json')),
    await readIntake(file(JSON.stringify(invoice),'json')))
})

test('La lectura de un acta conserva el receptor y el contrato sin inventar un importe',async()=>{
  const text='Acta de entrega\nContrato:\nCO1.PCCNTR.9900826\nRecibido a satisfacción por: Receptor de prueba\nFecha de entrega: 24/09/2026'
  const {fields}=await readIntake(file(text))
  assert.deepEqual(fields,{receiver:'Receptor de prueba', contract:invoice.contract,date:invoice.issued})
  const json=await readIntake(file(JSON.stringify({contrato:invoice.contract,quien_recibe:fields.receiver}),'json'))
  assert.deepEqual(json.fields,{contract:invoice.contract,receiver:fields.receiver})
  assert.deepEqual(extractFields('Razón social: Pruebas\nN.I.T.: 123.456.789-1'),{vendor:'Pruebas',nit:'123456789-1'})
  assert.deepEqual(extractFields('Fecha de factura: 24/09/2026\nValor de la factura: $83.408.290'),{date:invoice.issued,amount:invoice.amount})
  assert.deepEqual(extractFields('Contrato: CO1.PCCNTR.9900826\nRecibió: Persona de prueba'),{contract:invoice.contract,receiver:'Persona de prueba'})
})

test('Se distinguen emisor, NIT y comprador sin asumir que los subtotales son importes de pago',()=>{
  assert.deepEqual(extractFields('Emisor: Proveedor de prueba NIT: 123.456.789-1\nEntidad contratante: Entidad de prueba\nSubtotal: $500\nTotal a pagar: $1.230,55'),
    {vendor:'Proveedor de prueba',nit:'123456789-1',entity:'Entidad de prueba',amount:1230.55})
  assert.deepEqual(extractFields('Factura: A01\nFactura: B02\nTotal: $101\nTotal: $202\nNIT: 123456789\nNIT: 223456789\nProveedor: A\nProveedor: B'),{})
  assert.deepEqual(extractFields('IVA 100\nFecha de vencimiento: 24/09/2026\nSubtotal: $100'),{})
})

test('Se rechazan archivos vacíos, ilegibles, moneda incompatible y lotes de facturas en un JSON', async()=>{
  await assert.rejects(readIntake(file('')),/10 MB/)
  await assert.rejects(readIntake(file('sin foto','jpg')),/imagen/)
  await assert.rejects(readIntake(file('prueba','zip')),/PDF/)
  await assert.rejects(readIntake(file('[{},{}]','json')),/un documento/)
  await assert.rejects(readIntake(file('Moneda: USD\nTotal: 30')),/pesos colombianos/)
  await assert.rejects(readIntake(file('{"amount":30,"moneda":"USD"}','json')),/pesos colombianos/)
  await assert.rejects(readIntake(file('<!DOCTYPE foo><Invoice/>','xml')),/DTD/)
})

test('Vite publica los archivos completos del lector y el modelo en la misma ruta que el desarrollo',()=>{
  const plugin=intakeAssets()
  const built=new Map()
  plugin.generateBundle.call({emitFile:({fileName,source})=>built.set(fileName,source)})
  assert.ok(built.has('ocr/worker.min.js'))
  assert.ok(built.has('ocr/tesseract-core-lstm.wasm.js'))
  assert.ok(built.has('ocr/spa.traineddata.gz'))
  let serve
  plugin.configureServer({middlewares:{use(fn){serve=fn}}})
  for(const [fileName,source] of built) {
    let body
    serve({url:'/'+fileName,method:'GET'},{setHeader(){},end(v){body=v}},()=>assert.fail('Archivo ausente'))
    assert.deepEqual(body,source)
  }
})

test('El OCR LSTM en español recupera datos reales de un extracto en imagen, sin red', {timeout:30000}, async t=>{
  // El paquete de lienzo es una dependencia opcional de PDF.js. El modelo
  // OCR se carga del mismo archivo local que se entrega al navegador.
  const canvas=await import('@napi-rs/canvas').catch(()=>null)
  if (!canvas) return t.skip('El entorno no tiene lienzo de prueba.')
  const {default:Tesseract}=await import('tesseract.js')
  const langPath=dirname(fileURLToPath(import.meta.resolve('@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz')))
  const image=canvas.createCanvas(1180,610)
  const ctx=image.getContext('2d')
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,image.width,image.height)
  ctx.fillStyle='#111'
  ctx.font='44px Arial'
  const lines=['Extracto SECOP II - No es una factura','Contrato: '+invoice.contract,
    'Proveedor: CAMACOL REGIONAL CALDAS','Factura: '+invoice.number,
    'Fecha de emisión: '+invoice.issued,'Total a pagar: $ '+invoice.amount.toLocaleString('es-CO')]
  lines.forEach((line,i)=>ctx.fillText(line,50,80+i*90))
  const worker=await Tesseract.createWorker('spa',Tesseract.OEM.LSTM_ONLY,{langPath,cacheMethod:'none'})
  try {
    const result=await worker.recognize(image.toBuffer('image/png'))
    const fields=extractFields(result.data.text)
    assert.equal(fields.amount,invoice.amount)
    assert.equal(fields.number,invoice.number)
    assert.equal(fields.date,invoice.issued)
  } finally {await worker.terminate()}
})
