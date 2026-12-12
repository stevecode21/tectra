// CSV local en UTF-8, sin evaluar fórmulas ni interpretar separadores de miles.
const columns = ['tipo', 'nombre', 'valor', 'fuente', 'referencia']
const aliases = { motivo: 'fuente', corte: 'referencia' }

function parseCsv(text) {
  if (typeof text !== 'string' || !text.trim()) throw Error('El archivo está vacío.')
  const csv = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n'
  const delimiter = csv.split('\n', 1)[0].includes(';') ? ';' : ','
  const rows = []
  let row = [], value = '', quoted = false, closed = false
  for (let i = 0; i < csv.length; i++) {
    const char = csv[i]
    if (quoted) {
      if (char !== '"') value += char
      else if (csv[i + 1] === '"') { value += '"'; i++ }
      else { quoted = false; closed = true }
    } else if (char === delimiter || char === '\n') {
      row.push(value.trim().normalize('NFC'))
      value = ''
      closed = false
      if (char === '\n') {
        if (row.length > 1 || row[0]) rows.push(row)
        row = []
      }
    } else if (char === '"' && !closed && !value.trim()) {
      quoted = true
      value = ''
    } else if (char === '"' || (closed && !/\s/.test(char))) {
      throw Error('Hay comillas mal ubicadas en el CSV.')
    } else value += char
  }
  if (quoted) throw Error('Falta cerrar una comilla en el CSV.')
  const header = (rows.shift() ?? []).map(v => v.toLowerCase()).map(v => aliases[v] ?? v)
  if (header.length !== columns.length || !columns.every(key => header.includes(key))) {
    throw Error('Usa el encabezado de la plantilla: ' + columns.join(';'))
  }
  return rows.map((fields, i) => {
    if (fields.length !== columns.length || fields.some(value => !value)) {
      throw Error('Completa las cinco columnas del registro ' + (i + 2) + '.')
    }
    return columns.map(key => fields[header.indexOf(key)])
  })
}

function assignedByCategory(contracts) {
  const result = new Map(), seen = new Set()
  for (const {id, category, contracted} of contracts) {
    if (id && seen.has(id)) throw Error('El conjunto contiene un contrato repetido.')
    if (id) seen.add(id)
    const assigned = (result.get(category) ?? 0) + contracted
    if (!category || !Number.isSafeInteger(contracted) || contracted < 0 || !Number.isSafeInteger(assigned)) {
      throw Error('No se puede calcular el cupo con un rubro o importe contractual incompleto.')
    }
    result.set(category, assigned)
  }
  if (!result.size) throw Error('No hay contratos para identificar los rubros.')
  return result
}

export function planTemplate(contracts) {
  const categories = [...assignedByCategory(contracts).keys()]
  const lines = [columns.join(';'), 'aporte;;;;', ...categories.map(name =>
    'tope;"' + name.replaceAll('"', '""') + '";;;'
  )]
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}

export function parsePlan(text, contracts, {includeContributions=false}={}) {
  const assigned = assignedByCategory(contracts)
  const actors = new Set(), limits = new Map(), sources = new Set(), contributions = []
  let total = 0
  for (const [type, name, value, source, reference] of parseCsv(text)) {
    const number = Number(value)
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(number)) {
      throw Error('Usa un entero no negativo sin puntos, comas ni signos para ' + name + '.')
    }
    if (type.toLowerCase() === 'aporte') {
      const actor = name.toLowerCase().replace(/\s+/g, ' ')
      if (actors.has(actor)) throw Error('Consolida el aporte de ' + name + ' en una sola fila.')
      actors.add(actor)
      if (includeContributions) contributions.push({name,amount:number})
      total += number
      if (!Number.isSafeInteger(total)) throw Error('La suma de aportes supera el límite de precisión.')
    } else if (type.toLowerCase() === 'tope') {
      if (!assigned.has(name)) throw Error('Rubro desconocido. Usa el nombre de la plantilla para ' + name + '.')
      if (limits.has(name)) throw Error('El rubro ' + name + ' aparece dos veces.')
      if (number > 100) throw Error('El porcentaje de ' + name + ' debe estar entre 0 y 100.')
      limits.set(name, number)
    } else throw Error('El tipo debe ser aporte o tope.')
    sources.add(source + ' · ' + reference)
  }
  if (!actors.size) throw Error('Incluye al menos un aporte documentado.')
  for (const name of assigned.keys()) {
    if (!limits.has(name)) throw Error('Falta el tope de ' + name + '.')
  }
  if ([...limits.values()].reduce((s, x) => s + x, 0) !== 100) {
    throw Error('Los porcentajes de los rubros deben sumar 100 %.')
  }

  // Restos mayores. El orden de rubros del conjunto resuelve empates independientemente del CSV.
  const parts = [...assigned].map(([category, amount]) => {
    const percent = limits.get(category)
    const numerator = BigInt(total) * BigInt(percent)
    return {category, percent, assigned: amount, limit: Number(numerator / 100n), rest: Number(numerator % 100n)}
  })
  const spare = total - parts.reduce((s, row) => s + row.limit, 0)
  const ranked = [...parts].sort((a, b) => b.rest - a.rest)
  for (let i = 0; i < spare; i++) ranked[i].limit++
  const rows = parts.map(({category, percent, limit, assigned}) => ({
    category, percent, limit, assigned,
    available: Math.max(0, limit - assigned), excess: Math.max(0, assigned - limit)
  }))
  const plan = {total, rows, sources: [...sources]}
  if (includeContributions) plan.contributions = contributions
  return plan
}
