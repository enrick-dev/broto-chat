import { chmodSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { descreveErro } from '@broto/tipos'
import { criaApp } from './app'
import { criaCifra, segredoMestre } from './cifra'
import { RegistroErros } from './observabilidade'

const c = config()

// `broto-servidor copia <arquivo>`: uma cópia consistente do banco (VACUUM INTO, o mesmo método do
// app de computador) com o servidor ligado ou não. É o que o timer noturno da VPS chama (#456).
if (process.argv[2] === 'copia') {
  const destino = process.argv[3]
  if (!destino) {
    console.error('uso: broto-servidor copia <arquivo.db>')
    process.exit(2)
  }
  // só leitura e sem migração: um binário mais novo não mexe no banco do servidor que está rodando
  try {
    Banco.copiaDe(join(c.DATA_DIR, 'broto.db'), destino)
  } catch (e) {
    console.error(`cópia falhou: ${e instanceof Error ? e.message : String(e)}`)
    process.exit(1)
  }
  console.log(`cópia pronta em ${destino}`)
  process.exit(0)
}

mkdirSync(c.DATA_DIR, { recursive: true, mode: 0o700 })
chmodSync(c.DATA_DIR, 0o700) // pasta que já existia com permissão ampla (#137)
const db = new Banco(join(c.DATA_DIR, 'broto.db'))
const cifra = await criaCifra(segredoMestre(c.DATA_DIR, c.BROTO_SECRET))
const erros = new RegistroErros()
const { app, motor, apps, maquinas, religaMaquinas } = criaApp({ config: c, db, cifra, erros })
// erro que escapou de tudo vai para o log. Promessa rejeitada não derruba o servidor e fica
// no registro sem workspace, fora do relatório de qualquer dono (#537). Exceção síncrona
// derruba como antes, porque o estado pode estar quebrado.
process.on('uncaughtException', (e) => {
  console.error('erro não tratado, encerrando:', descreveErro(e))
  process.exit(1)
})
process.on('unhandledRejection', (e) => {
  erros.registra('servidor', e, 'promessa')
  console.error('promessa rejeitada sem tratamento:', descreveErro(e))
})
motor.inicia(c.AGENDADOR_MS)

// as máquinas e quem assiste uma tela chegam por WebSocket; o resto é a API
const servidor = Bun.serve({
  port: c.PORT,
  hostname: c.HOST,
  idleTimeout: 0,
  fetch(req, srv) {
    if (maquinas.upgrade(req, srv)) return undefined
    return app.fetch(req, { ip: srv.requestIP(req)?.address })
  },
  websocket: maquinas.websocket,
})
religaMaquinas().catch((e) => console.error('máquinas deste servidor:', descreveErro(e)))
console.log(`broto.chat em http://localhost:${servidor.port} · dados em ${c.DATA_DIR}`)

const encerra = async () => {
  motor.encerra()
  maquinas.encerra()
  await apps.encerra()
  db.fecha()
  process.exit(0)
}
process.on('SIGINT', encerra)
process.on('SIGTERM', encerra)
if (!c.TRUST_PROXY && c.PUBLIC_URL.startsWith('https://'))
  console.warn(
    'Aviso: o endereço é https mas TRUST_PROXY está desligado. Atrás de funnel ou proxy, ligue TRUST_PROXY=true; senão o limite de tentativas conta todo mundo como um só IP.',
  )
