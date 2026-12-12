import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// O NovoAgente importa o store (window), então o teste lê o fonte, como no regiaoViva.test (#671)
const fonte = readFileSync(join(import.meta.dir, 'NovoAgente.tsx'), 'utf8')

describe('Novo agente sem nome (#715)', () => {
  test('Criar agente só fica apagado enquanto cria', () => {
    expect(fonte).toContain('disabled={ocupado}>')
    expect(fonte).not.toContain('disabled={ocupado || !nome.trim()}')
  })

  test('enviar sem nome leva o foco ao campo Nome e não cria', () => {
    const cria = fonte.slice(fonte.indexOf('const cria = async'), fonte.indexOf('setOcupado(true)'))
    expect(cria).toContain('if (!nome.trim())')
    expect(cria).toContain('setFaltaNome(true)')
    expect(cria).toContain('campoNome.current?.focus()')
    expect(cria).toContain('return')
  })

  test('o campo fica inválido e ligado à mensagem, que aparece logo abaixo dele', () => {
    expect(fonte).toContain('aria-invalid={faltaNome || undefined}')
    expect(fonte).toContain("aria-describedby={faltaNome ? 'novo-nome-erro' : undefined}")
    expect(fonte).toMatch(
      /<span id="novo-nome-erro" className="erro-texto pequeno" role="alert">\s*Dê um nome para criar\.\s*<\/span>/,
    )
    const campo = fonte.indexOf('ref={campoNome}')
    const msg = fonte.indexOf('id="novo-nome-erro"')
    const sugestoes = fonte.indexOf('className="sugestoes-nome"')
    expect(campo).toBeGreaterThan(-1)
    expect(msg).toBeGreaterThan(campo)
    expect(msg).toBeLessThan(sugestoes)
  })

  test('a dica solta embaixo do botão saiu e o nome digitado limpa o erro', () => {
    expect(fonte.match(/Dê um nome para criar\./g)?.length).toBe(1)
    expect(fonte).toContain('if (v.trim()) setFaltaNome(false)')
  })
})
