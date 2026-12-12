import test from 'node:test'
import assert from 'node:assert/strict'
import {readDocument,parseInvoiceText} from './read-document.js'

const json=data=>readDocument(new File([JSON.stringify(data)],'factura.JSON'))
test('JSON devuelve el contrato textual y la fecha de expedición, sin perder ceros iniciales',async()=>{
  assert.deepEqual(await json({factura:{numero:'000232',cufe:'A12B9',total:'$1.280.021,32',fecha:'11/08/2026'},contrato:'CO1.PCCNTR.456'}),
    {number:'000232',cufe:'A12B9',contract:'CO1.PCCNTR.456',amount:1280021.32,date:'2026-08-11',format:'JSON'})
})
test('JSON reconoce únicamente los valores presentes y omite datos personales y fechas imposibles',async()=>{
  assert.deepEqual(await json({invoice:'FE-45',amount:1789.3,currency:'COP',email:'omitido',fecha:'2026-02-29'}),
    {number:'FE-45',cufe:null,contract:null,amount:1789.3,date:null,format:'JSON'})
})
test('Se rechazan facturas vacías, mal formadas, con DTD, de tamaño excesivo o en otras divisas',async()=>{
  await assert.rejects(json({amount:34,currency:'USD'}),/pesos colombianos/)
  await assert.rejects(json([]),/una sola/)
  await assert.rejects(json({}),/No se identificaron/)
  await assert.rejects(readDocument(new File(['{'],'test.json')),/formato/)
  await assert.rejects(readDocument(new File(['<!DOCTYPE test>'],'test.xml')),/DTD/)
  await assert.rejects(readDocument({size:10*1024**2+1}),/10 MB/)
  await assert.rejects(readDocument(new File([],'test.xml')),/no vacía/)
  await assert.rejects(readDocument(new File(['x'],'test.txt')),/XML UBL/)
})
test('Texto PDF de Colombia reconoce monto y campos rotulados sin confundir la fecha de vencimiento',()=>{
  const result=parseInvoiceText('Factura electrónica de venta N° FE-204\nFecha de emisión: 2026-09-30\nFecha de vencimiento: 2026-10-10\nSubtotal $1.500,00\nIVA $285\nCUFE: ABCDEF12345\nContrato No. CO1.PCCNTR.5523\nTOTAL A PAGAR: $ 1.785,00 COP')
  assert.deepEqual(result,{format:'PDF',number:'FE-204',amount:1785,cufe:'ABCDEF12345',contract:'CO1.PCCNTR.5523',date:'2026-09-30'})
})
test('Un subtotal, orden de compra, fecha de vencimiento y texto escaneado no generan campos inventados',()=>{
  assert.throws(()=>parseInvoiceText('Subtotal: $312.000\nOrden de compra OC-21\nFecha de vencimiento: 12/10/2026'),/No se identificaron/)
  assert.throws(()=>parseInvoiceText(''),/No se identificaron/)
  assert.throws(()=>parseInvoiceText('Moneda: USD\nTotal: $ 8,200.00'),/pesos colombianos/)
})
test('Los identificadores y montos contradictorios no se autocompletan',async()=>{
  const result=parseInvoiceText('Factura FE-21\nTotal: 2500\nTotal: 3500\nCUFE: 8F0F1123\nCUFE: 8F0F1123\nContrato: CO1.PCCNTR.21\nContrato: CO1.PCCNTR.20')
  assert.deepEqual(result,{format:'PDF',number:'FE-21',cufe:'8F0F1123',amount:null,contract:null,date:null})
  assert.equal((await json({invoice:'FE-23',amount:2500,total:2560})).amount,null)
})
