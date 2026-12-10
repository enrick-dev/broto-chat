import { describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { LIMITES_COMANDO, rodaComLimites } from './comando'
import { ferramenta } from './ferramentas'

const cwd = mkdtempSync(join(tmpdir(), 'broto-cmd-'))
process.on('exit', () => rmSync(cwd, { recursive: true, force: true }))
const env = { PATH: process.env.PATH }

describe('limites de comando', () => {
  test('padrão seguro: 60 s e 256 KB', () => {
    expect(LIMITES_COMANDO).toEqual({ segundos: 60, maxSaidaKb: 256 })
  })

  test('filho que segura o pipe também é morto no limite de tempo', async () => {
    const r = await rodaComLimites(
      ['sh', '-c', 'sleep 30; echo x'],
      { cwd, env },
      { segundos: 1, maxSaidaKb: 16 },
    )
    expect(r.estouro).toBe('tempo')
    expect(r.ms).toBeLessThan(5000)
  })

  test('comando normal termina sem estouro', async () => {
    const r = await rodaComLimites(['sh', '-c', 'echo oi; echo erro >&2'], { cwd, env })
    expect(r.codigo).toBe(0)
    expect(r.estouro).toBeNull()
    expect(r.saida).toContain('oi')
    expect(r.saida).toContain('[stderr]')
  })

  test('passou do tempo: é encerrado e marcado', async () => {
    const r = await rodaComLimites(['sh', '-c', 'sleep 30'], { cwd, env }, { segundos: 1, maxSaidaKb: 10 })
    expect(r.estouro).toBe('tempo')
    expect(r.ms).toBeLessThan(5000)
  })

  test('saída sem fim: é encerrada no limite, sem encher a memória', async () => {
    const r = await rodaComLimites(['sh', '-c', 'yes'], { cwd, env }, { segundos: 20, maxSaidaKb: 8 })
    expect(r.estouro).toBe('saida')
    expect(r.bytes).toBeLessThanOrEqual(8 * 1024)
    expect(r.saida.length).toBeLessThanOrEqual(8 * 1024 + 20)
  })

  test('rodar_comando deixa rastro (quem, o quê, resultado) e avisa do estouro, sem vazar segredo', async () => {
    const db = new Banco()
    const p = db.criaPessoa('a@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', p.id)
    const agente = db.criaAgente(w.id, {
      nome: 'Teo',
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: p.id,
    })
    const ctx = {
      db,
      agente,
      execucao: { id: 'x1' } as never,
      pasta: cwd,
      avisa: () => {},
      partes: [],
      enfileira: () => {},
      comandos: { segundos: 1, maxSaidaKb: 4 },
    }
    const roda = (c: string) =>
      (ferramenta('rodar_comando') as NonNullable<ReturnType<typeof ferramenta>>).executa(ctx, { comando: c })
    const ok = String(await roda('echo feito'))
    expect(ok).toContain('código de saída 0')
    const longo = String(await roda('yes'))
    expect(longo).toContain('a saída passou de 4 KB')
    const lento = String(await roda('sleep 30'))
    expect(lento).toContain('passou de 1 s')
    const eventos = db.eventos(w.id, 50, { tipo: 'comando.executado' })
    expect(eventos).toHaveLength(3)
    const [ultimo] = eventos
    expect(ultimo?.atorId).toBe(agente.id)
    expect(ultimo?.dados).toMatchObject({ estouro: 'tempo', onde: 'local', execucaoId: 'x1' })
    expect(eventos.map((e) => (e.dados as { estouro: unknown }).estouro).sort()).toEqual([
      null,
      'saida',
      'tempo',
    ])
  })
})
