import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync, readdirSync, readFileSync, rmSync, statSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createAuth, manageUser} from './auth.mjs'

const email = 'prueba@tectra.invalid'
const password = 'contraseña de prueba local'
const login = {email, password}
function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'tectra-usuarios-'))
  t.after(() => rmSync(dir, {recursive: true, force: true}))
  return dir
}

function send(auth, method, body, cookie, path = '/api/session') {
  const req = {method, headers: {cookie}, socket: {remoteAddress: '127.0.0.1', encrypted: true}}
  const res = {headers: {}, setHeader(name, value) {this.headers[name] = value}, end(json) {this.data = JSON.parse(json)}}
  return auth.handle(req, res, path, body).then(handled => ({
    handled, code: res.statusCode, headers: res.headers, data: res.data, cookie: res.headers['Set-Cookie']?.split(';')[0],
  }))
}

test('Sesión anónima, inicio sin suplantar entidad y cierre en el servidor', async t => {
  const dir = workspace(t)
  const auth = createAuth({dir})
  const anon = await send(auth, 'GET')
  assert.deepEqual(anon.data, {user: null})
  assert.equal(anon.headers['Cache-Control'], 'no-store')
  assert.equal((await send(auth, 'POST', login, '', '/api/other')).handled, false)
  assert.equal((await send(auth, 'PUT')).code, 405)
  assert.equal((await send(auth, 'POST', login)).code, 401)
  await manageUser(dir, email, 'municipio', password)
  const profile = {email, entity: 'municipio'}
  const result = await send(auth, 'POST', {...login, email: email.toUpperCase(), entity: 'infi'})
  assert.deepEqual(result.data, {user: profile})
  const cookie = result.headers['Set-Cookie']
  for (const flag of ['HttpOnly', 'SameSite=Strict', 'Path=/api', 'Max-Age=28800', 'Secure']) assert.ok(cookie.includes(flag))
  assert.deepEqual(auth.user({headers: {cookie: 'otra=uno; ' + result.cookie}}), profile)
  assert.equal(auth.user({headers: {cookie: result.cookie + '; ' + result.cookie}}), null)
  assert.equal((await send(createAuth({dir}), 'GET', null, result.cookie)).data.user, null)
  const replaced = await send(auth, 'POST', login, result.cookie)
  assert.notEqual(replaced.cookie, result.cookie)
  assert.equal((await send(auth, 'GET', null, result.cookie)).data.user, null)
  const logout = await send(auth, 'DELETE', {}, replaced.cookie)
  assert.match(logout.headers['Set-Cookie'], /Max-Age=0/)
  assert.equal((await send(auth, 'GET', null, replaced.cookie)).data.user, null)
})

test('Rotación, revocación y vencimiento invalidan sesiones ya emitidas', async t => {
  const dir = workspace(t)
  let time = 0
  const auth = createAuth({dir, now: () => time})
  await manageUser(dir, email, 'infi', password)
  const a = await send(auth, 'POST', login)
  assert.equal(a.data.user.entity, 'infi')
  time += 8 * 60 * 60 * 1000
  assert.equal((await send(auth, 'GET', null, a.cookie)).data.user, null)
  const b = await send(auth, 'POST', login)
  const newPassword = password + '2'
  await manageUser(dir, email, '--rotar', newPassword)
  assert.equal((await send(auth, 'GET', null, b.cookie)).data.user, null)
  assert.equal((await send(auth, 'POST', login)).code, 401)
  const c = await send(auth, 'POST', {email, password: newPassword})
  assert.equal(c.data.user.entity, 'infi')
  await manageUser(dir, email, '--revocar')
  assert.equal((await send(auth, 'GET', null, c.cookie)).data.user, null)
  assert.equal((await send(auth, 'POST', {email, password: newPassword})).code, 401)
})

test('La CLI guarda solo sal y hash, evita reemplazar usuarios y no imprime claves recibidas', t => {
  const dir = workspace(t)
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('usuarios.mjs', import.meta.url)), email, ...args],
    {encoding: 'utf8', input: password + '\n', env: {...process.env, TECTRA_DIR: dir}})
  const create = run('dtsc', '--stdin')
  assert.equal(create.status, 0)
  assert.equal(create.stdout, '')
  assert.ok(!create.stderr.includes(password))
  const users = join(dir, 'usuarios')
  const path = join(users, readdirSync(users)[0])
  const record = readFileSync(path, 'utf8')
  assert.equal(statSync(path).mode & 0o777, 0o600)
  assert.equal(statSync(users).mode & 0o777, 0o700)
  assert.ok(!record.includes(password))
  assert.equal(JSON.parse(record).entity, 'dtsc')
  assert.equal(run('municipio').status, 1)
  const rotate = run('--rotar')
  assert.match(rotate.stdout, /^[a-zA-Z0-9_-]{32}\n$/)
  assert.ok(!readFileSync(path, 'utf8').includes(rotate.stdout.trim()))
  assert.equal(run('--revocar').status, 0)
  assert.equal(readdirSync(users).length, 0)
  assert.equal(run('admin').status, 1)
})

test('Límite de intentos y validación de entrada antes de derivar claves', async t => {
  const dir = workspace(t)
  let time = 0
  const auth = createAuth({dir, now: () => time})
  await assert.rejects(manageUser(dir, email, 'municipio', 'corta'))
  await assert.rejects(manageUser(dir, email, 'fuera', password))
  for (let n = 0; n < 5; n++) assert.equal((await send(auth, 'POST', {email, password: {}})).code, 400)
  const limit = await send(auth, 'POST', login)
  assert.equal(limit.code, 429)
  assert.equal(limit.headers['Retry-After'], '60')
  time += 60_000
  assert.equal((await send(auth, 'POST', login)).code, 401)
})
