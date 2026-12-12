import {randomBytes} from 'node:crypto'
import {manageUser, privateDir} from './auth.mjs'

async function passwordFromStream() {
  if (process.stdin.isTTY) throw Error('Usa una tubería para --stdin o deja que Tectra genere una contraseña.')
  process.stdin.setEncoding('utf8')
  let raw = ''
  for await (const chunk of process.stdin) {
    raw += chunk
    if (raw.length > 514) throw Error('La contraseña supera la longitud permitida.')
  }
  const password = raw.replace(/\r?\n$/, '')
  if (/[\r\n]/.test(password)) throw Error('Envía la contraseña en una sola línea.')
  return password
}

async function main() {
  const [email, command, option, ...rest] = process.argv.slice(2)
  const fromStream = option === '--stdin'
  const revoke = command === '--revocar'
  if (!email || !command || rest.length || (option && (!fromStream || revoke))) {
    throw Error('Uso\n  node server/usuarios.mjs correo municipio|infi|dtsc [--stdin]\n' +
      '  node server/usuarios.mjs correo --rotar [--stdin]\n  node server/usuarios.mjs correo --revocar')
  }
  const password = revoke ? undefined : fromStream ? await passwordFromStream() : randomBytes(24).toString('base64url')
  await manageUser(privateDir(), email, command, password)
  if (revoke) console.error('Cuenta revocada.')
  else {
    console.error(command === '--rotar' ? 'Contraseña actualizada.' : 'Cuenta creada.')
    // stdout se puede redirigir a un gestor de secretos. Nunca imprimir una contraseña recibida.
    if (!fromStream) console.log(password)
  }
}

main().catch(error => {
  console.error(error.code ? 'No se pudo modificar el directorio privado de Tectra.' : error.message)
  process.exitCode = 1
})
