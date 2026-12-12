import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {landingData} from './landing-data.js'

const load = name => JSON.parse(readFileSync(new URL('./public/data/' + name + '.json', import.meta.url), 'utf8'))
const contracts = load('secop')
const invoices = load('plan-pagos')
const meta = load('manifiesto')
const ids = rows => rows.map(row => row.id).sort()
const total = (rows, key) => rows.reduce((sum, row) => sum + Math.round(row[key] * 100), 0) / 100
const descending = (rows, key) => rows.every((row, i) => !i || rows[i-1][key] >= row[key])
const {ledger, stages, entities, categories, flows} = landingData(contracts, invoices, meta)

test('Cada etapa cuenta contratos con importe positivo y conserva las filas de origen', () => {
  assert.deepEqual(stages.map(s => s.key), ['contracted', 'billed', 'paid'])
  for (const {key, label, amount, count, rows} of stages) {
    assert.ok(label)
    assert.equal(amount, meta.totals[key].sum)
    assert.equal(count, meta.totals[key].positive)
    assert.equal(count, rows.length)
    assert.deepEqual(ids(rows), ids(contracts.filter(row => row[key] > 0)))
    assert.ok(rows.every(row => ledger.byId.get(row.id) === row))
    assert.ok(descending(rows, key))
  }
})

test('Las agrupaciones y los flujos cuentan cada contrato una sola vez, con independencia del número de sitios y facturas', () => {
  for (const groups of [entities, categories, flows]) {
    assert.deepEqual(ids(groups.flatMap(group => group.rows)), ids(contracts))
    assert.equal(total(groups, 'amount'), ledger.totals.contracted)
    for (const {amount, count, rows} of groups) {
      assert.equal(amount, total(rows, 'contracted'))
      assert.ok(count && count === rows.length)
      assert.ok(descending(rows, 'contracted'))
    }
  }
  for (const [groups, end] of [[entities, 'source'], [categories, 'target']]) {
    assert.ok(descending(groups, 'amount'))
    groups.forEach((group, index) => {
      assert.ok(group.name && group.label)
      const links = flows.filter(flow => flow[end] === index)
      assert.deepEqual(ids(links.flatMap(link => link.rows)), ids(group.rows))
      assert.equal(total(links, 'amount'), group.amount)
    })
  }
  assert.equal(new Set(flows.map(f => f.source + '/' + f.target)).size, flows.length)
  for (const {source, target, rows} of flows) {
    assert.ok(rows.every(c => c.entity === entities[source].name && c.category === categories[target].name))
  }
})

test('Corte del 12 de diciembre de 2026', {
  skip: meta.through !== '2026-12-12' || meta.paymentSource.sourceUpdated !== '2026-12-11T22:18:36.000Z',
}, () => {
  assert.deepEqual(stages.map(s => [s.count, s.amount]), [
    [83, 15_015_117_165], [25, 337_908_290], [13, 163_008_290],
  ])
  assert.deepEqual([entities.length, categories.length, flows.length], [3, 5, 9])
})

test('El adaptador no reordena el corte ni admite denominadores inconsistentes', () => {
  const input = [contracts, invoices, meta]
  const original = structuredClone(input)
  landingData(...input)
  assert.deepEqual(input, original)
  const inconsistent = structuredClone(meta)
  inconsistent.totals.paid.positive++
  assert.throws(() => landingData(contracts, invoices, inconsistent), /Pagado/)
})
