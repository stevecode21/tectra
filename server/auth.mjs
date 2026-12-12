import {createHash, randomBytes, scrypt, timingSafeEqual} from 'node:crypto'
import {linkSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join, resolve} from 'node:path'
import {promisify} from 'node:util'

const derive = promisify(scrypt)
const entities = new Set(['municipio', 'infi', 'dtsc'])
const cookieName = 'tectra_session'
const lifetime = 8 * 60 * 60
const windowMs = 60_000

export function privateDir() {
  return resolve(process.env.TECTRA_DIR || join(homedir(), '.tectra'))
}

function canonicalEmail(value) {
  if (typeof value !== 'string' || value.length > 254) return ''
  const email = value.trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) ? email : ''
}

function userPath(dir, email) {
  const key = createHash('sha256').update(email).digest('hex')
  return join(dir, 'usuarios', key + '.json')
}

function account(dir, email) {
  if (!email) return null
  try {
    const row = JSON.parse(readFileSync(userPath(dir, email), 'utf8'))
    return row.email === email && entities.has(row.entity) &&
      /^[a-f0-9]{32}$/.test(row.salt) && /^[a-f0-9]{64}$/.test(row.hash) ? row : null
  } catch {
    // Un registro ausente o ilegible nunca concede acceso.
    return null
  }
}

function deriveKey(password, salt) {
  return derive(password, Buffer.from(salt, 'hex'), 32, {N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024})
}

// Operación exclusiva de la CLI. No hay una ruta de registro o de cambio de rol.
export async function manageUser(dir, address, command, password) {
  const email = canonicalEmail(address)
  if (!email) throw Error('Indica un correo válido.')
  const path = userPath(dir, email)
  const current = account(dir, email)
  if (command === '--revocar') {
    if (!current) throw Error('No hay una cuenta activa para ese correo.')
    unlinkSync(path)
    return
  }
  const rotate = command === '--rotar'
  if (rotate && !current) throw Error('No hay una cuenta activa para ese correo.')
  if (!rotate && current) throw Error('La cuenta ya existe. Usa --rotar para cambiar la contraseña.')
  const entity = rotate ? current.entity : command
  if (!entities.has(entity)) throw Error('La entidad debe ser municipio, infi o dtsc.')
  if (typeof password !== 'string' || password.trim().length < 14 || Buffer.byteLength(password) > 512) {
    throw Error('La contraseña debe tener al menos 14 caracteres y ocupar como máximo 512 bytes.')
  }
  const salt = randomBytes(16).toString('hex')
  const hash = (await deriveKey(password, salt)).toString('hex')
  mkdirSync(join(dir, 'usuarios'), {recursive: true, mode: 0o700})
  const temp = path + '.' + randomBytes(12).toString('hex')
  writeFileSync(temp, JSON.stringify({email, entity, salt, hash}), {mode: 0o600, flag: 'wx', flush: true})
  let moved = false
  try {
    if (rotate) {
      if (account(dir, email)?.salt !== current.salt) throw Error('La cuenta cambió durante la operación.')
      renameSync(temp, path)
      moved = true
    } else {
      // Publicación atómica sin sobrescribir otra alta simultánea.
      linkSync(temp, path)
    }
  } finally {
    if (!moved) unlinkSync(temp)
  }
}

function token(req) {
  const cookies = (req.headers.cookie || '').split(';').map(v => v.trim())
    .filter(v => v.startsWith(cookieName + '='))
  if (cookies.length !== 1) return null
  const value = cookies[0].slice(cookieName.length + 1)
  return /^[a-f0-9]{64}$/.test(value) ? value : null
}

function setToken(req, res, value) {
  const secure = req.socket?.encrypted ? '; Secure' : ''
  res.setHeader('Set-Cookie', cookieName + '=' + value + '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=' +
    (value ? lifetime : 0) + secure)
}

function reply(res, status, data) {
  res.statusCode = status
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(data))
  return true
}

export function createAuth({dir = privateDir(), now = Date.now} = {}) {
  const sessions = new Map()
  const attempts = new Map()
  const dummySalt = randomBytes(16).toString('hex')
  let running = 0

  function user(req) {
    const key = token(req)
    const session = sessions.get(key)
    if (!session) return null
    // La sal cambia en cada rotación. Consultar el archivo también detecta revocaciones sin reiniciar.
    const row = account(dir, session.email)
    if (session.expires <= now() || row?.salt !== session.salt) {
      sessions.delete(key)
      return null
    }
    return {email: row.email, entity: row.entity}
  }

  function limited(key, max) {
    let counter = attempts.get(key)
    if (!counter) {
      if (attempts.size >= 4096) return true
      counter = {count: 0, expires: now() + windowMs}
      attempts.set(key, counter)
    }
    counter.count++
    return counter.count > max
  }

  // El middleware de la aplicación valida Host, Origin y el límite del JSON antes de entrar.
  async function handle(req, res, path, body) {
    if (path !== '/api/session') return false
    if (req.method === 'GET') return reply(res, 200, {user: user(req)})
    if (req.method === 'DELETE') {
      sessions.delete(token(req))
      setToken(req, res, '')
      return reply(res, 200, {user: null})
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST, DELETE')
      return reply(res, 405, {error: 'Método no disponible.'})
    }

    const email = canonicalEmail(body?.email)
    const password = body?.password
    for (const cache of [attempts, sessions]) {
      for (const [key, row] of cache) if (row.expires <= now()) cache.delete(key)
    }
    const ip = req.socket?.remoteAddress || 'local'
    if (limited('ip:' + ip, 30) || limited('correo:' + email, 5) || running >= 3 || sessions.size >= 2048) {
      res.setHeader('Retry-After', '60')
      return reply(res, 429, {error: 'Demasiados intentos. Vuelve a intentar en un minuto.'})
    }
    if (!email || !password || typeof password !== 'string' || Buffer.byteLength(password) > 512) {
      return reply(res, 400, {error: 'Revisa el correo y la contraseña.'})
    }
    const row = account(dir, email)
    running++
    let hash
    try {
      // Ejecutar el mismo cálculo para las cuentas sin registrar.
      hash = await deriveKey(password, row?.salt ?? dummySalt)
    } finally {
      running--
    }
    if (!row || !timingSafeEqual(hash, Buffer.from(row.hash, 'hex')) || account(dir, email)?.salt !== row.salt) {
      return reply(res, 401, {error: 'Correo o contraseña incorrectos.'})
    }
    attempts.delete('correo:' + email)
    sessions.delete(token(req))
    const key = randomBytes(32).toString('hex')
    sessions.set(key, {email, salt: row.salt, expires: now() + lifetime * 1000})
    setToken(req, res, key)
    return reply(res, 200, {user: {email, entity: row.entity}})
  }
  return {handle, user}
}
