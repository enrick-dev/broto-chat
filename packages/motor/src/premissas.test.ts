import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { verificaPorRegras } from '@broto/tipos'
import { leAvaliacao, leCuradoria } from './curadoria'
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

function cena(
  provedor: Provedor,
  extra: Partial<ConstructorParameters<typeof Motor>[0]> = {},
  somenteLocal = false,
) {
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
    ...extra,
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
  if (somenteLocal) db.atualizaAgente(agente.id, { somenteLocal: true })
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

  describe('busca por similaridade na memória', () => {
    const vetor = (t: string) => [t.includes('café') || t.includes('bebida') ? 1 : 0, 0.01]
    const fabrica = (chamadas: string[]) => () => ({
      async vetoriza(t: string) {
        chamadas.push(t)
        return vetor(t)
      },
    })
    const roda = async (
      extra: Partial<ConstructorParameters<typeof Motor>[0]>,
      opcoes: { somenteLocal?: boolean } = {},
    ) => {
      const prov = roteiro([chama('buscar_memoria', { busca: 'qual bebida' }), fala('ok')])
      const x = cena(prov, extra, opcoes.somenteLocal)
      x.db.criaMemoria({
        workspaceId: x.agente.workspaceId,
        agenteId: x.agente.id,
        texto: 'Prefere café sem açúcar',
        origem: 'agente',
      })
      x.pede('o que ela bebe?')
      await x.motor.ocioso()
      return JSON.stringify(prov.pedidos[1]?.turnos.at(-1))
    }

    test('acha a lembrança sem palavra em comum', async () => {
      const chamadas: string[] = []
      const saida = await roda({ embeddings: { fabrica: fabrica(chamadas) } })
      expect(saida).toContain('Prefere café sem açúcar')
      expect(chamadas.length).toBeGreaterThan(0)
    })

    test('sem embeddings ligados, a busca é textual e não acha', async () => {
      expect(await roda({})).toContain('Nada na memória')
    })

    test('modelo local fora do ar: cai na busca textual sem erro', async () => {
      const saida = await roda({
        embeddings: {
          fabrica: () => ({
            async vetoriza() {
              throw new Error('fetch failed')
            },
          }),
        },
      })
      expect(saida).toContain('Nada na memória')
    })

    test('agente somente local não vetoriza em endereço fora da rede local', async () => {
      const chamadas: string[] = []
      await roda(
        { embeddings: { fabrica: fabrica(chamadas) }, chave: () => 'https://ollama.exemplo.com' },
        { somenteLocal: true },
      )
      expect(chamadas).toHaveLength(0)
    })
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

describe('avaliador e curadoria', () => {
  test('leitura das respostas: só o que faz sentido passa', () => {
    expect(
      leCuradoria('{"juntar":[{"de":[1,2],"texto":"X"},{"de":[2,3],"texto":"Y"}],"remover":[1,4,9]}', 4),
    ).toEqual({
      juntar: [{ de: [1, 2], texto: 'X' }],
      remover: [4],
    })
    expect(leCuradoria('nada a fazer', 3)).toEqual({ juntar: [], remover: [] })
    expect(leAvaliacao('REFAZER: 2, 3 — faltou rodar os testes', ['1', '2', '3'])).toEqual({
      aprovado: false,
      refazer: ['2', '3'],
      motivo: 'faltou rodar os testes',
    })
    expect(leAvaliacao('APROVADO: tudo conferido', ['1']).aprovado).toBe(true)
    expect(leAvaliacao('REFAZER: tudo — ruim', ['1']).aprovado).toBe(true)
  })

  test('avaliador pede para refazer um item: volta a aberto, o agente continua e depois aprova', async () => {
    const prov = roteiro([
      chama('planejar', { itens: ['coletar', 'escrever'] }),
      chama('marcar_item', { numero: 1, verificacao: 'conferi as 40 linhas do arquivo' }),
      chama('marcar_item', { numero: 2, verificacao: 'abri o relatório e li' }),
      fala('pronto'),
      fala('REFAZER: 2 — a conferência não diz o que foi checado'),
      chama('marcar_item', {
        numero: 2,
        verificacao: 'o relatório tem as 3 seções e os totais batem com a planilha',
      }),
      fala('pronto de novo'),
      fala('APROVADO: cada item tem conferência concreta'),
    ])
    const { db, w, motor, agente, conversa } = cena(prov)
    db.atualizaAgente(agente.id, { provedor: 'anthropic' })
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
        pedido: 'Tarefa #1',
      }),
    )
    await motor.ocioso()
    await Bun.sleep(50)
    await motor.ocioso()
    const fim = db.tarefa(t.id)
    expect(fim?.estado).toBe('revisao')
    expect(fim?.comentarios.map((c) => c.texto)).toEqual([
      'Avaliação: refazer 2 — a conferência não diz o que foi checado',
      'Avaliação: aprovado — cada item tem conferência concreta',
    ])
    // o avaliador não viu a conversa da sessão, só o resumo da tarefa
    expect(prov.pedidos[4]?.sistema).toContain('ceticismo')
    expect(prov.pedidos[4]?.ferramentas).toHaveLength(0)
  })

  test('curadoria: junta repetidas sem modelo e o que o modelo pede, sem tocar no que uma pessoa escreveu', async () => {
    const prov = roteiro([
      fala('{"juntar":[{"de":[1,2],"texto":"Relatórios saem às sextas, em PDF"}],"remover":[]}'),
    ])
    const { db, w, motor, agente } = cena(prov)
    db.atualizaAgente(agente.id, { provedor: 'anthropic' })
    const m = (texto: string, origem: 'agente' | 'pessoa' = 'agente') =>
      db.criaMemoria({ workspaceId: w.id, agenteId: agente.id, texto, origem })
    m('Relatórios saem às sextas')
    m('Relatórios vão em PDF')
    m('O cliente prefere e-mail curto.')
    m('o cliente prefere e-mail curto')
    m('Nunca falar de preço sem a Ana', 'pessoa')
    const r = await motor.curaMemoria(agente.id, true)
    expect(r).toMatchObject({ antes: 5, depois: 3 })
    const textos = db.memorias(agente.id, 'ativa').map((x) => x.texto)
    expect(textos).toContain('Relatórios saem às sextas, em PDF')
    expect(textos).toContain('Nunca falar de preço sem a Ana')
    // a pessoa não foi para o modelo
    expect(JSON.stringify(prov.pedidos[0]?.turnos)).not.toContain('Ana')
    // sem forçar, só cura quando passa do tamanho e uma vez por dia
    expect(await motor.curaMemoria(agente.id)).toBeNull()
  })
})

describe('limite de execuções do agente', () => {
  test('conta as execuções do mês, avisa aos 80%, barra no teto com rastro e mostra o uso por agente', () => {
    const { db, w, motor, agente, conversa } = cena(roteiro([fala('ok')]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    db.atualizaAgente(agente.id, { provedor: 'anthropic', modelo: 'claude-sonnet-5-5', limiteExecucoes: 5 })
    const ag = db.agente(agente.id) as NonNullable<ReturnType<typeof db.agente>>
    expect(ag.limiteExecucoes).toBe(5)
    const faz = () => {
      const e = db.criaExecucao({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        pedido: 'x',
      })
      db.atualizaExecucao(e.id, { estado: 'pronta', tokens: { entrada: 1000, saida: 0 } })
    }
    const niveis = () => db.eventos(w.id, 50, { tipo: 'limite.agente' }).map((x) => x.dados.nivel)
    for (let i = 0; i < 3; i++) faz()
    expect(motor.bloqueio(ag, ws)).toBeNull()
    expect(niveis()).toEqual([])
    faz() // 4 de 5: 80%
    expect(motor.bloqueio(ag, ws)).toBeNull()
    expect(motor.bloqueio(ag, ws)).toBeNull()
    expect(niveis()).toEqual(['80'])
    faz() // 5 de 5
    expect(motor.bloqueio(ag, ws)).toContain('5 execuções')
    expect(motor.bloqueio(ag, ws)).toContain('5 execuções')
    expect(niveis().sort()).toEqual(['100', '80'])
    const uso = motor.usoPorAgente(ws).find((u) => u.agenteId === agente.id)
    expect(uso?.execucoes).toBe(5)
    expect(uso?.gasto).toBeGreaterThan(0)
    expect(uso?.limiteExecucoes).toBe(5)
    // sem teto, nada barra
    db.atualizaAgente(agente.id, { limiteExecucoes: null })
    expect(motor.bloqueio(db.agente(agente.id) as never, ws)).toBeNull()
  })
})
