import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { verificaPorRegras } from '@broto/tipos'
import type { Chamada, Pedido, Provedor, Resposta } from './historico'
import { indiceDaMemoria, Motor, SILENCIO } from './motor'
import { anthropic } from './provedores/anthropic'

const pastas: string[] = []
const fetchOriginal = globalThis.fetch
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
  globalThis.fetch = fetchOriginal
})

/** Um provedor roteirizado: cada chamada devolve a próxima resposta da lista. */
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
  const dataDir = mkdtempSync(join(tmpdir(), 'broto-premissas-'))
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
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
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { comandos: 'escrever', tarefas: 'escrever', memoria: 'escrever' },
    responsavelId: p.id,
  })
  const conversa = motor.direta(w.id, p.id, agente)
  const pede = (texto: string) => {
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: texto,
    })
    motor.enfileira(e)
    return e
  }
  return { db, p, w, motor, agente, conversa, pede }
}

describe('modo automático', () => {
  test('o verificador por regras barra o destrutivo e o que o pedido não pediu', () => {
    const cmd = {
      ferramenta: 'rodar_comando',
      categoria: 'comandos',
      risco: 'alto',
      nivel: 'escrever',
    } as const
    expect(verificaPorRegras(cmd, 'rodar_comando Comando: rm -rf build', 'limpe o build').permitir).toBe(
      false,
    )
    expect(verificaPorRegras(cmd, 'rodar_comando Comando: ls -la', 'veja os arquivos').permitir).toBe(true)
    const email = {
      ferramenta: 'gmail_send',
      categoria: 'mensagens',
      risco: 'medio',
      nivel: 'escrever',
    } as const
    expect(verificaPorRegras(email, 'gmail_send para: x', 'resuma minha caixa').permitir).toBe(false)
    expect(verificaPorRegras(email, 'gmail_send para: x', 'responda o e-mail do Rui').permitir).toBe(true)
  })

  test('ação barrada volta para o agente, que segue por outro caminho sem pedir ok', async () => {
    const prov = roteiro([
      chama('rodar_comando', { comando: 'rm -rf /tmp/broto-teste' }),
      chama('rodar_comando', { comando: 'echo seguro' }),
      fala('feito pelo caminho seguro'),
    ])
    const { db, w, motor, agente, pede } = cena(prov)
    db.atualizaAgente(agente.id, { autonomia: { modo: 'automatico', regras: [], temporario: null } })
    const e = pede('limpe a pasta temporária')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('pronta')
    expect(db.aprovacoes(w.id, 'pendente')).toHaveLength(0)
    const resultado = JSON.stringify(prov.pedidos[1]?.turnos.at(-1))
    expect(resultado).toContain('verificador do modo automático barrou')
    expect(db.execucao(e.id)?.passos.some((x) => x.texto.includes('barrado pelo verificador'))).toBe(true)
  })

  test('três bloqueios seguidos viram pedido de ok, sem travar o agente', async () => {
    const prov = roteiro([chama('rodar_comando', { comando: 'rm -rf /' })])
    const { db, w, motor, agente, pede } = cena(prov)
    db.atualizaAgente(agente.id, { autonomia: { modo: 'automatico', regras: [], temporario: null } })
    const e = pede('arrume o servidor')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('esperando')
    const [ap] = db.aprovacoes(w.id, 'pendente')
    expect(ap?.motivo).toContain('verificador barrou 3 vezes')
    expect(ap?.liberavel).toBe(false)
  })
})

describe('rotina silenciosa', () => {
  test('sem novidade, a rotina termina sem postar', async () => {
    const { db, w, motor, agente, conversa } = cena(roteiro([fala(SILENCIO)]))
    const antes = db.mensagens(conversa.id).length
    db.criaRotina({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Ronda',
      quando: '0 8 * * *',
      instrucao: 'olhe',
      proximaEm: 1,
    })
    motor.verificaRotinas()
    await motor.ocioso()
    expect(db.execucoes(w.id)[0]?.estado).toBe('pronta')
    expect(db.mensagens(conversa.id)).toHaveLength(antes)
  })
})

describe('memória', () => {
  test('memória grande vira índice das mais recentes', () => {
    const textos = Array.from(
      { length: 80 },
      (_, i) => `Lembrança número ${i} com um texto de tamanho médio para ocupar espaço`,
    )
    const { mostra, fora } = indiceDaMemoria(textos)
    expect(fora).toBeGreaterThan(0)
    expect(mostra.at(-1)).toBe(textos.at(-1))
    expect(mostra.length + fora).toBe(80)
  })

  test('memorizar a mesma coisa não duplica; buscar_memoria acha as antigas', async () => {
    const prov = roteiro([
      chama('memorizar', { texto: 'O relatório sai às sextas.' }),
      chama('memorizar', { texto: 'o relatório sai às sextas' }),
      chama('buscar_memoria', { busca: 'relatorio sextas' }),
      fala('ok'),
    ])
    const { db, motor, agente, pede } = cena(prov)
    pede('lembre que o relatório sai às sextas')
    await motor.ocioso()
    expect(db.memorias(agente.id)).toHaveLength(1)
    expect(JSON.stringify(prov.pedidos[3]?.turnos.at(-1))).toContain('O relatório sai às sextas.')
  })
})

describe('tarefa longa', () => {
  test('com item aberto, o agente volta sozinho; com tudo feito, vai para revisão', async () => {
    const prov = roteiro([
      chama('planejar', { itens: ['coletar dados', 'escrever relatório'] }),
      chama('marcar_item', { numero: 1, verificacao: 'abri o arquivo e conferi as 40 linhas' }),
      chama('registrar_progresso', { texto: 'dados coletados; falta o relatório' }),
      fala('parte 1 pronta'),
      chama('marcar_item', { numero: 2, verificacao: 'o relatório abre e tem as 3 seções' }),
      fala('tudo pronto'),
    ])
    const { db, w, motor, agente, conversa } = cena(prov)
    const t = db.criaTarefa({
      workspaceId: w.id,
      titulo: 'Relatório',
      descricao: '',
      agenteId: agente.id,
      conversaId: conversa.id,
    })
    motor.enfileira(
      db.criaExecucao({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        tarefaId: t.id,
        pedido: 'Tarefa #1: Relatório',
      }),
    )
    await motor.ocioso()
    const fim = db.tarefa(t.id)
    expect(fim?.plano.every((i) => i.feito)).toBe(true)
    expect(fim?.voltas).toBe(1)
    expect(fim?.estado).toBe('revisao')
    expect(db.execucoes(w.id)).toHaveLength(2)
    // a segunda sessão começa pelo plano e pelo diário
    const segunda = JSON.stringify(prov.pedidos[4]?.turnos[0])
    expect(segunda).toContain('[x] 1. coletar dados')
    expect(segunda).toContain('dados coletados; falta o relatório')
  })

  test('marcar item exige dizer como conferiu', async () => {
    const prov = roteiro([
      chama('planejar', { itens: ['a'] }),
      chama('marcar_item', { numero: 1, verificacao: 'ok' }),
      fala('fim'),
    ])
    const { db, w, motor, agente, conversa } = cena(prov)
    const t = db.criaTarefa({
      workspaceId: w.id,
      titulo: 'X',
      descricao: '',
      agenteId: agente.id,
      conversaId: conversa.id,
    })
    db.atualizaTarefa(t.id, { continuar: false })
    motor.enfileira(db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, tarefaId: t.id, pedido: 'x' }))
    await motor.ocioso()
    expect(db.tarefa(t.id)?.plano[0]?.feito).toBe(false)
    expect(db.tarefa(t.id)?.estado).toBe('revisao')
  })
})

describe('cache de prompt', () => {
  test('Anthropic: sistema, ferramentas e último turno marcados; leitura de cache custa menos', async () => {
    let corpo: Record<string, unknown> = {}
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      corpo = JSON.parse(String(init.body))
      return new Response(
        JSON.stringify({
          content: [{ type: 'text', text: 'oi' }],
          usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 1000 },
        }),
      )
    }) as typeof fetch
    const r = await anthropic('k').responde({
      sistema: 'sou o Teo',
      turnos: [{ papel: 'usuario', texto: 'oi' }],
      ferramentas: [
        { nome: 'a', descricao: '', parametros: {} },
        { nome: 'b', descricao: '', parametros: {} },
      ] as never,
      modelo: 'claude',
      esforco: 'medio',
      pasta: '/tmp',
    })
    const s = JSON.stringify(corpo)
    expect((corpo.system as { cache_control?: unknown }[])[0]?.cache_control).toEqual({ type: 'ephemeral' })
    expect((corpo.tools as { cache_control?: unknown }[])[1]?.cache_control).toEqual({ type: 'ephemeral' })
    expect(s).toContain('"text":"oi","cache_control"')
    expect(r.uso.entrada).toBe(110)
  })
})
