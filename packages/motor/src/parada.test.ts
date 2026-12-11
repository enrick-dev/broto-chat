import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import type { Pedido, Provedor } from './historico'
import { Motor } from './motor'

const pastas: string[] = []
const motores: Motor[] = []
afterEach(async () => {
  await Promise.all(motores.splice(0).map((m) => m.ocioso().catch(() => {})))
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

/** Provedor que só termina quando mandam parar. */
const trava: Provedor = {
  responde: (p: Pedido) =>
    new Promise((_, rejeita) => {
      p.sinal?.addEventListener('abort', () => rejeita(new Error('parado')))
    }),
}

function cena() {
  const dataDir = mkdtempSync(join(tmpdir(), 'broto-parada-'))
  pastas.push(dataDir)
  const db = new Banco()
  const dona = db.criaPessoa('rita@a.com', 'Rita', 'x')
  const w = db.criaWorkspace('Time', dona.id)
  const motor = new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => trava,
    juntaMs: 0,
  })
  motores.push(motor)
  const agente = db.criaAgente(w.id, {
    nome: 'Seiva',
    funcao: '',
    cor: 'ouro',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    responsavelId: dona.id,
  })
  const conversa = motor.direta(w.id, dona.id, agente)
  const pede = () => {
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pessoaId: dona.id,
      pedido: 'faça algo longo',
    })
    motor.enfileira(e)
    return e
  }
  return { db, motor, w, dona, pede }
}

describe('parar tudo', () => {
  test('sem trabalho o time está ocioso', () => {
    const { motor, w } = cena()
    expect(motor.situacaoDoTime(w.id)).toEqual({ estado: 'ocioso', abertas: 0, agentes: [] })
  })

  test('sem confirmar, só mostra o que seria parado e não para nada', async () => {
    const { motor, db, w, dona, pede } = cena()
    const e = pede()
    await Bun.sleep(30)
    const r = motor.paraTudo(w.id, dona.id, false)
    expect(r.confirmou).toBe(false)
    expect(r.situacao.estado).toBe('trabalhando')
    expect(r.situacao.abertas).toBe(1)
    expect(db.execucao(e.id)?.estado).not.toBe('parada')
    motor.paraTudo(w.id, dona.id, true)
  })

  test('confirmado para tudo, deixa rastro e volta a ocioso', async () => {
    const { motor, db, w, dona, pede } = cena()
    const a = pede()
    await Bun.sleep(30)
    const r = motor.paraTudo(w.id, dona.id, true)
    expect(r.confirmou).toBe(true)
    if (r.confirmou) expect(r.paradas).toEqual([a.id])
    expect(db.execucao(a.id)?.estado).toBe('parada')
    await motor.ocioso()
    expect(motor.situacaoDoTime(w.id).estado).toBe('ocioso')
    const rastro = db.eventos(w.id, 100, { tipo: 'time.parou' })
    expect(JSON.stringify(rastro)).toContain('time.parou')
  })

  test('parar de novo não repete o rastro nem falha', async () => {
    const { motor, w, dona, pede, db } = cena()
    pede()
    await Bun.sleep(30)
    motor.paraTudo(w.id, dona.id, true)
    await motor.ocioso()
    const r = motor.paraTudo(w.id, dona.id, true)
    expect(r.confirmou && r.paradas).toEqual([])
    const n = (JSON.stringify(db.eventos(w.id, 100, { tipo: 'time.parou' })).match(/time\.parou/g) ?? [])
      .length
    expect(n).toBe(1)
  })
})
