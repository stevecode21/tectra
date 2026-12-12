import {test} from 'node:test'
import assert from 'node:assert/strict'
import {paymentTone,reviewTone,capacityTone} from './signals.js'

test('Un cobro solo figura en verde cuando SECOP II reporta el pago',()=>{
  assert.equal(paymentTone({state:'Pagado'}),'good')
  assert.equal(paymentTone({state:'Aprobado'}),'warn')
  assert.equal(paymentTone({state:'Enviado Por Proveedor'}),'')
  assert.equal(paymentTone(null),'')
})

test('Una alerta pendiente de aclaración conserva el ámbar incluso después del cierre',()=>{
  assert.equal(reviewTone({issues:['Revisar fecha'],reviewed:true}),'warn')
  assert.equal(reviewTone({issues:[],reviewed:false}),'warn')
  assert.equal(reviewTone({issues:[],reviewed:true}),'good')
  assert.equal(reviewTone({issues:[],linkedTo:'doc'}),'good')
})

test('La disponibilidad se señala solo si hay una cifra, con el tope exacto bloqueado',()=>{
  assert.equal(capacityTone({}),'')
  assert.equal(capacityTone({available:0,excess:0}),'bad')
  assert.equal(capacityTone({available:0,excess:1}),'bad')
  assert.equal(capacityTone({available:1,excess:0}),'good')
})
