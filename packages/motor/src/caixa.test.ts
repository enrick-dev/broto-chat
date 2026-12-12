import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { Motor } from './motor'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

function motorEm(db: Banco, workerId: string, juntaMs = 0) {
  const dataDir = mkdtempSync(join(tmpdir(), 'broto-caixa-'))
  pastas.push(dataDir)
  return new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    workerId,
    leaseMs: 1000,
    juntaMs,
  })
}

function cena(juntaMs = 0) {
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
  const motor = motorEm(db, 'a', juntaMs)
  const conversa = motor.direta(w.id, p.id, agente)
  const mensagem = (texto: string, chave?: string) =>
    motor.recebe({
      workspaceId: w.id,
      agenteId: agente.id,
      tipo: 'mensagem',
      chave: chave ?? null,
      conversaId: conversa.id,
      pessoaId: p.id,
      texto,
    })
  return { db, p, w, agente, motor, conversa, mensagem }
}

describe('caixa de entrada', () => {
  test('o mesmo evento com a mesma chave entra uma vez só', async () => {
    const { db, w, motor, mensagem } = cena()
    const a = mensagem('oi', 'entrega-1')
    const b = mensagem('oi', 'entrega-1')
    expect(a.novo).toBe(true)
    expect(b.novo).toBe(false)
    expect(b.evento.id).toBe(a.evento.id)
    await motor.ocioso()
    expect(db.execucoes(w.id)).toHaveLength(1)
    expect(db.eventosEntrada(w.id).map((e) => e.estado)).toEqual(['feito'])
  })

  test('mensagens seguidas viram uma execução só', async () => {
    const { db, w, motor, mensagem } = cena(60)
    mensagem('primeiro')
    mensagem('segundo')
    mensagem('terceiro')
    await Bun.sleep(80)
    await motor.ocioso()
    const es = db.execucoes(w.id)
    expect(es).toHaveLength(1)
    expect(es[0]?.pedido).toContain('Chegaram 3 mensagens')
    expect(es[0]?.pedido.indexOf('primeiro')).toBeLessThan(es[0]?.pedido.indexOf('terceiro') ?? 0)
    expect(db.eventosEntrada(w.id).every((e) => e.estado === 'feito' && e.execucaoId === es[0]?.id)).toBe(
      true,
    )
  })

  test('encerrar cancela o que estava esperando para juntar mensagens', async () => {
    const { db, w, motor, mensagem } = cena(30)
    mensagem('oi')
    motor.encerra()
    await Bun.sleep(60)
    expect(db.execucoes(w.id)).toHaveLength(0)
  })

  test('banco fechado antes da hora não derruba o timer de juntar mensagens', async () => {
    const { db, mensagem } = cena(30)
    mensagem('oi')
    db.fecha()
    const erros: unknown[] = []
    const original = console.error
    console.error = (...a: unknown[]) => erros.push(a)
    try {
      await Bun.sleep(60)
    } finally {
      console.error = original
    }
    expect(erros).toHaveLength(1)
  })

  test('com o agente ocupado, o que chega espera a próxima execução', () => {
    const { db, w, agente, conversa, motor } = cena()
    db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'antes' })
    db.criaEvento({
      workspaceId: w.id,
      agenteId: agente.id,
      tipo: 'mensagem',
      conversaId: conversa.id,
      texto: 'depois',
    })
    expect(motor.consomeEventos()).toBe(0)
    expect(db.eventosEntrada(w.id)[0]?.estado).toBe('pendente')
  })

  test('execução de um servidor que morreu volta para a fila quando o lease vence', () => {
    const { db, w, agente, conversa } = cena()
    const outro = motorEm(db, 'b')
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'oi',
    })
    const pega = db.pegaDaFila('a', 1000)
    expect(pega?.id).toBe(e.id)
    // o outro servidor não pega o mesmo trabalho enquanto o lease vale
    expect(db.pegaDaFila('b', 1000)).toBeNull()
    expect(db.recuperaExecucoes(Date.now())).toBe(0)
    // passou do prazo sem renovar: o batimento de quem está vivo devolve à fila
    outro.bate(Date.now() + 5000)
    expect(db.execucao(e.id)?.estado).toBe('na_fila')
  })

  test('com dois servidores, a rotina dispara uma vez só', async () => {
    const { db, w, agente, motor } = cena()
    const outro = motorEm(db, 'b')
    const r = db.criaRotina({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Resumo',
      quando: '0 8 * * *',
      instrucao: 'oi',
      proximaEm: 1,
    })
    const vencida = db.rotina(r.id)
    if (!vencida) throw new Error('rotina sumiu')
    const t = Date.now()
    motor.verificaRotinas(t)
    // o segundo servidor leu a rotina antes do avanço: a troca condicional barra
    expect(db.avancaRotina(r.id, vencida.proximaEm, { proximaEm: t + 1, ultimaEm: t })).toBe(false)
    outro.verificaRotinas(t)
    await motor.ocioso()
    await outro.ocioso()
    expect(db.execucoes(w.id)).toHaveLength(1)
    expect(db.rotina(r.id)?.ultimoEstado).toBe('pronta')
  })

  test('webhook repetido com o mesmo id de entrega roda uma vez', async () => {
    const { db, w, agente, motor } = cena()
    const r = db.criaRotina({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Pedidos',
      quando: 'webhook',
      gatilho: 'webhook',
      instrucao: 'processe',
    })
    expect(motor.disparaRotina(r, '{"n":1}', 'd-1')?.novo).toBe(true)
    expect(motor.disparaRotina(r, '{"n":1}', 'd-1')?.novo).toBe(false)
    await motor.ocioso()
    expect(db.execucoes(w.id)).toHaveLength(1)
  })
})
