import {defineConfig} from 'vite'
import {intakeAssets} from './intake-assets.mjs'
import {createInbox} from './server/inbox.mjs'
import {extraerLocal} from './server/modelo.mjs'

function attachInbox(server){
  const api=createInbox({model:extraerLocal})
  server.middlewares.use(api)
  server.httpServer?.once('close',api.close)
}

export default defineConfig({
  plugins:[intakeAssets(),{name:'tectra-privado',configureServer:attachInbox,configurePreviewServer:attachInbox}],
  server: {fs:{deny:['.env','.env.*','*.{crt,pem,sqlite}','**/.git/**','**/.tmp/**','**/server/**']}},
  build: {
    rollupOptions: {
      input: {inicio:'index.html', visor:'visor.html',datos:'datos.html',funcionarios:'funcionarios.html'},
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) return 'three'
        }
      }
    }
  }
})
