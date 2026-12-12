import { test } from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parsePlan, planTemplate} from './plan.js'

const contracts = JSON.parse(readFileSync(new URL('./public/data/secop.json', import.meta.url), 'utf8'))
const categories = [...new Set(contracts.map(r => r.category))]
const assigned = contracts.reduce((n, r) => n + r.contracted, 0)
const fields = 'tipo;nombre;valor;fuente;referencia'
const contribution = 'aporte;Actor A;100;Acta;A'
const caps = categories.map(name => 'tope;' + name + ';20;Acta;A')
const sample = [fields, contribution, ...caps].join('\n')

test('La plantilla no contiene importes y usa únicamente los rubros del recorte', () => {
  const template = planTemplate(contracts)
  assert.deepEqual(template.trim().split('\r\n'), [fields, 'aporte;;;;', ...categories.map(c => 'tope;"'+c+'";;;')])
  assert.throws(() => parsePlan(template, contracts), /cinco columnas/)
})

test('Se separan los aportes del valor contratado, sin sumar facturas, pagos ni sedes', () => {
  const plan = parsePlan(sample, contracts)
  assert.equal(plan.total, 100)
  assert.equal(plan.rows.reduce((n, r) => n + r.assigned, 0), assigned)
  for (const row of plan.rows) {
    const expected = contracts.filter(r => r.category === row.category).reduce((n, r) => n + r.contracted, 0)
    assert.equal(row.assigned, expected)
    assert.equal(row.limit, 20)
    assert.equal(row.available, 0)
    assert.equal(row.excess, expected - row.limit)
  }
})

test('Admite dos actores, comas, comillas dobles, saltos dentro de una celda y encabezados alternativos', () => {
  const csv = ['\uFEFFtipo,nombre,valor,motivo,corte','aporte,"A, B",101,"Aporte ""local""",C1',
    'aporte,C,50,"Aporte\nregional",C2',...caps.map(s=>s.replaceAll(';',','))].join('\r\n')
  const result = parsePlan(csv, contracts)
  assert.equal(result.total, 151)
  assert.deepEqual(result.sources, ['Aporte "local" · C1', 'Aporte\nregional · C2', 'Acta · A'])
  assert.equal(result.rows.reduce((n,r)=>n+r.limit,0),151)
})

test('El recorte deja el exceso explícito sin alterar las asignaciones ni los demás saldos', () => {
  const before = parsePlan(sample.replace(';100;', ';50000000000;'), contracts)
  const after = parsePlan(sample.replace(';100;', ';30000000000;'), contracts)
  const works = plan => plan.rows.find(r=>r.category==='Obras y escombros')
  assert.ok(works(before).available > 0)
  assert.equal(works(after).available,0)
  assert.ok(works(after).excess > 0)
  assert.equal(works(before).assigned, works(after).assigned)
  assert.ok(after.rows.some(r=>r.available>0))
  assert.equal(parsePlan(sample.replace(';100;', ';0;'), contracts).rows.reduce((s,r)=>s+r.excess,0), assigned)
})

test('Los restos indivisibles se reparten sin perder pesos ni depender del orden del CSV', () => {
  const total = Number.MAX_SAFE_INTEGER
  const one = parsePlan(sample.replace(';100;', ';'+total+';'), contracts)
  const two = parsePlan([fields, ...caps.slice().reverse(),contribution.replace(';100;', ';'+total+';')].join('\n'),contracts)
  assert.deepEqual(one.rows, two.rows)
  assert.equal(one.rows.reduce((n,r)=>n+BigInt(r.limit),0n),BigInt(total))
})

test('Rechaza filas incompletas, errores de formato y duplicados sin alterar los contratos', () => {
  const copy = structuredClone(contracts)
  for (const csv of [
    '', fields, sample.replace('Acta;A','Acta;'), sample.replace('Acta;A',';A'),
    sample.replace('tipo','total'), sample.replace('aporte','ingreso'),
    sample.replace('Actor A','"Actor A'), sample.replace('Actor A','"Actor"x'),
    sample+'\naporte;actor a;50;Fuente;B', sample+'\n'+caps[0], sample.replace(categories[0],'Otra cosa'),
    sample.replace(caps[2],''),sample.replace('20;', '21;'),sample.replace('20;','101;'),
    sample.replace(';100;', ';1.000;'), sample.replace(';100;', ';-1;'), sample.replace(';100;', ';=1+2;'),
    sample.replace(';100;', ';'+Number.MAX_SAFE_INTEGER+';')+'\naporte;B;1;Acta;B'
  ]) assert.throws(() => parsePlan(csv,contracts))
  assert.throws(() => parsePlan(sample,contracts.concat(contracts[0])),/repetido/)
  assert.throws(() => parsePlan(sample,[{...contracts[0],contracted:null}]),/incompleto/)
  assert.deepEqual(contracts, copy)
})
