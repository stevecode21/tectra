import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'

// Tesseract pide literalmente /spa.traineddata.gz y ejecuta scripts
// clásicos. Sirve los mismos bytes sin hashes en desarrollo y producción.
const require = createRequire(import.meta.url)
const resources = new Map([
  ['ocr/worker.min.js', 'tesseract.js/dist/worker.min.js'],
  ['ocr/tesseract-core-lstm.wasm.js', 'tesseract.js-core/tesseract-core-lstm.wasm.js'],
  ['ocr/spa.traineddata.gz', '@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz'],
  ['ocr/LICENSE.txt', 'tesseract.js-core/LICENSE'],
  ['ocr/worker.min.js.LICENSE.txt', 'tesseract.js/dist/worker.min.js.LICENSE.txt']
].map(([name, file]) => [name, require.resolve(file)]))

export function intakeAssets() {
  return {
    name: 'tectra-ocr-local',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url.split('?')[0].slice(1)
        if (!resources.has(name) || !['GET','HEAD'].includes(req.method)) return next()
        res.setHeader('Content-Type', name.endsWith('.gz') ? 'application/octet-stream'
          : name.endsWith('.js') ? 'application/javascript' : 'text/plain')
        res.setHeader('Cache-Control', 'private, max-age=3600')
        res.end(readFileSync(resources.get(name)))
      })
    },
    generateBundle() {
      for (const [fileName, file] of resources) {
        this.emitFile({type:'asset', fileName, source:readFileSync(file)})
      }
    }
  }
}
