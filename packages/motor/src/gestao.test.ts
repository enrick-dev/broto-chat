import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { disponiveis } from './ferramentas'
import { desfaz } from './gestao'
import type { Chamada, Pedido, Provedor, Resposta } from './historico'
import { Motor } from './motor'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

function roteiro(respostas: ((p: Pedido) => Resposta)[]): Provedor & { pedidos: Pedido[] } {
  const pedidos: Pedido[] = []
  return {
    pedidos,
    async responde(p) {
      pedidos.push({ ...p, turnos: structuredClone(p.turnos) })
      const r = respostas[Math.min(pedidos.length - 1, respostas.length - 1)]
      return r ? r(p) : { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
}
const fala = (texto: string) => () => ({ texto, chamadas: [], uso: { entrada: 1, saida: 1 } })
const chama = (nome: string, argumentos: Record<string, unknown>) => (): Resposta => ({
  texto: '',
  chamadas: [{ id: `c${Math.random().toString(36).slice(2, 7)}`, nome, argumentos } as Chamada],
  uso: { entrada: 1, saida: 1 },
})

function cena(provedor: Provedor) {
  const dataDir = mkdtempSync(join(tmpdir(), 'broto-gestao-'))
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
    provedorDe: () => provedor,
    juntaMs: 0,
  })
  const novo = (nome: string) =>
    db.criaAgente(w.id, {
      nome,
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: dona.id,
    })
  const lia = novo('Lia')
  const teo = novo('Teo')
  db.atualizaWorkspace(w.id, { ajustes: { principalId: lia.id } })
  const conversa = motor.direta(w.id, dona.id, lia)
  const pede = (texto: string, pessoaId = dona.id) => {
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: lia.id,
      conversaId: conversa.id,
      pessoaId,
      pedido: texto,
    })
    motor.enfileira(e)
    return e
  }
  return { db, w, dona, lia, teo, motor, conversa, pede }
}

describe('braço direito', () => {
  test('só o agente principal tem as ferramentas de gestão (sem marcar nada)', async () => {
    const prov = roteiro([fala('ok')])
    const { teo, pede, motor } = cena(prov)
    pede('oi')
    await motor.ocioso()
    const nomes = prov.pedidos[0]?.ferramentas.map((f) => f.nome) ?? []
    expect(nomes).toContain('alterar_agente')
    expect(nomes).toContain('propor_mudancas')
    expect(prov.pedidos[0]?.sistema).toContain('braço direito')
    expect(disponiveis(teo.acessos).some((f) => f.grupo === 'gestao')).toBe(false)
  })

  test('no padrão, mudar outro agente pede ok; aprovado, aplica e entra no histórico', async () => {
    const prov = roteiro([
      chama('alterar_agente', {
        agente: 'Teo',
        mudancas: { modelo: 'claude-sonnet-5-5', provedor: 'anthropic' },
        motivo: 'mais capaz',
      }),
      fala('pronto'),
    ])
    const { db, w, dona, teo, pede, motor } = cena(prov)
    const e = pede('troque o modelo do Teo para o Sonnet')
    await motor.ocioso()
    const [ap] = db.aprovacoes(w.id, 'pendente')
    expect(ap?.motivo).toContain('Gestão do time')
    expect(db.agente(teo.id)?.modelo).toBe('demo')
    motor.decide(ap?.id as string, 'aprovada', dona.id)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('pronta')
    expect(db.agente(teo.id)?.modelo).toBe('claude-sonnet-5-5')
    const [m] = db.mudancas(w.id)
    expect(m).toMatchObject({ alvoId: teo.id, autorTipo: 'agente', emNomeDe: dona.id, motivo: 'mais capaz' })
    expect(m?.antes).toEqual({ modelo: 'demo', provedor: 'demo' })
    // o cartão da mudança vai na resposta, com o id para desfazer
    const partes = db.mensagens(db.execucao(e.id)?.conversaId as string).flatMap((x) => x.partes)
    expect(partes.some((p) => p.tipo === 'mudanca' && p.mudancaId === m?.id)).toBe(true)
    // desfazer volta o valor de antes e também entra no histórico
    desfaz(db, m?.id as string, dona.id, () => {})
    expect(db.agente(teo.id)?.modelo).toBe('demo')
    expect(db.mudanca(m?.id as string)?.desfeitaEm).not.toBeNull()
    expect(db.mudancas(w.id)[0]?.acao).toBe('desfazer')
  })

  test('nunca passa do que a pessoa pode: membro sem permissão não muda o agente de outra pessoa', async () => {
    const prov = roteiro([
      chama('alterar_agente', { agente: 'Teo', mudancas: { pausado: true }, motivo: 'x' }),
      fala('não deu'),
    ])
    const { db, w, teo, pede, motor } = cena(prov)
    const caio = db.criaPessoa('caio@a.com', 'Caio', 'x')
    db.adicionaMembro(w.id, caio.id, 'membro')
    const atual = db.workspace(w.id)?.ajustes.autonomia
    if (atual)
      db.atualizaWorkspace(w.id, { ajustes: { autonomia: { ...atual, modo: 'autonomo', regras: [] } } })
    pede('pause o Teo', caio.id)
    await motor.ocioso()
    expect(db.agente(teo.id)?.pausado).toBe(false)
    expect(JSON.stringify(prov.pedidos[1]?.turnos.at(-1))).toContain('não tem permissão')
    expect(db.mudancas(w.id)).toHaveLength(0)
  })

  test('propor junta várias mudanças sem aplicar nada; criar agente e rotina validam nomes e cron', async () => {
    const prov = roteiro([
      chama('propor_mudancas', {
        titulo: 'Time de vendas',
        porque: 'Hoje ninguém cuida de propostas.',
        itens: [
          {
            tipo: 'criar_agente',
            dados: { nome: 'Max', funcao: 'Vendas', instrucoes: 'Prepare propostas.' },
          },
          { tipo: 'alterar_agente', agente: 'Teo', dados: { funcao: 'Dev e suporte' } },
          {
            tipo: 'criar_rotina',
            agente: 'Teo',
            dados: { nome: 'Bom dia', quando: '0 9 * * 1-5', instrucao: 'resuma' },
          },
        ],
      }),
      chama('propor_mudancas', {
        titulo: 'x',
        porque: 'y',
        itens: [
          { tipo: 'criar_rotina', agente: 'Teo', dados: { nome: 'a', quando: 'toda hora', instrucao: 'b' } },
        ],
      }),
      fala('ok'),
    ])
    const { db, w, teo, pede, motor } = cena(prov)
    pede('organize o time')
    await motor.ocioso()
    const [p] = db.propostas(w.id, 'aberta')
    expect(p?.itens).toHaveLength(3)
    expect(p?.itens[1]).toMatchObject({ tipo: 'alterar_agente', agenteId: teo.id })
    expect(db.agentePorNome(w.id, 'Max')).toBeNull()
    expect(db.mudancas(w.id)).toHaveLength(0)
    // a segunda proposta tinha um cron inválido: nada foi criado e o erro voltou ao agente
    expect(db.propostas(w.id)).toHaveLength(1)
  })

  test('mandar_fazer cria a tarefa já começada na caixa do outro agente', async () => {
    const prov = roteiro([
      chama('mandar_fazer', { agentes: ['Teo'], titulo: 'Revisar PR', pedido: 'olhe o PR 12' }),
      fala('mandei'),
    ])
    const { db, w, teo, pede, motor } = cena(prov)
    pede('peça ao Teo para revisar o PR 12')
    await motor.ocioso()
    const [t] = db.tarefas(w.id)
    expect(t).toMatchObject({ titulo: 'Revisar PR', agenteId: teo.id })
    expect(db.execucoes(w.id).some((x) => x.agenteId === teo.id && x.tarefaId === t?.id)).toBe(true)
  })
})
