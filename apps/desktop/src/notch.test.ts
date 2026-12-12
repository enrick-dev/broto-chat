import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  type EntradaNotch,
  escreveNotch,
  LINHA_MAX_NOTCH,
  leEntradaNotch,
  leSaidaNotch,
  type MotivoErroNotch,
  type ResultadoDecisaoNotch,
} from '@broto/tipos'
import {
  type AcaoNotch,
  LeitorDeLinhas,
  levaAcaoDoNotch,
  notchLigado,
  PonteNotch,
  type ProcessoNotch,
  perguntaTemNotch,
  processoDoAjudante,
} from './notch'

const pastaNotch = join(import.meta.dir, '..', 'notch')

interface Invalida {
  linha: string
  motivo: MotivoErroNotch
  recebida?: number
}
interface Lado {
  validas: string[]
  invalidas: Invalida[]
}
const exemplos = JSON.parse(readFileSync(join(pastaNotch, 'protocolo', 'v1.json'), 'utf8')) as {
  versao: number
  entrada: Lado
  saida: Lado
}

describe('protocolo do notch (exemplos compartilhados com o Swift)', () => {
  test('a versão dos exemplos é a do protocolo', () => {
    expect(exemplos.versao).toBe(1)
  })

  for (const [lado, le] of [
    ['entrada', leEntradaNotch],
    ['saida', leSaidaNotch],
  ] as const) {
    for (const linha of exemplos[lado].validas) {
      test(`${lado} aceita ${linha}`, () => {
        const r = le(linha)
        expect(r.ok).toBe(true)
        // escrever de novo dá a mesma mensagem, com v primeiro
        if (r.ok) {
          const escrita = escreveNotch(r.mensagem)
          expect(escrita.startsWith('{"v":1,"tipo":')).toBe(true)
          expect(escrita.endsWith('\n')).toBe(true)
          expect(JSON.parse(escrita)).toEqual(JSON.parse(linha))
        }
      })
    }
    for (const inv of exemplos[lado].invalidas) {
      test(`${lado} recusa (${inv.motivo}) ${inv.linha}`, () => {
        const r = le(inv.linha)
        expect(r.ok).toBe(false)
        if (!r.ok) {
          expect(r.motivo).toBe(inv.motivo)
          expect(r.recebida).toBe(inv.recebida)
        }
      })
    }
  }

  test('linha longa demais é recusada antes de ler', () => {
    const texto = 'a'.repeat(LINHA_MAX_NOTCH)
    const r = leEntradaNotch(`{"v":1,"tipo":"reacao","agente":"Lia","reacao":"entrega","texto":"${texto}"}`)
    expect(r).toEqual({ ok: false, motivo: 'longa' })
  })

  test('texto no limite passa; um a mais não', () => {
    const linha = (n: number) =>
      `{"v":1,"tipo":"reacao","agente":"Lia","reacao":"entrega","texto":"${'é'.repeat(n)}"}`
    expect(leEntradaNotch(linha(280)).ok).toBe(true)
    expect(leEntradaNotch(linha(281)).ok).toBe(false)
  })
})

describe('leitor de linhas', () => {
  test('junta pedaços e separa linhas', () => {
    const linhas: string[] = []
    const l = new LeitorDeLinhas(
      (x) => linhas.push(x),
      () => {},
    )
    l.empurra('{"a":')
    l.empurra('1}\n{"b":2}\r\n\n{"c"')
    l.empurra(':3}\n')
    expect(linhas).toEqual(['{"a":1}', '{"b":2}', '{"c":3}'])
  })

  test('descarta a linha longa inteira, mesmo em pedaços, e segue', () => {
    const linhas: string[] = []
    let longas = 0
    const l = new LeitorDeLinhas(
      (x) => linhas.push(x),
      () => longas++,
      10,
    )
    l.empurra('123456')
    l.empurra('7890123')
    l.empurra('456\nok\n')
    l.empurra('12345678901\nfim\n')
    expect(linhas).toEqual(['ok', 'fim'])
    expect(longas).toBe(2)
  })
})

/** Um ajudante de mentira e um relógio de mentira. */
function montaPonte(opcoes: { abreFalha?: boolean } = {}) {
  let agora = 0
  const esperas: { ms: number; fn: () => void; cancelada: boolean }[] = []
  const registros: string[] = []
  const acoes: AcaoNotch[] = []
  const processos: FalsoProcesso[] = []

  class FalsoProcesso implements ProcessoNotch {
    escritas: string[] = []
    encerrado = false
    private ler: (p: string) => void = () => {}
    private sair: () => void = () => {}
    escreve(t: string) {
      this.escritas.push(t)
    }
    aoLer(fn: (p: string) => void) {
      this.ler = fn
    }
    aoSair(fn: () => void) {
      this.sair = fn
    }
    encerra() {
      this.encerrado = true
      this.sair()
    }
    fala(t: string) {
      this.ler(t)
    }
    cai() {
      this.sair()
    }
    get mensagens() {
      return this.escritas.map((e) => JSON.parse(e))
    }
  }

  const ponte = new PonteNotch({
    inicia: () => {
      if (opcoes.abreFalha) throw new Error('ENOENT')
      const p = new FalsoProcesso()
      processos.push(p)
      return p
    },
    registra: (t) => registros.push(t),
    aoAgir: (a) => acoes.push(a),
    agora: () => agora,
    espera: (ms, fn) => {
      const e = { ms, fn, cancelada: false }
      esperas.push(e)
      return () => {
        e.cancelada = true
      }
    },
  })
  const passa = (ms: number) => {
    agora += ms
  }
  const rodaEspera = () => {
    const e = esperas.find((x) => !x.cancelada)
    if (!e) throw new Error('nenhuma espera')
    e.cancelada = true
    passa(e.ms)
    e.fn()
    return e.ms
  }
  const ultimo = () => processos[processos.length - 1] as FalsoProcesso
  return { ponte, processos, ultimo, registros, acoes, esperas, passa, rodaEspera }
}

const PRONTO = '{"v":1,"tipo":"pronto","versoes":[1]}\n'
const PEDIDOS: EntradaNotch = {
  v: 1,
  tipo: 'pedidos',
  lista: [
    { id: 'ok_1', versao: 'v1aaaaaaaaaaaaaa', agente: 'Lia', texto: 'Mandar o e-mail?', risco: 'baixo' },
    { id: 'ok_2', versao: 'v1bbbbbbbbbbbbbb', agente: 'Max', texto: 'Apagar a pasta', risco: 'alto' },
  ],
}

describe('ponte do notch', () => {
  test('guarda o que mandar até o ajudante ficar pronto e então manda', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia({ v: 1, tipo: 'estado', time: [], pedeVoce: 1 })
    t.ponte.envia({ v: 1, tipo: 'reacao', agente: 'Lia', reacao: 'entrega', texto: 'Pronto' })
    t.ponte.envia(PEDIDOS)
    expect(t.ultimo().escritas).toEqual([])
    t.ultimo().fala(PRONTO)
    expect(t.ponte.estado).toBe('pronta')
    expect(t.ultimo().mensagens.map((m) => m.tipo)).toEqual(['estado', 'pedidos'])
    t.ponte.envia({ v: 1, tipo: 'reacao', agente: 'Lia', reacao: 'falha', texto: 'Deu erro' })
    expect(t.ultimo().escritas.at(-1)?.startsWith('{"v":1,"tipo":"reacao"')).toBe(true)
  })

  test('permitir e recusar voltam com o id e a versão do pedido', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    t.ultimo().fala(
      '{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n{"v":1,"tipo":"recusar","id":"ok_2","versao":"v1bbbbbbbbbbbbbb"}\n',
    )
    t.ultimo().fala('{"v":1,"tipo":"abrir","id":null}\n')
    expect(t.acoes).toEqual([
      { tipo: 'permitir', id: 'ok_1', versao: 'v1aaaaaaaaaaaaaa' },
      { tipo: 'recusar', id: 'ok_2', versao: 'v1bbbbbbbbbbbbbb' },
      { tipo: 'abrir', id: null },
    ])
  })

  test('decisão sobre versão velha não decide e o notch recebe a lista atual (#557)', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    // o agente mudou o pedido enquanto a pessoa olhava o notch
    const nova = { ...PEDIDOS.lista[0], versao: 'v2aaaaaaaaaaaaaa', texto: 'Mandar o e-mail para todos?' }
    t.ponte.envia({ v: 1, tipo: 'pedidos', lista: [nova, PEDIDOS.lista[1]] } as EntradaNotch)
    const antes = t.ultimo().escritas.length
    t.ultimo().fala('{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    t.ultimo().fala('{"v":1,"tipo":"recusar","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    expect(t.acoes).toEqual([])
    expect(t.registros.filter((r) => r.includes('versão velha'))).toHaveLength(2)
    const reenviadas = t.ultimo().mensagens.slice(antes)
    expect(reenviadas.map((m) => m.tipo)).toEqual(['pedidos', 'pedidos'])
    expect(reenviadas[0].lista[0].versao).toBe('v2aaaaaaaaaaaaaa')
    // com a versão nova, decide
    t.ultimo().fala('{"v":1,"tipo":"permitir","id":"ok_1","versao":"v2aaaaaaaaaaaaaa"}\n')
    expect(t.acoes).toEqual([{ tipo: 'permitir', id: 'ok_1', versao: 'v2aaaaaaaaaaaaaa' }])
  })

  test('uma decisão por pedido até o servidor responder (#504)', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    const permitir = '{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n'
    t.ultimo().fala(permitir)
    t.ultimo().fala(permitir)
    t.ultimo().fala('{"v":1,"tipo":"recusar","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    expect(t.acoes).toEqual([{ tipo: 'permitir', id: 'ok_1', versao: 'v1aaaaaaaaaaaaaa' }])
    expect(t.registros.filter((r) => r.includes('outra decisão a caminho'))).toHaveLength(2)
    // a resposta volta ao ajudante e libera o pedido
    t.ponte.resultado('ok_1', 'mudou')
    expect(t.ultimo().mensagens.at(-1)).toEqual({ v: 1, tipo: 'decisao', id: 'ok_1', resultado: 'mudou' })
    t.ultimo().fala(permitir)
    expect(t.acoes).toHaveLength(2)
    // resposta para pedido que não esperava nada não vai ao ajudante
    const antes = t.ultimo().escritas.length
    t.ponte.resultado('ok_2', 'feita')
    expect(t.ultimo().escritas.length).toBe(antes)
  })

  test('pedido que saiu da lista não fica travado', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    t.ultimo().fala('{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    t.ponte.envia({ v: 1, tipo: 'pedidos', lista: [] })
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala('{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    expect(t.acoes).toHaveLength(2)
  })

  test('risco alto não se aprova no notch: permitir vira abrir o app', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    t.ultimo().fala('{"v":1,"tipo":"permitir","id":"ok_2","versao":"v1bbbbbbbbbbbbbb"}\n')
    expect(t.acoes).toEqual([{ tipo: 'abrir', id: 'ok_2' }])
  })

  test('pedido sem versão: nem recusar decide no notch, só abre o app', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia({
      v: 1,
      tipo: 'pedidos',
      lista: [{ id: 'sv_1', versao: 'sem-versao', agente: 'Lia', texto: 'Mandar?', risco: 'alto' }],
    })
    t.ultimo().fala(PRONTO)
    t.ultimo().fala('{"v":1,"tipo":"recusar","id":"sv_1","versao":"sem-versao"}\n')
    t.ultimo().fala('{"v":1,"tipo":"permitir","id":"sv_1","versao":"sem-versao"}\n')
    expect(t.acoes).toEqual([
      { tipo: 'abrir', id: 'sv_1' },
      { tipo: 'abrir', id: 'sv_1' },
    ])
  })

  test('pedido que o app não mandou é ignorado', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    t.ponte.envia({ v: 1, tipo: 'pedidos', lista: [] })
    t.ultimo().fala(
      '{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n{"v":1,"tipo":"abrir","id":"outro"}\n',
    )
    expect(t.acoes).toEqual([])
    expect(t.registros.filter((r) => r.includes('ignorado'))).toHaveLength(2)
  })

  test('versão desconhecida ou linha estranha do ajudante: registra sem a linha e segue', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    t.ultimo().fala('{"v":2,"tipo":"permitir","id":"ok_1"}\nsegredo-qualquer\n')
    t.ultimo().fala('{"v":1,"tipo":"erro","motivo":"versao_desconhecida","recebida":2}\n')
    expect(t.acoes).toEqual([])
    expect(t.ponte.estado).toBe('pronta')
    expect(t.registros).toEqual([
      'Notch: mensagem do ajudante em versão desconhecida (2), ignorada',
      'Notch: mensagem invalida do ajudante, ignorada',
      'Notch: o ajudante recusou a versão 2',
    ])
    expect(t.registros.join(' ')).not.toContain('segredo')
  })

  test('ajudante que não fala a versão 1 desliga o notch sem religar', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ultimo().fala('{"v":1,"tipo":"pronto","versoes":[2]}\n')
    expect(t.ponte.estado).toBe('desligada')
    expect(t.ultimo().encerrado).toBe(true)
    expect(t.esperas).toHaveLength(0)
  })

  test('religa até 3 vezes (1 s, 2 s, 4 s) e desiste em silêncio', () => {
    const t = montaPonte()
    t.ponte.liga()
    const esperas: number[] = []
    for (let i = 0; i < 3; i++) {
      t.ultimo().cai()
      expect(t.ponte.estado).toBe('esperando')
      esperas.push(t.rodaEspera())
    }
    expect(esperas).toEqual([1000, 2000, 4000])
    expect(t.processos).toHaveLength(4)
    t.ultimo().cai()
    expect(t.ponte.estado).toBe('desistiu')
    expect(t.esperas.filter((e) => !e.cancelada)).toHaveLength(0)
    expect(t.processos).toHaveLength(4)
    expect(t.registros.at(-1)).toBe('Notch: o ajudante caiu de novo; o app segue sem notch')
  })

  test('depois de religar, manda de novo o estado guardado', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    t.ultimo().cai()
    t.rodaEspera()
    t.ultimo().fala(PRONTO)
    expect(t.ultimo().mensagens.map((m) => m.tipo)).toEqual(['pedidos'])
  })

  test('60 s de pé zera a contagem', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ultimo().cai()
    t.rodaEspera()
    t.ultimo().cai()
    t.rodaEspera()
    t.passa(60_000)
    t.ultimo().cai()
    expect(t.rodaEspera()).toBe(1000)
  })

  test('religar nas configurações zera a contagem depois de desistir', () => {
    const t = montaPonte()
    t.ponte.liga()
    for (let i = 0; i < 3; i++) {
      t.ultimo().cai()
      t.rodaEspera()
    }
    t.ultimo().cai()
    expect(t.ponte.estado).toBe('desistiu')
    t.ponte.liga()
    expect(t.ponte.estado).toBe('ligando')
    expect(t.processos).toHaveLength(5)
    t.ultimo().cai()
    expect(t.rodaEspera()).toBe(1000)
  })

  test('ajudante que nem abre conta como queda e não derruba o app', () => {
    const t = montaPonte({ abreFalha: true })
    t.ponte.liga()
    for (let i = 0; i < 3; i++) t.rodaEspera()
    expect(t.ponte.estado).toBe('desistiu')
  })

  test('desligar manda encerrar e não religa', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ultimo().fala(PRONTO)
    t.ponte.desliga()
    expect(t.ultimo().mensagens).toEqual([{ v: 1, tipo: 'encerrar' }])
    expect(t.ultimo().encerrado).toBe(true)
    expect(t.ponte.estado).toBe('desligada')
    expect(t.esperas).toHaveLength(0)
  })

  test('desligar durante a espera cancela a religação', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ultimo().cai()
    t.ponte.desliga()
    expect(t.esperas.every((e) => e.cancelada)).toBe(true)
  })
})

// Com o ajudante compilado (`swift build` em apps/desktop/notch, no CI do Mac), a ponte fala com o
// binário de verdade. Sem ele (Linux, Windows), o teste é pulado.
const binario = join(pastaNotch, '.build', 'debug', 'broto-notch')

describe.skipIf(!existsSync(binario))('ponte com o ajudante compilado', () => {
  const pontes: PonteNotch[] = []
  // nenhum ajudante fica vivo depois do teste, nem quando o teste falha
  afterEach(() => {
    for (const p of pontes.splice(0)) p.desliga()
  })

  const montaReal = () => {
    const registros: string[] = []
    const processos: ProcessoNotch[] = []
    const ponte = new PonteNotch({
      inicia: () => {
        const p = processoDoAjudante(binario)
        processos.push(p)
        return p
      },
      registra: (t) => registros.push(t),
      aoAgir: () => {},
      espera: (_ms, fn) => {
        const t = setTimeout(fn, 1)
        return () => clearTimeout(t)
      },
    })
    pontes.push(ponte)
    return { ponte, registros, processos }
  }

  const ate = async (cond: () => boolean) => {
    for (let i = 0; i < 1000 && !cond(); i++) await Bun.sleep(10)
    expect(cond()).toBe(true)
  }

  test(
    'fica pronto, recusa versão desconhecida e encerra',
    async () => {
      const { ponte, registros, processos } = montaReal()
      ponte.liga()
      await ate(() => ponte.estado === 'pronta')
      ponte.envia(PEDIDOS)
      // linha de versão futura, escrita direto no processo
      processos[0]?.escreve('{"v":9,"tipo":"estado"}\n')
      await ate(() => registros.includes('Notch: o ajudante recusou a versão 9'))
      ponte.desliga()
      expect(ponte.estado).toBe('desligada')
      expect(processos).toHaveLength(1)
    },
    { timeout: 20_000 },
  )

  test(
    'cai e é religado',
    async () => {
      const { ponte, registros, processos } = montaReal()
      ponte.liga()
      await ate(() => ponte.estado === 'pronta')
      processos[0]?.encerra()
      await ate(() => processos.length === 2 && ponte.estado === 'pronta')
      expect(registros).toContain('Notch: o ajudante caiu; religando (1 de 3)')
    },
    { timeout: 20_000 },
  )
})

describe('ajuste "Broto no notch" (passo 5)', () => {
  const base = { plataforma: 'darwin', temAjudante: true, escolha: null, temNotch: true }

  test('sem escolha, vem ligado só em Mac com notch', () => {
    expect(notchLigado(base)).toBe(true)
    expect(notchLigado({ ...base, temNotch: false })).toBe(false)
  })

  test('a escolha da pessoa vale nos dois sentidos', () => {
    expect(notchLigado({ ...base, escolha: false })).toBe(false)
    expect(notchLigado({ ...base, temNotch: false, escolha: true })).toBe(true)
  })

  test('fora do Mac ou sem o ajudante no app, nunca liga', () => {
    for (const plataforma of ['win32', 'linux'])
      expect(notchLigado({ ...base, plataforma, escolha: true })).toBe(false)
    expect(notchLigado({ ...base, temAjudante: false, escolha: true })).toBe(false)
  })

  test('pergunta ao ajudante sem ambiente e com prazo; falha conta como sem notch', async () => {
    const vistos: unknown[] = []
    expect(
      await perguntaTemNotch('/app/broto-notch', async (c, a, o) => {
        vistos.push(c, a, o)
        return '1\n'
      }),
    ).toBe(true)
    expect(vistos).toEqual(['/app/broto-notch', ['--tem-notch'], { timeout: 3000, env: {} }])
    expect(await perguntaTemNotch('/x', async () => '0\n')).toBe(false)
    expect(await perguntaTemNotch('/x', async () => 'talvez')).toBe(false)
    expect(
      await perguntaTemNotch('/x', async () => {
        throw new Error('não abriu')
      }),
    ).toBe(false)
  })

  test('desligar encerra o ajudante e ele não volta sozinho', () => {
    let encerrou = 0
    let inicios = 0
    const ponte = new PonteNotch({
      inicia: () => {
        inicios++
        return { escreve() {}, aoLer() {}, aoSair() {}, encerra: () => encerrou++ }
      },
      registra() {},
      aoAgir() {},
      espera: () => () => {},
    })
    ponte.liga()
    ponte.desliga()
    expect(encerrou).toBe(1)
    expect(ponte.estado).toBe('desligada')
    expect(inicios).toBe(1)
  })
})

describe('decisão do notch no servidor (#557, #504)', () => {
  const monta = (respostas: (ResultadoDecisaoNotch | Error)[]) => {
    const chamadas: { id: string; decisao: string; versao: string }[] = []
    const respondidas: [string, ResultadoDecisaoNotch][] = []
    const registros: string[] = []
    let recargas = 0
    const abertos: (string | null)[] = []
    const deps = {
      decide: async (id: string, decisao: 'aprovada' | 'recusada', versao: string) => {
        chamadas.push({ id, decisao, versao })
        const r = respostas.shift() ?? 'feita'
        if (r instanceof Error) throw r
        return r
      },
      responde: (id: string, r: ResultadoDecisaoNotch) => respondidas.push([id, r]),
      recarrega: async () => {
        recargas++
      },
      abre: (id: string | null) => abertos.push(id),
      registra: (t: string) => registros.push(t),
    }
    return { deps, chamadas, respondidas, registros, abertos, recargas: () => recargas }
  }

  test('permitir e recusar vão ao servidor com a versão que a pessoa viu', async () => {
    const t = monta(['feita', 'feita'])
    expect(await levaAcaoDoNotch({ tipo: 'permitir', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('feita')
    expect(await levaAcaoDoNotch({ tipo: 'recusar', id: 'ok_2', versao: 'v9' }, t.deps)).toBe('feita')
    expect(t.chamadas).toEqual([
      { id: 'ok_1', decisao: 'aprovada', versao: 'v1' },
      { id: 'ok_2', decisao: 'recusada', versao: 'v9' },
    ])
    expect(t.respondidas).toEqual([
      ['ok_1', 'feita'],
      ['ok_2', 'feita'],
    ])
    // decidido: a lista nova tira o pedido do notch
    expect(t.recargas()).toBe(2)
    expect(t.abertos).toEqual([])
  })

  test('409 (pedido mudou ou já decidido): o notch diz e recarrega, sem tentar de novo', async () => {
    const t = monta(['mudou'])
    expect(await levaAcaoDoNotch({ tipo: 'permitir', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('mudou')
    expect(t.chamadas).toHaveLength(1)
    expect(t.respondidas).toEqual([['ok_1', 'mudou']])
    expect(t.recargas()).toBe(1)
    expect(t.abertos).toEqual([])
    expect(t.registros).toEqual(['Notch: o pedido mudou ou já foi decidido; recarregando'])
  })

  test('servidor recusa (sessão, permissão): o notch diz, o app abre no pedido', async () => {
    const t = monta(['erro'])
    expect(await levaAcaoDoNotch({ tipo: 'permitir', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('erro')
    expect(t.respondidas).toEqual([['ok_1', 'erro']])
    expect(t.abertos).toEqual(['ok_1'])
  })

  test('falha de rede também libera o notch e abre o app, sem quebrar', async () => {
    const t = monta([new Error('offline')])
    expect(await levaAcaoDoNotch({ tipo: 'recusar', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('erro')
    expect(t.respondidas).toEqual([['ok_1', 'erro']])
    expect(t.abertos).toEqual(['ok_1'])
    expect(t.recargas()).toBe(1)
  })

  test('recarga que falha não trava nada', async () => {
    const t = monta(['feita'])
    t.deps.recarrega = async () => {
      throw new Error('offline')
    }
    expect(await levaAcaoDoNotch({ tipo: 'permitir', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('feita')
    expect(t.registros).toEqual(['Notch: não deu para recarregar os pedidos'])
  })

  test('abrir só abre o app, sem decidir nada', async () => {
    const t = monta([])
    expect(await levaAcaoDoNotch({ tipo: 'abrir', id: 'ok_2' }, t.deps)).toBeNull()
    expect(t.abertos).toEqual(['ok_2'])
    expect(t.chamadas).toEqual([])
  })
})
