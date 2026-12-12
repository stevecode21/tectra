import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLedger} from '../ledger.js'
import {changeCase} from './operations.mjs'

const ledger=createLedger(...['secop','plan-pagos','manifiesto'].map(name=>
  JSON.parse(readFileSync(new URL('../public/data/'+name+'.json',import.meta.url),'utf8'))))
const invoice=ledger.invoices.find(f=>f.contract==='CO1.PCCNTR.9994955'&&f.copies>1)
const user={email:'revision@tectra.invalid',entity:'infi'}
const path='/api/cases'
const upload=(doc,kind='invoice')=>({
  name:'original.json',kind,content:Buffer.from(JSON.stringify(doc)).toString('base64')
})

test('El motor compartido vuelve a leer el original. Omite importes y decisiones enviados por el cliente',()=>{
  const rows=[]
  const body={...upload(invoice),fields:{amount:invoice.amount+100},method:'PDF',counted:true,issues:[]}
  const {row,file}=changeCase(rows,ledger,user,path,body)
  assert.deepEqual(rows,[row])
  assert.equal(row.counted,false)
  assert.equal(row.fields.amount,invoice.amount)
  assert.equal(row.files[0].method,'JSON')
  assert.equal(row.files[0].fields.amount,invoice.amount)
  assert.equal(row.files[0].bytes,undefined)
  assert.equal(file.bytes.toString('base64'),body.content)
  assert.equal(row.history[0].email,user.email)
  assert.ok(row.issues.length)
})

test('La validación rechaza lotes, moneda incompatible, rutas y tipos inválidos sin cambiar la copia',()=>{
  const rows=[]
  for(const [url,body,status] of [
    [path,upload([invoice,invoice]),422],
    [path,upload({...invoice,moneda:'USD'}),422],
    [path,upload(invoice,['invoice']),400],
    [path,{...upload(invoice),name:'original.pdf'},400],
    [path+'/extra',upload(invoice),404],
  ]){
    assert.throws(()=>changeCase(rows,ledger,user,url,body),{status})
    assert.deepEqual(rows,[])
  }
})

test('Vincular un recibido cambia ambos expedientes y el duplicado sigue apuntando al original',()=>{
  const rows=[]
  const receipt=upload({acta:{contract:invoice.contract,number:invoice.number,receiver:user.email}},'receipt')
  const original=changeCase(rows,ledger,user,path,receipt).row
  const bill=changeCase(rows,ledger,user,path,upload(invoice)).row
  const {row,source,file}=changeCase(rows,ledger,user,path+'/'+bill.id+'/link',{source:original.id})
  assert.deepEqual(rows,[row,source])
  assert.equal(source.linkedTo,row.id)
  assert.equal(file,undefined)
  assert.equal(row.files[1].id,source.files[0].id)
  assert.throws(()=>changeCase(rows,ledger,user,path,receipt),{status:409,caseId:original.id})
})
