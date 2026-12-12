import { describe, expect, test } from 'bun:test'
import { criarReator, type InfoReacao } from './reator'
import { temperamento } from './temperamento'

const CAT: InfoReacao[] = [
  { id: 'olha-baixo', grupo: 'olhar', duracao: 1.8 },
  { id: 'comemora', grupo: 'plataforma', duracao: 2.2 },
  { id: 'saltita', grupo: 'corpo', duracao: 2.2 },
  { id: 'pulinho', grupo: 'corpo', duracao: 1.1 },
  { id: 'concorda', grupo: 'plataforma', duracao: 1.6 },
  { id: 'ops', grupo: 'plataforma', duracao: 1.9 },
  { id: 'segue-ponteiro', grupo: 'ponteiro', duracao: 4 },
  { id: 'varre-sala', grupo: 'olhar', duracao: 3.4 },
  { id: 'timido', grupo: 'emocao', duracao: 2.6 },
  { id: 'pensa-rapido', grupo: 'plataforma', duracao: 2 },
  { id: 'confere-lista', grupo: 'plataforma', duracao: 3.2 },
]

function monta(extra = {}) {
  let t = 0
  const filas: { em: number; f: () => void }[] = []
  const r = criarReator({
    agora: () => t,
    aleatorio: () => 0.1,
    catalogo: () => CAT,
    movimentoReduzido: () => false,
    set: (f, ms) => {
      const x = { em: t + ms, f }
      filas.push(x)
      return x
    },
    clear: (h) => {
      const i = filas.indexOf(h as never)
      if (i >= 0) filas.splice(i, 1)
    },
    ...extra,
  })
  const avanca = (ms: number) => {
    t += ms
    for (const x of [...filas])
      if (x.em <= t) {
        filas.splice(filas.indexOf(x), 1)
        x.f()
      }
  }
  const alvo = (expressao = 'neutre') => {
    const tocou: string[] = []
    const el = {} as HTMLElement
    return {
      tocou,
      el,
      a: { el, toca: (id: string) => tocou.push(id), temperamento: () => temperamento('ag', expressao) },
    }
  }
  return { r, avanca, alvo }
}

describe('reator', () => {
  test('evento chega em todos os Brotos do agente; so toca só num', () => {
    const { r, avanca, alvo } = monta()
    const a = alvo()
    const b = alvo()
    r.registra('ag', a.a)
    r.registra('ag', b.a)
    r.reage('ag', 'ops')
    expect([a.tocou, b.tocou]).toEqual([['ops'], ['ops']])
    avanca(9000)
    r.reage('ag', 'ops', { so: b.el, prioridade: 'ponteiro' })
    expect([a.tocou.length, b.tocou.length]).toEqual([1, 2])
  })

  test('prioridade: ocioso e ponteiro não interrompem evento que ainda toca', () => {
    const { r, avanca, alvo } = monta()
    const a = alvo()
    r.registra('ag', a.a)
    r.reage('ag', 'comemora', { prioridade: 'evento' })
    avanca(300)
    r.reage('ag', 'varre-sala', { prioridade: 'ocioso' })
    r.reage('ag', 'segue-ponteiro', { prioridade: 'ponteiro' })
    expect(a.tocou).toEqual(['comemora'])
    avanca(2500)
    r.reage('ag', 'varre-sala', { prioridade: 'ocioso' })
    expect(a.tocou).toEqual(['comemora', 'varre-sala'])
  })

  test('mesma reação só de 8 em 8 s', () => {
    const { r, avanca, alvo } = monta()
    const a = alvo()
    r.registra('ag', a.a)
    r.reage('ag', 'ops')
    avanca(5000)
    r.reage('ag', 'ops')
    expect(a.tocou.length).toBe(1)
    avanca(3100)
    r.reage('ag', 'ops')
    expect(a.tocou.length).toBe(2)
  })

  test('eventos a menos de 1,5 s: a última vence', () => {
    const { r, avanca, alvo } = monta()
    const a = alvo()
    r.registra('ag', a.a)
    r.reage('ag', 'ops')
    avanca(300)
    r.reage('ag', 'concorda')
    avanca(300)
    r.reage('ag', 'olha-baixo')
    expect(a.tocou).toEqual(['ops'])
    avanca(1000)
    expect(a.tocou).toEqual(['ops', 'olha-baixo'])
  })

  test('reação da pessoa no envio vence os eventos do servidor que chegam logo depois (#554)', () => {
    const { r, avanca, alvo } = monta()
    const a = alvo()
    r.registra('ag', a.a)
    expect(r.reage('ag', 'timido', { daPessoa: true })).toBe(true)
    avanca(200)
    r.reage('ag', 'pensa-rapido')
    avanca(300)
    r.reage('ag', 'confere-lista')
    expect(a.tocou).toEqual(['timido'])
    avanca(1500)
    expect(a.tocou).toEqual(['timido'])
    // o elogio toca inteiro (2,6 s) e só então entra o último evento
    avanca(600)
    expect(a.tocou).toEqual(['timido', 'confere-lista'])
  })

  test('reação da pessoa não espera a janela de um evento que acabou de tocar', () => {
    const { r, avanca, alvo } = monta()
    const a = alvo()
    r.registra('ag', a.a)
    r.reage('ag', 'pensa-rapido')
    avanca(300)
    r.reage('ag', 'timido', { daPessoa: true })
    expect(a.tocou).toEqual(['pensa-rapido', 'timido'])
  })

  test('a troca do temperamento vale antes de tocar', () => {
    const { r, alvo } = monta()
    const a = alvo('excite')
    r.registra('ag', a.a)
    r.reage('ag', 'comemora')
    expect(a.tocou).toEqual(['saltita'])
  })

  test('expressão antiga (fora do catálogo) toca direto, sem intervalo', () => {
    const { r, alvo } = monta()
    const a = alvo()
    r.registra('ag', a.a)
    r.reage('ag', 'heureux')
    r.reage('ag', 'heureux')
    expect(a.tocou).toEqual(['heureux', 'heureux'])
  })

  test('movimento reduzido: sem ocioso nem corpo; olhar e plataforma continuam', () => {
    const { r, alvo, avanca } = monta({ movimentoReduzido: () => true })
    const a = alvo()
    r.registra('ag', a.a)
    r.reage('ag', 'varre-sala', { prioridade: 'ocioso' })
    r.reage('ag', 'pulinho')
    expect(a.tocou).toEqual([])
    r.reage('ag', 'ops')
    avanca(2000)
    r.reage('ag', 'olha-baixo')
    expect(a.tocou).toEqual(['ops', 'olha-baixo'])
  })

  test('ultimoEvento guarda quando o agente reagiu a um evento; sair limpa', () => {
    const { r, alvo } = monta()
    const a = alvo()
    const tira = r.registra('ag', a.a)
    r.reage('ag', 'ops')
    expect(r.ultimoEvento('ag')).toBe(0)
    tira()
    expect(r.reage('ag', 'ops')).toBe(false)
  })
})
