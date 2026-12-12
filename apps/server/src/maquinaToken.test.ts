import { describe, expect, test } from 'bun:test'
import { Banco } from '@broto/db'
import type { Maquina } from '@broto/tipos'
import { CentralMaquinas } from './maquinas'

describe('máquina "neste servidor" (#550)', () => {
  const central = new CentralMaquinas({
    db: new Banco(),
    avisa: () => {},
    enderecoInterno: () => 'http://127.0.0.1:3000',
    dataDir: '/tmp/broto-teste',
  })
  const m = { id: 'maq-1' } as Maquina
  const token = 'token-secreto-da-maquina'

  test('o token vai pelo ambiente, nunca nos argumentos', () => {
    const { cmd, env } = central.comandoNoServidor(m, token)
    expect(cmd.join(' ')).not.toContain(token)
    expect(cmd).not.toContain('--token')
    expect(env).toEqual({ BROTO_TOKEN: token })
  })

  test('com o programa compilado também', () => {
    const outra = new CentralMaquinas({
      db: new Banco(),
      avisa: () => {},
      enderecoInterno: () => 'http://127.0.0.1:3000',
      dataDir: '/tmp/broto-teste',
      programaMaquina: '/opt/broto/maquina',
    })
    const { cmd } = outra.comandoNoServidor(m, token)
    expect(cmd[0]).toBe('/opt/broto/maquina')
    expect(cmd.join(' ')).not.toContain(token)
  })
})
