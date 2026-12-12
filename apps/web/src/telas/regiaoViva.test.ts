import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// A Conversa importa o store (window), então o teste lê o fonte, como no CartaoComPonteiro.test (#671)
const fonte = readFileSync(join(import.meta.dir, 'Conversa.tsx'), 'utf8')

describe('região viva da Conversa (#671, #690)', () => {
  test('a lista de mensagens não é região viva nem log, para não anunciar duas vezes', () => {
    expect(fonte).not.toContain('aria-live')
    expect(fonte).not.toContain('role="log"')
    expect(fonte).toMatch(/<section\s+className="linha-tempo"/)
  })

  test('há uma única região de status, oculta, que fala o que chegou', () => {
    const regioes = fonte.match(/<output className="so-leitor">/g) ?? []
    expect(regioes.length).toBe(1)
    expect(fonte).toContain('<output className="so-leitor">{anunciado}</output>')
  })

  test('mensagem alterada (streaming, edição, ferramenta) não é anunciada', () => {
    const alterada = fonte.slice(fonte.indexOf("a.tipo === 'mensagem-alterada'"))
    const bloco = alterada.slice(0, alterada.indexOf("a.tipo === 'aprovacao'"))
    expect(bloco).not.toContain('anuncia(')
  })

  test('cada mensagem nova é anunciada uma vez só', () => {
    expect(fonte).toContain('!anunciadas.has(m.id)')
  })
})
