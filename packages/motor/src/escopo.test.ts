import { describe, expect, test } from 'bun:test'
import {
  type Acesso,
  type CamadasAutonomia,
  mascaraEmail,
  POLITICA_VAZIA,
  POLITICA_WORKSPACE_PADRAO,
  rotuloSeguro,
} from '@broto/tipos'
import { aplicaReducoes, type EntradaEscopo, escopoEfetivo, reduzEscopo } from './escopo'

const base = (acessos: Record<string, Acesso> = {}, extra: Partial<EntradaEscopo> = {}): EntradaEscopo => ({
  agente: { id: 'ag1', acessos, maquinaId: 'm1' },
  principalId: null,
  conexoes: [
    { id: 'c1', nome: 'GitHub ana.souza@empresa.com', estado: 'ligada' },
    { id: 'c2', nome: 'Gmail', estado: 'ligada' },
    { id: 'c3', nome: 'Notion', estado: 'erro' },
  ],
  maquina: { id: 'm1', nome: 'MacBook da Ana' },
  ...extra,
})

const chaves = (e: EntradaEscopo) => escopoEfetivo(e).pode.map((i) => i.chave)
const ORDEM: Record<Acesso, number> = { nenhum: 0, ler: 1, escrever: 2 }

describe('escopo efetivo da conversa', () => {
  test('pasta, máquina, ferramentas e contas pelo acesso; o resto vai para o que não pode', () => {
    const e = escopoEfetivo(
      base({ arquivos: 'escrever', web: 'ler', computador: 'escrever', 'app:c1': 'ler' }),
    )
    expect(e.pode).toEqual([
      { chave: 'pasta', tipo: 'pasta', rotulo: 'Pasta do agente' },
      { chave: 'maquina:m1', tipo: 'maquina', rotulo: 'MacBook da Ana' },
      { chave: 'grupo:web', tipo: 'ferramenta', rotulo: 'Internet (só ler)' },
      { chave: 'grupo:computador', tipo: 'ferramenta', rotulo: 'Computador e navegador' },
      { chave: 'app:c1', tipo: 'conta', rotulo: 'GitHub a***@e***.com (só ler)' },
    ])
    const nao = e.naoPode.map((i) => i.chave)
    expect(nao).toContain('grupo:comandos')
    expect(nao).toContain('app:c2')
    // conexão fora do ar não aparece
    expect([...nao, ...e.pode.map((i) => i.chave)]).not.toContain('app:c3')
  })

  test('sem máquina: nada de máquina nem tela, igual ao motor', () => {
    const e = escopoEfetivo(
      base({}, { agente: { id: 'ag1', acessos: { computador: 'escrever' }, maquinaId: null } }),
    )
    expect(e.pode.map((i) => i.chave)).toEqual([])
    expect(e.naoPode.map((i) => i.chave)).toContain('grupo:computador')
  })

  test('gestão: só o principal tem sem marcar', () => {
    expect(chaves(base({}, { principalId: 'ag1' }))).toContain('grupo:gestao')
    expect(chaves(base({}, { principalId: 'outro' }))).not.toContain('grupo:gestao')
  })

  test('regras "nunca" viram o que não pode', () => {
    const camadas: CamadasAutonomia = {
      workspace: { ...POLITICA_WORKSPACE_PADRAO, regras: [{ alvo: 'cat:mensagens', decisao: 'negar' }] },
      setor: null,
      agente: {
        nome: 'Teo',
        politica: { ...POLITICA_VAZIA, regras: [{ alvo: 'ferramenta:gmail__send', decisao: 'negar' }] },
        sempreAprovado: [],
      },
    }
    const nao = escopoEfetivo(base({}, { camadas })).naoPode
    expect(nao.map((i) => i.chave)).toContain('regra:cat:mensagens')
    expect(nao).toContainEqual({ chave: 'regra:ferramenta:gmail__send', rotulo: 'gmail__send' })
  })

  test('rótulos sem segredo e com e-mail mascarado', () => {
    expect(mascaraEmail('conta joana.lima@exemplo.org.br')).toBe('conta j***@e***.br')
    const falso = `${'gh'}p_${'a1'.repeat(12)}`
    const senha = ['hun', 'ter', '22'].join('')
    expect(rotuloSeguro(`chave ${falso}`)).not.toContain(falso)
    expect(rotuloSeguro(`Servidor token=${senha}`)).not.toContain(senha)
    const e = escopoEfetivo(
      base({ 'app:c1': 'escrever' }, { maquina: { id: 'm1', nome: `vps de ana@x.io senha=${senha}` } }),
    )
    const texto = JSON.stringify(e)
    expect(texto).not.toContain('ana.souza@empresa.com')
    expect(texto).not.toContain('ana@x.io')
    expect(texto).not.toContain(senha)
  })
})

describe('redução do escopo', () => {
  const acessos: Record<string, Acesso> = {
    arquivos: 'escrever',
    web: 'ler',
    comandos: 'escrever',
    computador: 'escrever',
    'app:c1': 'escrever',
  }

  test('tira uma chave: sai do que pode e entra no que não pode, marcada', () => {
    const r = reduzEscopo(base(acessos), 'app:c1')
    expect(r).toEqual({ ok: true, reducoes: ['app:c1'] })
    const e = escopoEfetivo(base(acessos, { reducoes: r.reducoes }))
    expect(e.pode.map((i) => i.chave)).not.toContain('app:c1')
    expect(e.naoPode[0]).toEqual({ chave: 'app:c1', rotulo: 'GitHub a***@e***.com', reduzido: true })
  })

  test('nunca amplia: chave que o agente não tem é recusada e nada volta', () => {
    for (const chave of [
      'grupo:gestao',
      'app:c2',
      'app:c3',
      'maquina:outra',
      'grupo:inventado',
      'regra:cat:mensagens',
    ]) {
      const r = reduzEscopo(base(acessos), chave)
      expect(r.ok).toBe(false)
      expect(r.reducoes).toEqual([])
    }
    // já reduzida: continua reduzida, sem duplicar
    expect(reduzEscopo(base(acessos, { reducoes: ['grupo:web', 'grupo:web'] }), 'grupo:web')).toEqual({
      ok: true,
      reducoes: ['grupo:web'],
    })
    // reduzir outra coisa nunca devolve uma redução anterior
    expect(reduzEscopo(base(acessos, { reducoes: ['grupo:web'] }), 'pasta').reducoes).toEqual([
      'grupo:web',
      'pasta',
    ])
  })

  test('aplicaReducoes só zera acesso ou tira a máquina; o escopo resultante é subconjunto', () => {
    const agente = { id: 'ag1', acessos, maquinaId: 'm1' as string | null }
    const todas = chaves(base(acessos))
    for (const chave of [...todas, 'grupo:gestao', 'app:c2', 'maquina:outra', 'lixo']) {
      const reduzido = aplicaReducoes(agente, [chave])
      for (const [g, a] of Object.entries(reduzido.acessos))
        expect(ORDEM[a]).toBeLessThanOrEqual(ORDEM[agente.acessos[g] ?? 'nenhum'])
      const depois = chaves(base(reduzido.acessos, { agente: reduzido }))
      expect(depois.every((c) => todas.includes(c))).toBe(true)
      if (todas.includes(chave)) expect(depois).not.toContain(chave)
    }
  })

  test('tirar a máquina tira também terminal e tela', () => {
    const r = aplicaReducoes({ acessos, maquinaId: 'm1' }, ['maquina:m1'])
    expect(r.maquinaId).toBeNull()
    expect(r.acessos.comandos).toBe('nenhum')
    expect(r.acessos.computador).toBe('nenhum')
    expect(r.acessos.arquivos).toBe('escrever')
  })

  test('tirar a gestão do principal vale mesmo sem estar marcada', () => {
    const r = aplicaReducoes({ id: 'ag1', acessos: {}, maquinaId: null }, ['grupo:gestao'])
    expect(chaves(base(r.acessos, { agente: r, principalId: 'ag1' }))).not.toContain('grupo:gestao')
  })
})
