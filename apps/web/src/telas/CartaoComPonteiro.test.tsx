import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { agenteOcupado, CartaoComPonteiro } from './CartaoComPonteiro'

describe('cartão de agente com ponteiro', () => {
  test('pensando ou trabalhando é ocupado; o resto não', () => {
    expect(agenteOcupado('pensando')).toBe(true)
    expect(agenteOcupado('trabalhando')).toBe(true)
    expect(agenteOcupado('parado')).toBe(false)
    expect(agenteOcupado('dormindo')).toBe(false)
    expect(agenteOcupado(undefined)).toBe(false)
  })

  test('mantém a classe e o conteúdo do card', () => {
    const h = renderToStaticMarkup(
      <CartaoComPonteiro agente={{ id: 'a1', estado: 'parado' }} className="te-linha marcada">
        <span>Bia</span>
      </CartaoComPonteiro>,
    )
    expect(h).toBe('<div class="te-linha marcada"><span>Bia</span></div>')
  })

  test('ligado na lista da Equipe, no painel do agente e na abertura da conversa', () => {
    const le = (f: string) => readFileSync(join(import.meta.dir, f), 'utf8')
    expect(le('equipe/Lista.tsx')).toMatch(
      /<CartaoComPonteiro\s+agente=\{a\}\s+rapido=\{false\}\s+className=\{`te-linha/,
    )
    expect(le('PainelAgente.tsx')).toContain(
      '<CartaoComPonteiro agente={agente} className="painel-identidade">',
    )
    expect(le('Conversa.tsx')).toContain('<CartaoComPonteiro agente={agente} className="vazio-agente">')
  })
})
