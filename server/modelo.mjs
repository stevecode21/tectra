import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { access, constants, mkdir, readFile, rename, unlink } from 'node:fs/promises'
import { release } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// El texto solo viaja por stdin. No se interpola en argumentos, rutas o registros.
function ejecutar(path, args, input, timeout) {
  return new Promise((resolve, reject) => {
    const proc = execFile(path, args, {timeout, killSignal:'SIGKILL', maxBuffer:64*1024},
      (error, stdout) => error ? reject(error) : resolve(stdout))
    proc.stdin.on('error', () => {}) // El modelo podría estar desactivado y salir antes de leer.
    proc.stdin.end(input)
  })
}

async function compilar() {
  const source = fileURLToPath(new URL('./lectura.swift', import.meta.url))
  const dir = fileURLToPath(new URL('../.tmp/swift/', import.meta.url))
  await mkdir(dir, {recursive:true, mode:0o700})
  const hash = createHash('sha256').update(await readFile(source)).digest('hex').slice(0,20)
  const bin = join(dir, 'lectura-' + hash)
  try { await access(bin, constants.X_OK); return bin } catch {}
  const temp = bin + '-' + randomUUID()
  try {
    await ejecutar('/usr/bin/swiftc', ['-parse-as-library', '-module-cache-path', dir, source, '-o', temp], '', 25_000)
    await rename(temp, bin)
    return bin
  } finally {
    await unlink(temp).catch(() => {})
  }
}

const plano = s => s.normalize('NFC').replace(/\s+/g,' ').trim()
const palabra = c => c && /[\p{L}\p{N}_]/u.test(c)

// Solo aceptar una cita literal completa. Nunca reparar identificadores por similitud.
function cita(text, value) {
  if (typeof value !== 'string' || value.length > 220 || /[\x00-\x08\x0e-\x1f<>]/.test(value)) return
  const v = plano(value)
  if (!v || /^(?:null|none|n\/?a|ninguno|desconocid[oa]|no aplica|no consta|no disponible)$/i.test(v)) return
  const i = text.indexOf(v)
  if (i < 0 || palabra(text[i-1]) || palabra(text[i+v.length])) return
  return {v, before:text.slice(Math.max(0, i-100),i), after:text.slice(i+v.length,i+v.length+12)}
}

function fecha(s) {
  const value = s.replace(/^(\d\d)[/-](\d\d)[/-](\d{4})$/, '$3-$2-$1').replaceAll('/','-')
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return
  const d = new Date(value + 'T00:00:00Z')
  if (Number.isFinite(+d) && d.toISOString().slice(0,10)===value) return value
}

function pesos({v,before,after}) {
  if (!/(?:\btotal(?:\s+(?:a pagar|neto|factura|de la factura|general))?|\b(?:importe|valor|saldo|neto|monto) a pagar)\s*:?\s*(?:COP\s*)?\$?\s*$/i.test(before)) return
  if (/^[.,]\d/.test(after) || /^\s*(?:USD|EUR)\b/i.test(after)) return
  let s = v.replace(/^(?:COP\s*)?\$?\s*/i,'').replace(/\s*(COP|pesos)$/i,'')
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s=s.replaceAll('.','')
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s=s.replaceAll(',','')
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(s)) return
  const amount = Number(s.replace(',','.'))
  if (Number.isSafeInteger(amount) || amount < Number.MAX_SAFE_INTEGER/100) return amount
}

function rol(before) {
  const labels = before.match(/\b(?:proveedor|contratista|emisor|vendedor|facturado por|expedida por|cliente|entidad|adquirente|contratante|comprador|facturado a|señores|recibe|recibo|recibid[oa]|recibí|recibió|receptor)(?!\p{L})/giu)
  const last = labels?.at(-1)
  if (!last) return /raz[oó]n social\s*:?\s*$/iu.test(before) ? 'vendor' : null
  if (/^rec/i.test(last)) return 'receiver'
  return /^(?:proveedor|contratista|emisor|vendedor|facturado por|expedida por)$/i.test(last) ? 'vendor' : 'entity'
}

export function fundamentar(text, propuesta) {
  const doc = plano(text)
  const out = {}
  for (const field of ['number','contract','vendor','entity','receiver','nit','date','amount']) {
    const fragment = cita(doc, propuesta?.[field])
    if (!fragment) continue
    const {v,before,after} = fragment
    if (['vendor','entity','receiver'].includes(field)) {
      if (rol(before)===field && /\p{L}{2,}/u.test(v)) out[field] = v
    } else if (field === 'date') {
      const value = fecha(v)
      if (value && /(?:fecha|emisi[oó]n|expedici[oó]n|entrega|recibido|expedida el|emitida el)\s*:?\s*$/i.test(before)) out.date = value
    } else if (field === 'amount') {
      const value = pesos(fragment)
      if (value != null && !/\b(?:USD|EUR)\b/i.test(doc)) out.amount = value
    } else if (field === 'nit') {
      if (rol(before)==='vendor' && /\bn\.?i\.?t\.?(?: del proveedor)?\s*:?\s*$/i.test(before) &&
        /^(?:\d{8,10}|\d{2,3}(?:\.\d{3}){2})(?:-\d)?$/.test(v) && !/^-\d/.test(after)) out.nit = v
    } else {
      const label = field === 'number' ? /\bfactura(?: electr[oó]nica)?(?: de venta)?$/i : /\bcontrato(?: SECOP(?: II)?)?$/i
      const prefix = before.replace(/(?:\s+(?:n[o°º]\.?|nro\.?|n[uú]mero|id))?\s*[:#-]?\s*$/i,'')
      if (label.test(prefix) && /^[\w./-]{1,70}$/.test(v) && /\d/.test(v) &&
          !/[\w][./-]$/.test(before) && !/^[./-]\w/.test(after)) out[field] = v
    }
  }
  if (out.vendor && out.vendor===out.entity) { delete out.vendor; delete out.entity }
  // Un hash fiscal no se genera. Copiar únicamente un CUFE rotulado y completo.
  const hashes = new Set([...doc.matchAll(/\bCUFE(?:\s*-\s*SHA384)?\s*[:#]?\s*([a-f0-9]{96})\b/gi)].map(m=>m[1]))
  if (hashes.size === 1) out.cufe = [...hashes][0]
  return out
}

let binario
export async function extraerLocal(text) {
  if (process.platform!=='darwin' || process.arch!=='arm64' || parseInt(release(),10)<25 ||
      typeof text!=='string' || !text.trim()) return {}
  try {
    binario ??= compilar()
    const path = await binario
    // Conservar encabezado y totales cuando el documento excede la ventana del modelo.
    const doc = text.length<=6000 ? text : text.slice(0,3400)+'\n[…]\n'+text.slice(-2500)
    const input = doc.replace(/\b[a-f0-9]{96}\b/gi,'[huella fiscal]')
    const result = await ejecutar(path, [], input, 18_000)
    return result ? fundamentar(doc, JSON.parse(result)) : {}
  } catch {
    binario = undefined
    return {}
  }
}
