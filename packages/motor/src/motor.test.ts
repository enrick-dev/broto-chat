import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import type { Aviso } from '@broto/tipos'
import { descreve, proxima, valida } from '@broto/tipos/cron'
import { dentro, ferramenta } from './ferramentas'
import type { Provedor } from './historico'
import { ErroDecisao, Motor, resumoDe } from './motor'
import { demo } from './provedores/demo'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

function prepara(provedor?: Provedor, extra: Partial<ConstructorParameters<typeof Motor>[0]> = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'broto-'))
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const avisos: Aviso[] = []
  const motor = new Motor({
    db,
    dataDir,
    avisa: (_w, a) => avisos.push(a),
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    ...(provedor ? { provedorDe: () => provedor } : {}),
    ...extra,
  })
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { comandos: 'escrever' },
    responsavelId: p.id,
  })
  const conversa = motor.direta(w.id, p.id, agente)
  const pede = (texto: string) => {
    db.criaMensagem({ conversaId: conversa.id, autorTipo: 'pessoa', autorId: p.id, texto })
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: texto,
    })
    motor.enfileira(e)
    return e
  }
  return { db, p, w, motor, agente, conversa, avisos, pede, dataDir }
}

describe('motor', () => {
  test('responde sem ferramentas', async () => {
    const { db, motor, conversa, pede } = prepara()
    const e = pede('oi')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('pronta')
    const ms = db.mensagens(conversa.id)
    expect(ms.at(-1)?.autorTipo).toBe('agente')
  })

  test('escreve um arquivo e entrega', async () => {
    const { db, motor, conversa, pede, w } = prepara()
    pede('escreva um relatório da semana')
    await motor.ocioso()
    const ultima = db.mensagens(conversa.id).at(-1)
    expect(ultima?.partes.some((x) => x.tipo === 'entrega')).toBe(true)
    expect(ultima?.partes.some((x) => x.tipo === 'passos')).toBe(true)
    expect(db.entregas(w.id)).toHaveLength(1)
  })

  test('comando pede aprovação e continua depois do ok', async () => {
    const { db, motor, conversa, pede, p, w, agente } = prepara()
    const e = pede('rode `echo ola-broto`')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('esperando')
    expect(db.agente(agente.id)?.estado).toBe('esperando')
    const [ap] = db.aprovacoes(w.id, 'pendente')
    expect(ap?.ferramenta).toBe('rodar_comando')
    motor.decide(ap?.id ?? '', 'aprovada', p.id)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('pronta')
    expect(db.mensagens(conversa.id).at(-1)?.texto).toContain('ola-broto')
  })

  test('autonomia: o motivo vai no pedido de ok; autônomo não pede; negar barra sem perguntar', async () => {
    const { db, motor, pede, w, agente } = prepara()
    pede('rode `echo um`')
    await motor.ocioso()
    const [ap] = db.aprovacoes(w.id, 'pendente')
    expect(ap?.motivo).toBe('Modo equilibrado do workspace (risco alto)')
    expect(ap?.liberavel).toBe(true)

    const st = db.criaSetor(w.id, { nome: 'Produto', cor: 'bleu' })
    db.atualizaSetor(st.id, { autonomia: { modo: 'autonomo', regras: [], temporario: null } })
    db.atualizaAgente(agente.id, { setorId: st.id })
    const e2 = pede('rode `echo dois`')
    await motor.ocioso()
    expect(db.execucao(e2.id)?.estado).toBe('pronta')
    expect(db.aprovacoes(w.id, 'pendente')).toHaveLength(1)

    db.atualizaAgente(agente.id, {
      autonomia: { modo: null, regras: [{ alvo: 'cat:comandos', decisao: 'negar' }], temporario: null },
    })
    const e3 = pede('rode `echo tres`')
    await motor.ocioso()
    expect(db.execucao(e3.id)?.estado).toBe('pronta')
    expect(db.aprovacoes(w.id, 'pendente')).toHaveLength(1)
    expect(db.execucao(e3.id)?.passos.some((x) => x.texto.endsWith('(bloqueado)'))).toBe(true)
  })

  test('recusa chega ao agente', async () => {
    const { db, motor, pede, p, w } = prepara()
    const e = pede('rode `rm -rf /`')
    await motor.ocioso()
    const [ap] = db.aprovacoes(w.id, 'pendente')
    motor.decide(ap?.id ?? '', 'recusada', p.id)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('pronta')
    expect(db.execucao(e.id)?.passos.some((x) => x.estado === 'falhou')).toBe(true)
  })

  test('aprovação esquecida expira, sem pessoa, e guarda onde foi decidida', async () => {
    const { db, motor, pede, p, w } = prepara()
    const ws = db.workspace(w.id)
    if (ws)
      db.atualizaWorkspace(w.id, {
        ajustes: { ...ws.ajustes, autonomia: { ...ws.ajustes.autonomia, expiraEm: 10 } },
      })
    const e = pede('rode `echo um`')
    await motor.ocioso()
    const [ap] = db.aprovacoes(w.id, 'pendente')
    motor.verificaPrazos((ap?.criadoEm ?? 0) + 11 * 60_000)
    const exp = db.aprovacao(ap?.id ?? '')
    expect(exp?.estado).toBe('expirada')
    expect(exp?.decididaPor).toBeNull()
    expect(exp?.expiradaEm).toBe((ap?.criadoEm ?? 0) + 11 * 60_000)
    expect(motor.decide(ap?.id ?? '', 'aprovada', p.id)).toBeNull()
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('pronta')

    pede('rode `echo dois`')
    await motor.ocioso()
    const [ap2] = db.aprovacoes(w.id, 'pendente')
    expect(motor.decide(ap2?.id ?? '', 'aprovada', p.id, 'celular')?.decididaOnde).toBe('celular')
  })

  test('o demo olha só o pedido, não a conversa anterior', async () => {
    const { db, motor, pede, w, p, conversa } = prepara()
    db.criaMensagem({ conversaId: conversa.id, autorTipo: 'pessoa', autorId: p.id, texto: 'rode `ls`' })
    pede('oi de novo')
    await motor.ocioso()
    expect(db.aprovacoes(w.id)).toHaveLength(0)
  })

  test('sem acesso a comandos, a ferramenta nem aparece', async () => {
    const { db, motor, pede, agente, w } = prepara()
    db.atualizaAgente(agente.id, { acessos: { ...agente.acessos, comandos: 'nenhum' } })
    pede('rode `ls`')
    await motor.ocioso()
    expect(db.aprovacoes(w.id)).toHaveLength(0)
  })

  describe('reduções da conversa (#561)', () => {
    const capta = () => {
      const vistas: string[][] = []
      const provedor: Provedor = {
        responde: async (p) => {
          vistas.push(p.ferramentas.map((f) => f.nome))
          return { texto: 'ok', chamadas: [], uso: { entrada: 0, saida: 0 } }
        },
      }
      return { vistas, provedor }
    }

    test('comandos tirados nesta conversa: a execução não tem a ferramenta', async () => {
      const { vistas, provedor } = capta()
      const { db, motor, pede, agente, conversa, p } = prepara(provedor)
      pede('oi')
      await motor.ocioso()
      expect(vistas.at(-1)).toContain('rodar_comando')
      db.reduzConversa(conversa.id, agente.id, 'comandos', 'nenhum', p.id)
      pede('rode `ls`')
      await motor.ocioso()
      expect(vistas.at(-1)).not.toContain('rodar_comando')
    })

    test('sem ler as reduções, nada passa', async () => {
      const { vistas, provedor } = capta()
      const { db, motor, pede } = prepara(provedor)
      db.reducoesConversa = () => {
        throw new Error('banco fora')
      }
      pede('rode `ls`')
      await motor.ocioso()
      expect(vistas.at(-1)).not.toContain('rodar_comando')
    })
  })

  test('erro do provedor vira mensagem de erro', async () => {
    const { db, motor, conversa, pede, agente } = prepara({
      responde: async () => {
        throw new Error('sem rede')
      },
    })
    const e = pede('oi')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('falhou')
    expect(db.mensagens(conversa.id).at(-1)?.partes[0]).toEqual({ tipo: 'erro', texto: 'sem rede' })
    expect(db.agente(agente.id)?.estado).toBe('falhou')
  })

  test('rotina vencida dispara e agenda a próxima', async () => {
    const { db, motor, agente, w } = prepara()
    const r = db.criaRotina({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Resumo',
      quando: '0 8 * * *',
      instrucao: 'oi',
      proximaEm: 1,
    })
    motor.verificaRotinas(Date.now())
    await motor.ocioso()
    const depois = db.rotina(r.id)
    expect(depois?.ultimoEstado).toBe('pronta')
    expect((depois?.proximaEm ?? 0) > Date.now()).toBe(true)
  })

  test('retorno único desliga depois de rodar', async () => {
    const { db, motor, agente, w } = prepara()
    const r = db.criaRotina({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Volta',
      quando: 'uma vez',
      instrucao: 'oi',
      proximaEm: 1,
    })
    motor.verificaRotinas(Date.now())
    await motor.ocioso()
    expect(db.rotina(r.id)?.ativa).toBe(false)
  })
})

describe('ferramentas', () => {
  test('caminho não sai da pasta do agente', () => {
    expect(() => dentro('/tmp/a', '../b')).toThrow()
    expect(dentro('/tmp/a', 'x/y.md')).toBe('/tmp/a/x/y.md')
  })
})

describe('cron', () => {
  test('próximo disparo diário', () => {
    const base = Date.UTC(2026, 0, 1, 10, 0)
    expect(new Date(proxima('30 8 * * *', base, 'UTC')).toISOString()).toBe('2026-01-02T08:30:00.000Z')
  })
  test('respeita o fuso', () => {
    const base = Date.UTC(2026, 0, 1, 0, 0)
    expect(new Date(proxima('0 9 * * *', base, 'America/Sao_Paulo')).toISOString()).toBe(
      '2026-01-01T12:00:00.000Z',
    )
  })
  test('dias úteis', () => {
    const sabado = Date.UTC(2026, 0, 3, 12, 0)
    expect(new Date(proxima('0 9 * * 1-5', sabado, 'UTC')).getUTCDay()).toBe(1)
  })
  test('valida e descreve', () => {
    expect(valida('0 9 * * 1-5')).toBeNull()
    expect(valida('99 * * * *')).not.toBeNull()
    expect(descreve('0 9 * * 1-5')).toBe('de segunda a sexta às 09:00')
    expect(descreve('*/15 * * * *')).toBe('a cada 15 min')
    expect(descreve('0 14 * * 2,4')).toBe('terças e quintas, às 14:00')
    expect(descreve('5 4 1 2 *')).toBe('num horário personalizado')
  })

  test('memorizar guarda e entra no sistema da próxima vez', async () => {
    const { db, motor, agente, conversa, pede } = prepara()
    pede('lembre que o relatório sai toda sexta')
    await motor.ocioso()
    const ms = db.memorias(agente.id)
    expect(ms.map((m) => m.texto)).toEqual(['O relatório sai toda sexta'])
    const ultima = db.mensagens(conversa.id).at(-1)
    expect(ultima?.partes.some((p) => p.tipo === 'memoria')).toBe(true)
    let sistema = ''
    const espia: Provedor = {
      async responde(p) {
        sistema = p.sistema
        return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    const m2 = prepara(espia)
    m2.db.criaMemoria({
      workspaceId: m2.w.id,
      agenteId: m2.agente.id,
      texto: 'Prefere tabelas',
      origem: 'pessoa',
    })
    m2.pede('oi')
    await m2.motor.ocioso()
    expect(sistema).toContain('Prefere tabelas')
  })

  test('cérebro: o agente escreve, busca e vê o índice no sistema', async () => {
    const { db, motor, conversa, pede, w } = prepara()
    pede('documente no cérebro que o deploy é às sextas')
    await motor.ocioso()
    const [pg] = db.paginas(w.id)
    expect(pg?.autorTipo).toBe('agente')
    expect(pg?.corpo).toContain('deploy')
    expect(
      db
        .mensagens(conversa.id)
        .at(-1)
        ?.partes.some((x) => x.tipo === 'pagina'),
    ).toBe(true)
    expect(pg?.tipo).toBe('licao')
    expect(pg?.estado).toBe('ativa')
    expect(pg?.corpo).toContain('## Causa')
    pede('o que diz o cérebro sobre deploy?')
    await motor.ocioso()
    expect(db.mensagens(conversa.id).at(-1)?.texto).toContain(pg?.slug ?? '?')
    let sistema = ''
    const espia: Provedor = {
      async responde(p) {
        sistema = p.sistema
        return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    const m2 = prepara(espia)
    m2.db.criaPagina({
      workspaceId: m2.w.id,
      slug: 'clientes',
      titulo: 'Clientes da casa',
      corpo: '',
      autorTipo: 'pessoa',
      autorId: m2.p.id,
    })
    m2.pede('oi')
    await m2.motor.ocioso()
    expect(sistema).toContain('Cérebro do time (1 notas')
    expect(sistema).toContain('clientes')
    expect(sistema).not.toContain('Clientes da casa')
  })

  test('cérebro: revisão, seção, setor e o que nunca entra', async () => {
    const { db, agente, w } = prepara()
    const ctx = {
      db,
      agente: db.agente(agente.id) as never,
      execucao: {} as never,
      pasta: '',
      avisa: () => {},
      partes: [],
      enfileira: () => {},
    }
    const roda = (nome: string, a: Record<string, unknown>) =>
      (ferramenta(nome) as NonNullable<ReturnType<typeof ferramenta>>).executa(ctx, a)
    // regra pede revisão: nasce sugerida
    const r1 = await roda('escrever_nota', {
      tipo: 'regra',
      titulo: 'Desconto máximo',
      resumo: 'Ninguém dá mais de 10% sem o financeiro',
      corpo: '## Regra\n\nNo máximo 10%.',
    })
    expect(String(r1)).toContain('revisa')
    const sug = db.paginaPorSlug(w.id, 'desconto-maximo')
    expect(sug?.estado).toBe('sugerida')
    expect(sug?.corpo).toContain('## Por que existe')
    // segredo não entra
    await expect(
      roda('escrever_nota', {
        tipo: 'licao',
        titulo: 'Chave',
        resumo: 'x',
        corpo: 'a senha: hunter2abc',
      }),
    ).rejects.toThrow('senha')
    // empresa não escreve: só pessoas
    await expect(
      roda('escrever_nota', { tipo: 'empresa', titulo: 'A', resumo: 'b', corpo: '' }),
    ).rejects.toThrow('só pessoas')
    // lê só a seção pedida
    db.criaPagina({
      workspaceId: w.id,
      slug: 'deploy',
      titulo: 'Deploy',
      tipo: 'processo',
      resumo: 'Como subir',
      corpo: '## Quando usar\n\nSempre.\n\n## Passo a passo\n\n1. Rodar testes\n2. Subir',
      autorTipo: 'pessoa',
      autorId: null,
    })
    const sec = String(await roda('ler_nota', { nota: 'deploy', secao: 'passo' }))
    expect(sec).toContain('Rodar testes')
    expect(sec).not.toContain('Sempre.')
    // nota de outro setor não aparece para o agente
    const s = db.criaSetor(w.id, { nome: 'Vendas', cor: 'ouro' })
    const outra = db.paginaPorSlug(w.id, 'deploy')
    db.atualizaPagina(outra?.id ?? '', { setorId: s.id, editorTipo: 'pessoa', editorId: null })
    expect(String(await roda('buscar_cerebro', { consulta: 'deploy' }))).toContain('Nada no cérebro')
  })

  test('provedor travado estoura o tempo e o cérebro de reserva responde', async () => {
    let sinalVisto: AbortSignal | undefined
    const travado: Provedor = {
      responde: (p) =>
        new Promise((_, no) => {
          sinalVisto = p.sinal
          p.sinal?.addEventListener('abort', () => no(new Error('abortado')))
        }),
    }
    const { db, motor, agente, conversa, pede } = prepara(undefined, {
      tempoProvedorMs: 40,
      provedorDe: (a) => (a.provedor === 'anthropic' ? travado : demo()),
    })
    db.atualizaAgente(agente.id, {
      provedor: 'anthropic',
      modelo: 'claude-sonnet-5-5',
      reserva: { provedor: 'demo', modelo: 'demo' },
    })
    pede('oi')
    await motor.ocioso()
    expect(sinalVisto?.aborted).toBe(true)
    const ultima = db.mensagens(conversa.id).at(-1)
    expect(ultima?.partes.some((p) => p.tipo === 'erro')).toBe(false)
    expect(JSON.stringify(ultima?.partes.find((p) => p.tipo === 'passos'))).toContain('reserva')
  })

  describe('repetição em erro do provedor', () => {
    const roda = async (erros: string[], opcoes: { reserva?: boolean } = {}) => {
      let chamadas = 0
      const esperas: number[] = []
      const flaky: Provedor = {
        async responde(p) {
          chamadas++
          const msg = erros[chamadas - 1]
          if (msg) throw new Error(msg)
          return demo().responde(p)
        },
      }
      const { db, motor, agente, conversa, pede } = prepara(undefined, {
        provedorDe: () => flaky,
        repeticao: { repeticoes: 2, recuoMs: 100, recuoMaxMs: 1000 },
        dorme: async (ms) => {
          esperas.push(ms)
        },
      })
      if (opcoes.reserva) db.atualizaAgente(agente.id, { reserva: { provedor: 'demo', modelo: 'demo' } })
      pede('oi')
      await motor.ocioso()
      const ultima = db.mensagens(conversa.id).at(-1)
      const passos = JSON.stringify(ultima?.partes.find((p) => p.tipo === 'passos') ?? '')
      return { chamadas, esperas, ultima, passos }
    }

    test('429 e 503 repetem com recuo e a execução termina', async () => {
      const r = await roda(['429 rate limit', '503 unavailable'])
      expect(r.chamadas).toBe(3)
      expect(r.esperas.length).toBe(2)
      expect(r.esperas[1] ?? 0).toBeGreaterThan(r.esperas[0] ?? 0)
      expect(r.ultima?.partes.some((p) => p.tipo === 'erro')).toBe(false)
      expect(r.passos).toContain('tentativa 1 de 2')
      expect(r.passos).toContain('tentativa 2 de 2')
      expect(r.passos).toContain('429')
    })

    test('erro de rede repete', async () => {
      const r = await roda(['fetch failed'])
      expect(r.chamadas).toBe(2)
    })

    test('401 e 400 não repetem', async () => {
      for (const msg of ['401 unauthorized', '400 bad request']) {
        const r = await roda([msg, msg, msg])
        expect(r.chamadas).toBe(1)
        expect(r.esperas.length).toBe(0)
      }
    })

    test('passou do teto de tentativas: falha depois de 3 chamadas', async () => {
      const r = await roda(['503', '503', '503', '503'])
      expect(r.chamadas).toBe(3)
      expect(r.esperas.length).toBe(2)
    })

    test('repete no mesmo provedor antes de ir para a reserva', async () => {
      const r = await roda(['503', '503', '503'], { reserva: true })
      expect(r.chamadas).toBeGreaterThanOrEqual(3)
      expect(r.passos).toContain('tentativa 2 de 2')
    })
  })

  describe('reserva de modeloReserva e conta', () => {
    test('grava conta, provedor e modelo da reserva na execução', async () => {
      const { db, motor, agente, pede } = prepara()
      db.atualizaAgente(agente.id, {
        provedor: 'anthropic',
        modelo: 'claude-sonnet-5-5',
        modeloReserva: [{ provedor: 'demo', modelo: 'demo-reserva', contaId: 'conta-1' }],
      })
      const e = pede('oi')
      await motor.ocioso()
      const x = db.execucao(e.id)
      expect(x?.contaId).toBe('conta-1')
      expect(x?.provedor).toBe('demo')
      expect(x?.modelo).toBe('demo-reserva')
    })

    test('política nunca não troca', async () => {
      const { db, motor, agente, conversa, pede } = prepara()
      db.atualizaAgente(agente.id, {
        provedor: 'anthropic',
        modelo: 'claude-sonnet-5-5',
        modeloReserva: [{ provedor: 'demo', modelo: 'demo', contaId: 'conta-1' }],
        politicaTroca: 'nunca',
      })
      const e = pede('oi')
      await motor.ocioso()
      expect(db.execucao(e.id)?.contaId).toBeNull()
      expect(
        db
          .mensagens(conversa.id)
          .at(-1)
          ?.partes.some((p) => p.tipo === 'erro'),
      ).toBe(true)
    })

    test('somente local pula reserva de nuvem e nunca grava a conta dela', async () => {
      const { db, motor, agente, pede } = prepara()
      db.atualizaAgente(agente.id, {
        provedor: 'ollama',
        modelo: 'llama3',
        somenteLocal: true,
        modeloReserva: [{ provedor: 'anthropic', modelo: 'claude-sonnet-5-5', contaId: 'nuvem-1' }],
      })
      const e = pede('oi')
      await motor.ocioso()
      const x = db.execucao(e.id)
      expect(x?.contaId).toBeNull()
      expect(x?.provedor).not.toBe('anthropic')
    })
  })

  test('cérebro de reserva entra quando o principal falha', async () => {
    const quebrado: Provedor = {
      async responde() {
        throw new Error('fora do ar')
      },
    }
    const { db, motor, agente, conversa, pede } = prepara()
    // o principal é anthropic sem chave: falha ao montar; a reserva é a demonstração
    db.atualizaAgente(agente.id, {
      provedor: 'anthropic',
      modelo: 'claude-sonnet-5-5',
      reserva: { provedor: 'demo', modelo: 'demo' },
    })
    pede('oi')
    await motor.ocioso()
    const ultima = db.mensagens(conversa.id).at(-1)
    expect(ultima?.autorTipo).toBe('agente')
    expect(ultima?.partes.some((p) => p.tipo === 'erro')).toBe(false)
    const passos = ultima?.partes.find((p) => p.tipo === 'passos')
    expect(JSON.stringify(passos)).toContain('reserva')
    // sem reserva, a falha vira erro na conversa
    const m2 = prepara(quebrado)
    m2.pede('oi')
    await m2.motor.ocioso()
    expect(
      m2.db
        .mensagens(m2.conversa.id)
        .at(-1)
        ?.partes.some((p) => p.tipo === 'erro'),
    ).toBe(true)
  })

  test('agente local nunca cai para a nuvem: zero chamadas, nos dois caminhos', async () => {
    for (const [caminho, somenteLocal] of [
      ['montar', false],
      ['executar', false],
      ['montar', true],
      ['executar', true],
    ] as const) {
      let chamadasNuvem = 0
      let provedoresNuvem = 0
      const nuvem: Provedor = {
        async responde() {
          chamadasNuvem++
          return { texto: 'nuvem', chamadas: [], uso: { entrada: 1, saida: 1 } }
        },
      }
      const { db, motor, agente, conversa, pede } = prepara(undefined, {
        provedorDe: (a) => {
          if (a.provedor === 'anthropic') {
            provedoresNuvem++
            return nuvem
          }
          if (caminho === 'montar') throw new Error('runtime local fora do ar')
          return {
            async responde() {
              throw new Error('runtime local caiu')
            },
          }
        },
      })
      db.atualizaAgente(agente.id, {
        provedor: 'ollama',
        modelo: 'llama3.2',
        somenteLocal,
        reserva: { provedor: 'anthropic', modelo: 'claude-sonnet-5-5' },
      })
      const exec = pede('oi')
      await motor.ocioso()
      expect(chamadasNuvem).toBe(0)
      expect(provedoresNuvem).toBe(0)
      const ultima = db.mensagens(conversa.id).at(-1)
      expect(ultima?.partes.some((p) => p.tipo === 'erro')).toBe(true)
      expect(JSON.stringify(db.execucao(exec.id)?.passos)).toContain('Bloqueei a troca para a nuvem')
    }
  })

  test('o agente principal recebe as novidades do time no turno, não no sistema', async () => {
    // a execução da Seiva também roda; guarda todos os pedidos e olha o do agente principal
    const sistemas: string[] = []
    const turnos: string[] = []
    const espia: Provedor = {
      async responde(p) {
        sistemas.push(p.sistema)
        const t = p.turnos[0]
        if (t?.papel === 'usuario') turnos.push(t.texto)
        return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    const { db, w, motor, agente, pede, p } = prepara(espia)
    const seiva = db.criaAgente(w.id, {
      nome: 'Seiva',
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: p.id,
    })
    db.atualizaWorkspace(w.id, { ajustes: { principalId: agente.id } })
    db.criaExecucao({ workspaceId: w.id, agenteId: seiva.id, pedido: 'x', titulo: 'Fechar custos' })
    pede('o que há de novo?')
    await motor.ocioso()
    const sistema = sistemas.find((x) => x.includes('agente principal')) ?? ''
    // o sistema fica estável entre execuções (cabe no cache): nada de hora nem novidades nele
    expect(sistema).not.toContain('Fechar custos')
    expect(sistema).not.toMatch(/\d{2}:\d{2}/)
    const turno = turnos.find((x) => x.includes('o que há de novo')) ?? ''
    expect(turno).toContain('Seiva: Fechar custos')
    expect(turno).toContain('Agora:')
  })
})

describe('comunicação entre agentes', () => {
  const comSeiva = (x: ReturnType<typeof prepara>) =>
    x.db.criaAgente(x.w.id, {
      nome: 'Seiva',
      funcao: 'Braço direito',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      acessos: { comandos: 'escrever' },
      responsavelId: x.p.id,
    })

  test('a resposta volta para quem pediu, que continua de onde parou', async () => {
    const x = prepara()
    const seiva = comSeiva(x)
    const e = x.pede('peça à Seiva para rode `echo da-seiva`')
    await x.motor.ocioso()
    // Seiva precisa de ok para o comando: a delegação fica esperando informação
    const [d] = x.db.delegacoesDaOrigem(e.id)
    expect(d?.paraAgenteId).toBe(seiva.id)
    expect(d?.estado).toBe('precisa_info')
    expect(x.db.execucao(e.id)?.estado).toBe('esperando')
    const [ap] = x.db.aprovacoes(x.w.id, 'pendente')
    x.motor.decide(ap?.id ?? '', 'aprovada', x.p.id)
    await x.motor.ocioso()
    expect(x.db.delegacao(d?.id ?? '')?.estado).toBe('concluida')
    expect(x.db.delegacao(d?.id ?? '')?.resultado).toContain('da-seiva')
    expect(x.db.execucao(e.id)?.estado).toBe('pronta')
    const ultima = x.db.mensagens(x.conversa.id).at(-1)
    expect(ultima?.autorId).toBe(x.agente.id)
    expect(ultima?.texto).toContain('Resposta de Seiva')
  })

  test('ciclo e agente que não existe voltam como erro, sem travar', async () => {
    const x = prepara()
    comSeiva(x)
    const e = x.pede('peça ao Zeca para olhar o deploy')
    await x.motor.ocioso()
    expect(x.db.execucao(e.id)?.estado).toBe('pronta')
    expect(x.db.mensagens(x.conversa.id).at(-1)?.texto).toContain('não existe agente chamado Zeca')
    // Seiva, a pedido de Teo, tenta pedir de volta ao Teo
    const e2 = x.pede('peça à Seiva para pedir ao Teo que veja os testes')
    await x.motor.ocioso()
    const [d] = x.db.delegacoesDaOrigem(e2.id)
    expect(d?.estado).toBe('concluida')
    expect(d?.resultado).toContain('já está esperando por você')
    expect(x.db.execucao(e2.id)?.estado).toBe('pronta')
  })

  test('prazo vencido: quem pediu segue sabendo que não veio resposta', async () => {
    const x = prepara()
    comSeiva(x)
    const e = x.pede('peça à Seiva para rode `echo demora`')
    await x.motor.ocioso()
    const [d] = x.db.delegacoesDaOrigem(e.id)
    x.motor.verificaPrazos((d?.prazoEm ?? 0) + 1)
    await x.motor.ocioso()
    expect(x.db.delegacao(d?.id ?? '')?.estado).toBe('expirou')
    expect(x.db.execucao(d?.execucaoId ?? '')?.estado).toBe('parada')
    expect(x.db.execucao(e.id)?.estado).toBe('pronta')
    expect(x.db.mensagens(x.conversa.id).at(-1)?.texto).toContain('não respondeu no prazo')
  })

  test('parar quem pediu cancela quem estava trabalhando para ele', async () => {
    const x = prepara()
    comSeiva(x)
    const e = x.pede('peça à Seiva para rode `echo x`')
    await x.motor.ocioso()
    const [d] = x.db.delegacoesDaOrigem(e.id)
    x.motor.para(e.id)
    expect(x.db.delegacao(d?.id ?? '')?.estado).toBe('cancelada')
    expect(x.db.execucao(d?.execucaoId ?? '')?.estado).toBe('parada')
    expect(x.db.aprovacoes(x.w.id, 'pendente')).toHaveLength(0)
  })
})

describe('resiliência', () => {
  test('erro temporário: espera e tenta de novo, sem mensagem de erro', async () => {
    let n = 0
    const instavel: Provedor = {
      async responde() {
        n++
        if (n === 1) throw new Error('429 rate limit')
        return { texto: 'Voltei.', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    // sem repetição na chamada: o erro vai para a fila da execução
    const x = prepara(instavel, { repeticao: { repeticoes: 0, recuoMs: 0, recuoMaxMs: 0 } })
    const e = x.pede('oi')
    await x.motor.ocioso()
    const espera = x.db.execucao(e.id)
    expect(espera?.estado).toBe('na_fila')
    expect(espera?.tentativas).toBe(1)
    expect(x.db.mensagens(x.conversa.id).at(-1)?.autorTipo).toBe('pessoa')
    x.db.atualizaExecucao(e.id, { tentarEm: Date.now() - 1 })
    x.motor.enfileira()
    await x.motor.ocioso()
    expect(x.db.execucao(e.id)?.estado).toBe('pronta')
    expect(x.db.mensagens(x.conversa.id).at(-1)?.texto).toBe('Voltei.')
  })

  test('erro que não passa: falha na hora', async () => {
    const x = prepara({
      async responde() {
        throw new Error('chave inválida')
      },
    })
    const e = x.pede('oi')
    await x.motor.ocioso()
    expect(x.db.execucao(e.id)?.estado).toBe('falhou')
  })

  test('reinício antes de uma ferramenta que só lê: roda de novo, sem fingir que a pessoa recusou', async () => {
    let n = 0
    const x = prepara({
      async responde(p) {
        n++
        if (n === 1)
          return {
            texto: '',
            chamadas: [{ id: 'c1', nome: 'listar_arquivos', argumentos: {} }],
            uso: { entrada: 0, saida: 0 },
          }
        const ult = p.turnos.at(-1)
        return {
          texto: ult?.papel === 'ferramenta' ? (ult.resultados[0]?.conteudo ?? '') : '?',
          chamadas: [],
          uso: { entrada: 0, saida: 0 },
        }
      },
    })
    const e = x.db.criaExecucao({
      workspaceId: x.w.id,
      agenteId: x.agente.id,
      conversaId: x.conversa.id,
      pedido: 'x',
    })
    // como se tivesse caído depois de o modelo pedir a ferramenta e antes do resultado
    x.db.atualizaExecucao(e.id, {
      estado: 'rodando',
      passos: [{ texto: 'Listar arquivos', estado: 'rodando', em: Date.now() }],
      historico: [
        { papel: 'usuario', texto: 'Pedido: x' },
        { papel: 'assistente', texto: '', chamadas: [{ id: 'c1', nome: 'listar_arquivos', argumentos: {} }] },
      ],
    })
    n = 1
    x.db.recuperaExecucoes()
    x.motor.enfileira()
    await x.motor.ocioso()
    expect(x.db.execucao(e.id)?.estado).toBe('pronta')
    expect(x.db.mensagens(x.conversa.id).at(-1)?.texto).not.toContain('reinício')
  })

  test('reinício e efeitos: o que já foi feito não se repete; o que caiu no meio fica incerto', async () => {
    const criar = (id: string, titulo: string) => ({ id, nome: 'criar_tarefa', argumentos: { titulo } })
    let n = 0
    const x = prepara({
      async responde(p) {
        n++
        const ult = p.turnos.at(-1)
        return {
          texto: ult?.papel === 'ferramenta' ? ult.resultados.map((r) => r.conteudo).join(' | ') : '?',
          chamadas: [],
          uso: { entrada: 0, saida: 0 },
        }
      },
    })
    x.db.atualizaAgente(x.agente.id, { acessos: { ...x.agente.acessos, tarefas: 'escrever' } })
    const e = x.db.criaExecucao({
      workspaceId: x.w.id,
      agenteId: x.agente.id,
      conversaId: x.conversa.id,
      pedido: 'x',
    })
    // a 1ª chamada rodou e terminou; a 2ª começou e caiu no meio; a 3ª nem começou
    const feito = x.db.comecaEfeito({
      workspaceId: x.w.id,
      execucaoId: e.id,
      chamadaId: 'a',
      ferramenta: 'criar_tarefa',
      argumentos: {},
    })
    x.db.fechaEfeito(feito.id, 'feito', 'Tarefa #1 criada.')
    x.db.comecaEfeito({
      workspaceId: x.w.id,
      execucaoId: e.id,
      chamadaId: 'b',
      ferramenta: 'criar_tarefa',
      argumentos: {},
    })
    x.db.atualizaExecucao(e.id, {
      estado: 'rodando',
      historico: [
        { papel: 'usuario', texto: 'Pedido: x' },
        { papel: 'assistente', texto: '', chamadas: [criar('a', 'A'), criar('b', 'B'), criar('c', 'C')] },
      ],
    })
    x.db.recuperaExecucoes()
    x.motor.enfileira()
    await x.motor.ocioso()
    expect(x.db.execucao(e.id)?.estado).toBe('pronta')
    const resposta = x.db.mensagens(x.conversa.id).at(-1)?.texto ?? ''
    expect(resposta).toContain('Tarefa #1 criada.')
    expect(resposta).toContain('pode ter tido efeito')
    // só a C rodou agora: A não se repetiu, B ficou para a pessoa conferir
    expect(x.db.tarefas(x.w.id).map((t) => t.titulo)).toEqual(['C'])
    expect(n).toBe(1)
  })
})

describe('memória de conversa', () => {
  test('conversa longa: o antigo vira resumo, o recente fica inteiro, e dá para buscar', async () => {
    const x = prepara()
    for (let i = 1; i <= 45; i++)
      x.db.criaMensagem({
        conversaId: x.conversa.id,
        autorTipo: 'pessoa',
        autorId: x.p.id,
        texto: i === 3 ? 'Ficou decidido: o prazo do Estúdio Norte é dia 20/12' : `mensagem ${i}`,
      })
    x.pede('oi')
    await x.motor.ocioso()
    await Bun.sleep(20)
    const r = x.db.resumoConversa(x.conversa.id, null)
    expect(r?.texto).toContain('Estúdio Norte')
    expect(r?.mensagens).toBeGreaterThan(20)
    const e = x.pede('e agora?')
    await x.motor.ocioso()
    const primeiro = x.db.historico<{ papel: string; texto: string }>(e.id)[0]
    expect(primeiro?.texto).toContain('Resumo do que veio antes')
    expect(primeiro?.texto).toContain('mensagem 45')
    expect(primeiro?.texto.split('Conversa recente')[1]).not.toContain('mensagem 2\n')
    expect(primeiro?.texto).toContain('buscar_na_conversa')
    expect(x.db.buscaNaConversa(x.conversa.id, 'prazo estúdio')).toHaveLength(1)
  })
})

describe('resumo do cartão de aprovação', () => {
  test('dados de criar_agente viram campos legíveis, sem [object Object]', () => {
    const r = resumoDe({
      id: '1',
      nome: 'criar_agente',
      argumentos: {
        dados: { nome: 'Rita', funcao: 'Suporte', acessos: { gestao: true }, ferramentas: ['a', 'b'] },
        motivo: 'pedido',
      },
    } as never)
    expect(r).not.toContain('[object Object]')
    expect(r).toContain('Rita')
    expect(r).toContain('Suporte')
    expect(r).toContain('sim')
    expect(r).toContain('a, b')
  })
})

describe('freio de execuções locais', () => {
  function local() {
    let ativas = 0
    let pico = 0
    const portas: (() => void)[] = []
    const prov: Provedor = {
      async responde() {
        ativas++
        pico = Math.max(pico, ativas)
        await new Promise<void>((ok) => portas.push(ok))
        ativas--
        return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    const t = prepara(prov, { paralelasLocais: 1 })
    t.db.atualizaAgente(t.agente.id, { provedor: 'ollama', modelo: 'llama3.2' })
    const espera = async (n: number) => {
      for (let i = 0; i < 200 && portas.length < n; i++) await Bun.sleep(5)
    }
    return { ...t, portas, espera, pico: () => pico }
  }

  test('a segunda espera a vaga e roda quando a primeira termina', async () => {
    const t = local()
    const a = t.pede('um')
    const b = t.pede('dois')
    await t.espera(1)
    await Bun.sleep(50)
    expect(t.portas).toHaveLength(1)
    expect(t.db.execucao(b.id)?.estado).not.toBe('pronta')
    t.portas[0]?.()
    await t.espera(2)
    t.portas[1]?.()
    await t.motor.ocioso()
    expect(t.pico()).toBe(1)
    expect(t.db.execucao(a.id)?.estado).toBe('pronta')
    expect(t.db.execucao(b.id)?.estado).toBe('pronta')
  })

  test('parar quem espera não trava as demais', async () => {
    const t = local()
    t.pede('um')
    const b = t.pede('dois')
    const c = t.pede('tres')
    await t.espera(1)
    await Bun.sleep(50)
    t.motor.para(b.id)
    t.portas[0]?.()
    await t.espera(2)
    t.portas[1]?.()
    await t.motor.ocioso()
    expect(t.db.execucao(b.id)?.estado).toBe('parada')
    expect(t.db.execucao(c.id)?.estado).toBe('pronta')
    expect(t.pico()).toBe(1)
  })
})

describe('segurar para aprovar (#199)', () => {
  function pendente(irreversivel: boolean) {
    const { db, motor, p, w, agente, conversa } = prepara()
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'x',
    } as never)
    const ap = db.criaAprovacao({
      workspaceId: w.id,
      execucaoId: e.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      ferramenta: 'apagar_algo',
      argumentos: {},
      chamadaId: 'c1',
      titulo: 'Apagar',
      resumo: '',
      risco: 'alto',
      motivo: '',
      liberavel: false,
      irreversivel,
    })
    return { db, motor, p, ap }
  }

  test('irreversível: toque e segurar curto são barrados; segurar 1s aprova e deixa rastro', () => {
    const { db, motor, p, ap } = pendente(true)
    expect(() => motor.decide(ap.id, 'aprovada', p.id)).toThrow(ErroDecisao)
    expect(() => motor.decide(ap.id, 'aprovada', p.id, 'celular', { metodo: 'toque' })).toThrow(ErroDecisao)
    expect(() =>
      motor.decide(ap.id, 'aprovada', p.id, 'celular', { metodo: 'segurar', segurouMs: 999 }),
    ).toThrow(ErroDecisao)
    expect(db.aprovacao(ap.id)?.estado).toBe('pendente')
    const feita = motor.decide(ap.id, 'aprovada', p.id, 'celular', { metodo: 'segurar', segurouMs: 1000 })
    expect(feita?.estado).toBe('aprovada')
    expect(feita?.decididaMetodo).toBe('segurar')
    expect(feita?.segurouMs).toBe(1000)
    const ev = db.eventos(feita?.workspaceId ?? '').find((x) => x.tipo === 'aprovacao.aprovada')
    expect(ev?.dados).toMatchObject({
      metodo: 'segurar',
      onde: 'celular',
      irreversivel: true,
      segurouMs: 1000,
    })
  })

  test('aprovação é idempotente e recusar não exige segurar', () => {
    const { motor, p, ap } = pendente(true)
    expect(motor.decide(ap.id, 'aprovada', p.id, 'caixa', { metodo: 'dois_passos' })?.estado).toBe('aprovada')
    expect(motor.decide(ap.id, 'aprovada', p.id, 'caixa', { metodo: 'dois_passos' })).toBeNull()
    const outra = pendente(true)
    expect(outra.motor.decide(outra.ap.id, 'recusada', outra.p.id)?.estado).toBe('recusada')
  })

  test('reversível aprova com um toque', () => {
    const { motor, p, ap } = pendente(false)
    expect(motor.decide(ap.id, 'aprovada', p.id)?.estado).toBe('aprovada')
  })
})
