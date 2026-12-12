import { describe, expect, test } from 'bun:test'
import type { Aviso, Execucao, Passo } from '@broto/tipos'
import { criarEventos } from './eventosBroto'

function monta(aberta: string | null = null) {
  const vistas: string[] = []
  const espiou: string[] = []
  let t = 0
  const ev = criarEventos({
    reage: (a, r) => vistas.push(`${a}:${r}`),
    espia: (a) => espiou.push(a),
    aberta: () => aberta,
    conversa: (id) => (id === 'c1' ? { agenteId: 'ag' } : undefined),
    agora: () => t,
  })
  return {
    ev,
    vistas,
    espiou,
    passa: (ms: number) => {
      t += ms
    },
  }
}

const exec = (o: Partial<Execucao>): Aviso =>
  ({
    tipo: 'execucao',
    execucao: {
      id: 'e1',
      agenteId: 'ag',
      conversaId: 'c1',
      pedido: 'oi',
      estado: 'rodando',
      passos: [],
      ...o,
    } as Execucao,
  }) as Aviso

const passos = (n: number, falhou = false): Passo[] =>
  Array.from({ length: n }, (_, i) => ({
    texto: `p${i}`,
    estado: falhou && i === 0 ? 'falhou' : 'feito',
    em: i,
  }))

describe('mapa de eventos', () => {
  test('mensagem de pessoa com a conversa fechada', () => {
    const { ev, vistas } = monta()
    const a = {
      tipo: 'mensagem',
      conversaId: 'c1',
      mensagem: { id: 'm1', autorTipo: 'pessoa', threadId: null },
    } as Aviso
    ev.processa(a)
    ev.processa(a)
    expect(vistas).toEqual(['ag:chegou-mensagem'])
  })
  test('conversa aberta ou agente falando não reage', () => {
    const { ev, vistas } = monta('c1')
    ev.processa({
      tipo: 'mensagem',
      conversaId: 'c1',
      mensagem: { id: 'm1', autorTipo: 'pessoa', threadId: null },
    } as Aviso)
    const b = monta()
    b.ev.processa({
      tipo: 'mensagem',
      conversaId: 'c1',
      mensagem: { id: 'm2', autorTipo: 'agente', threadId: null },
    } as Aviso)
    expect(vistas.length + b.vistas.length).toBe(0)
  })
  test('execução começa: pedido curto e longo', () => {
    const a = monta()
    a.ev.processa(exec({ estado: 'na_fila' }))
    a.ev.processa(exec({ estado: 'rodando' }))
    expect(a.vistas).toEqual(['ag:pensa-rapido'])
    const b = monta()
    b.ev.processa(exec({ pedido: 'x'.repeat(301) }))
    expect(b.vistas).toEqual(['ag:respira-fundo'])
  })
  test('confere-lista a cada 3 passos e ops quando um passo falha', () => {
    const { ev, vistas } = monta()
    ev.processa(exec({}))
    ev.processa(exec({ passos: passos(2) }))
    ev.processa(exec({ passos: passos(3) }))
    ev.processa(exec({ passos: passos(3) }))
    ev.processa(exec({ passos: passos(4, true) }))
    expect(vistas).toEqual(['ag:pensa-rapido', 'ag:confere-lista', 'ag:ops'])
  })
  test('esperando, pronta, comemora, aliviado, murcha, suspira', () => {
    const a = monta()
    a.ev.processa(exec({}))
    a.ev.processa(exec({ estado: 'esperando' }))
    a.ev.processa(exec({ estado: 'esperando' }))
    a.ev.processa(exec({ estado: 'pronta', passos: passos(2) }))
    expect(a.vistas.slice(1)).toEqual(['ag:espera-resposta', 'ag:enviou'])
    const b = monta()
    b.ev.processa(exec({}))
    b.ev.processa(exec({ estado: 'pronta', passos: passos(8) }))
    expect(b.vistas.at(-1)).toBe('ag:comemora')
    const c = monta()
    c.ev.processa(exec({ id: 'e1' }))
    c.ev.processa(exec({ id: 'e1', estado: 'falhou' }))
    c.passa(60_000)
    c.ev.processa(exec({ id: 'e2' }))
    c.ev.processa(exec({ id: 'e2', estado: 'pronta' }))
    expect(c.vistas).toEqual(['ag:pensa-rapido', 'ag:murcha', 'ag:pensa-rapido', 'ag:aliviado'])
    const d = monta()
    d.ev.processa(exec({}))
    d.ev.processa(exec({ estado: 'parada' }))
    expect(d.vistas.at(-1)).toBe('ag:suspira')
  })
  test('aprovação, memória, tarefa, entrega e delegação (sem repetir)', () => {
    const { ev, vistas, espiou } = monta()
    const avisos = [
      { tipo: 'aprovacao', aprovacao: { id: 'a1', agenteId: 'ag', estado: 'pendente' } },
      { tipo: 'aprovacao', aprovacao: { id: 'a1', agenteId: 'ag', estado: 'aprovada' } },
      { tipo: 'aprovacao', aprovacao: { id: 'a2', agenteId: 'ag', estado: 'recusada' } },
      { tipo: 'memoria', memoria: { id: 'm', agenteId: 'ag', estado: 'ativa' } },
      { tipo: 'tarefa', tarefa: { id: 't', agenteId: 'ag', estado: 'feita' } },
      { tipo: 'entrega', entrega: { id: 'e', agenteId: 'ag' } },
      { tipo: 'delegacao', delegacao: { id: 'd', paraAgenteId: 'outro' } },
    ] as unknown as Aviso[]
    for (const a of avisos) ev.processa(a)
    for (const a of avisos) ev.processa(a)
    expect(vistas).toEqual([
      'ag:espera-resposta',
      'ag:concorda',
      'ag:encolhe',
      'ag:olha-diagonal',
      'ag:pulinho',
      'ag:orgulhoso',
      'outro:inclina-curioso',
    ])
    expect(espiou).toEqual(['ag', 'ag'])
  })
})
