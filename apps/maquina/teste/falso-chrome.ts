// Um "Chrome" de mentira: fala o protocolo pelos fds 3 (entrada) e 4 (saída), como o de verdade.
import { createReadStream, writeSync } from 'node:fs'

let resto = ''
createReadStream('', { fd: 3, autoClose: false }).on('data', (d) => {
  resto += d.toString()
  const partes = resto.split('\0')
  resto = partes.pop() ?? ''
  for (const p of partes) {
    const m = JSON.parse(p)
    let result: object = {}
    if (m.method === 'Target.getTargets') result = { targetInfos: [{ targetId: 'T1', type: 'page' }] }
    if (m.method === 'Target.attachToTarget') result = { sessionId: 'S1' }
    if (m.method === 'Runtime.evaluate')
      result = { result: { value: m.sessionId === 'S1' ? `ok:${m.params.expression}` : 'sem sessão' } }
    writeSync(4, `${JSON.stringify({ id: m.id, result })}\0`)
  }
})
setTimeout(() => process.exit(0), 20_000)
