import {createLedger} from './ledger.js'

const labels = new Map([
  ['MUNICIPIO DE MANIZALES', 'Municipio'],
  ['INSTITUTO DE FINANCIAMIENTO PROMOCIÓN Y DESARROLLO DE MANIZALES - INFI-MANIZALES', 'INFI-Manizales'],
  ['DIRECCIÓN TERRITORIAL DE SALUD DE CALDAS', 'DTSC'],
  ['Respuesta y atención', 'Respuesta'],
  ['Evaluación técnica', 'Evaluación'],
  ['Reactivación económica', 'Reactivación'],
])

function summarize(rows, key = 'contracted') {
  const cents = rows.reduce((sum, row) => sum + Math.round(row[key] * 100), 0)
  return {
    amount: cents / 100,
    count: rows.length,
    rows: [...rows].sort((a, b) => b[key] - a[key]),
  }
}

function groupBy(rows, field) {
  const groups = new Map()
  for (const row of rows) {
    const name = row[field]
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push(row)
  }
  return Array.from(groups, ([name, members]) => ({
    name, label: labels.get(name) ?? name, ...summarize(members),
  })).sort((a, b) => b.amount - a.amount)
}

export function landingData(contracts, invoices, meta) {
  const ledger = createLedger(contracts, invoices, meta)
  // Un contrato puede aparecer en varias etapas. Los montos no se suman entre ellas.
  const stages = [
    ['contracted', 'Contratado'], ['billed', 'Facturado'], ['paid', 'Pagado'],
  ].map(([key, label]) => {
    const stage = summarize(ledger.contracts.filter(row => row[key] > 0), key)
    const positive = meta.totals[key].positive
    if (Math.round(ledger.totals[key] * 100) !== Math.round(stage.amount * 100) ||
        (positive != null && stage.count !== positive)) {
      throw Error('El corte de SECOP II no concuerda con la etapa ' + label)
    }
    return {key, label, ...stage}
  })

  // Cada vínculo agrupa contratos completos, aunque mencionen varios lugares.
  const entities = groupBy(ledger.contracts, 'entity')
  const categories = groupBy(ledger.contracts, 'category')
  const flows = []
  entities.forEach((entity, source) => {
    categories.forEach(({name}, target) => {
      const rows = entity.rows.filter(row => row.category === name)
      if (rows.length) flows.push({source, target, ...summarize(rows)})
    })
  })
  return {ledger, stages, entities, categories, flows}
}
