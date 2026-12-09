import { config } from '@broto/config'
import { criaApp } from './app'

const c = config()
const servidor = Bun.serve({ port: c.PORT, fetch: criaApp(c).fetch })
console.log(`broto.chat em http://localhost:${servidor.port}`)
