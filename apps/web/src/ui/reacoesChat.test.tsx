import { describe, expect, test } from 'bun:test'
import {
  ABRE_OLHOS_MS,
  criarDigitacao,
  enviaComGesto,
  reacaoDoEnvio,
  temElogio,
  temRiso,
} from './reacoesChat'

function relogio() {
  let agora = 0
  let n = 0
  const timers = new Map<number, { em: number; f: () => void }>()
  return {
    set: (f: () => void, ms: number) => {
      timers.set(++n, { em: agora + ms, f })
      return n
    },
    clear: (h: unknown) => void timers.delete(h as number),
    avanca(ms: number) {
      const fim = agora + ms
      for (;;) {
        const prox = [...timers.entries()].filter(([, t]) => t.em <= fim).sort((a, b) => a[1].em - b[1].em)[0]
        if (!prox) break
        timers.delete(prox[0])
        agora = prox[1].em
        prox[1].f()
      }
      agora = fim
    },
  }
}

describe('digitação', () => {
  test('40 teclas em 5 s dão 2 reações', () => {
    const r = relogio()
    const vistas: string[] = []
    const d = criarDigitacao({ reage: (x) => vistas.push(x), set: r.set, clear: r.clear })
    for (let i = 0; i < 40; i++) {
      d.tecla()
      r.avanca(125)
    }
    r.avanca(3000)
    expect(vistas).toEqual(['acompanha-digitacao', 'acompanha-digitacao'])
  })
  test('para 1,5 s depois da última tecla e volta a reagir na próxima', () => {
    const r = relogio()
    const vistas: string[] = []
    const d = criarDigitacao({ reage: (x) => vistas.push(x), set: r.set, clear: r.clear })
    d.tecla()
    r.avanca(10000)
    expect(vistas.length).toBe(1)
    d.tecla()
    expect(vistas.length).toBe(2)
  })
})

describe('riso e elogio', () => {
  test('riso', () => {
    for (const t of ['kkkk', 'haha', 'hahaha ótimo', '😂', 'foi 🤣 demais', 'rsrs'])
      expect(temRiso(t)).toBe(true)
    for (const t of ['kk', 'bahamas', 'tarefa concluída']) expect(temRiso(t)).toBe(false)
  })
  test('elogio', () => {
    for (const t of ['Obrigado!', 'obrigada', 'valeu', 'ótimo trabalho', 'otimo trabalho', '👏'])
      expect(temElogio(t)).toBe(true)
    expect(temElogio('faz isso')).toBe(false)
  })
  test('qual reação no envio', () => {
    expect(reacaoDoEnvio('kkk valeu')).toBe('ri')
    expect(reacaoDoEnvio('valeu')).toBe('timido')
    expect(reacaoDoEnvio('valeu', 'fier')).toBe('orgulhoso')
    expect(reacaoDoEnvio('a'.repeat(401))).toBe('ouve-atento')
    expect(reacaoDoEnvio('oi')).toBe('le-mensagem')
  })
})

describe('acordar e enviar (#579)', () => {
  test('dormindo: o acompanhar espera os olhos abrirem', () => {
    const r = relogio()
    const vistas: string[] = []
    const d = criarDigitacao({ reage: (x) => vistas.push(x), acorda: () => true, set: r.set, clear: r.clear })
    d.tecla()
    expect(vistas).toEqual([])
    r.avanca(ABRE_OLHOS_MS)
    expect(vistas).toEqual(['acompanha-digitacao'])
  })
  test('para (campo desmontado) cancela o acompanhar que esperava os olhos abrirem', () => {
    const r = relogio()
    const vistas: string[] = []
    const d = criarDigitacao({ reage: (x) => vistas.push(x), acorda: () => true, set: r.set, clear: r.clear })
    d.tecla()
    d.para()
    r.avanca(10000)
    expect(vistas).toEqual([])
  })
  test('envio que dá certo: só o gesto do envio', async () => {
    const vistas: string[] = []
    await enviaComGesto(
      'valeu',
      async () => {},
      (x) => vistas.push(x),
    )
    expect(vistas).toEqual(['timido'])
  })
  test('envio que falha: o Broto faz ops e o erro segue', async () => {
    const vistas: string[] = []
    const falha = enviaComGesto(
      'kkk',
      async () => {
        throw new Error('sem rede')
      },
      (x) => vistas.push(x),
    )
    await expect(falha).rejects.toThrow('sem rede')
    expect(vistas).toEqual(['ri', 'ops'])
  })
})
