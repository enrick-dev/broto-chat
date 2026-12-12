import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { BotaoAprovar, textoDecidido } from './BotaoAprovar'

/** Só o rótulo visível (os outros ficam ocultos para manter a largura). */
const visivel = (h: string) => [...h.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]).filter(Boolean)

describe('BotaoAprovar', () => {
  test('ação que volta: botão normal de Aprovar', () => {
    const h = renderToStaticMarkup(<BotaoAprovar onAprova={() => {}} />)
    expect(visivel(h)).toEqual(['Aprovar'])
    expect(h).not.toContain('Segurar')
  })
  test('ação que não volta: pede segurar e explica', () => {
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel onAprova={() => {}} />)
    expect(visivel(h)).toContain('Segurar para aprovar')
    expect(h).toContain('Esta ação não volta')
    expect(h).toContain('aria-describedby')
  })
  test('enviando: preenchimento cheio, ocupado, sem perder o foco', () => {
    for (const irreversivel of [false, true]) {
      const h = renderToStaticMarkup(
        <BotaoAprovar irreversivel={irreversivel} estado="enviando" onAprova={() => {}} />,
      )
      expect(visivel(h)).toContain('Aprovando…')
      expect(h).toContain('aria-busy="true"')
      expect(h).toContain('aria-disabled="true"')
      expect(h).not.toContain('disabled=""')
    }
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel estado="enviando" onAprova={() => {}} />)
    expect(h).toContain('enviando')
  })
  test('largura estável: os rótulos de todos os estados estão no botão', () => {
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel onAprova={() => {}} />)
    for (const r of ['Segurar para aprovar', 'Segure…', 'Aprovando…']) expect(h).toContain(r)
    expect(h.match(/botao-rotulo-oculto/g)?.length).toBe(2)
  })
  test('outro verbo vira gerúndio', () => {
    const h = renderToStaticMarkup(
      <BotaoAprovar estado="enviando" onAprova={() => {}}>
        Permitir
      </BotaoAprovar>,
    )
    expect(visivel(h)).toContain('Permitindo…')
  })
  test('erro: frase fixa em alerta, botão ativo', () => {
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel estado="erro" onAprova={() => {}} />)
    expect(h).toContain('role="alert"')
    expect(h).toContain('Não deu para aprovar. Segure de novo para tentar.')
    expect(h).not.toContain('disabled')
    const id = /id="([^"]+)"[^>]*role="alert"/.exec(h)?.[1]
    expect(id).toBeTruthy()
    expect(h).toMatch(new RegExp(`aria-describedby="[^"]*${id}`))
  })
  test('erro na ação que volta: pede tocar de novo', () => {
    const h = renderToStaticMarkup(<BotaoAprovar estado="erro" onAprova={() => {}} />)
    expect(h).toContain('Não deu para aprovar. Toque de novo para tentar.')
  })
  test('já decidido: desabilitado, com quem decidiu', () => {
    const h = renderToStaticMarkup(
      <BotaoAprovar irreversivel estado="decidido" decidiu={{ nome: 'Ana' }} onAprova={() => {}} />,
    )
    expect(h).toContain('Já decidido por Ana')
    expect(h).toContain('aria-disabled="true"')
    expect(h).not.toContain('disabled=""')
    expect(h).toContain('role="status"')
    expect(h).toContain('botao-decidido')
    expect(h).not.toContain('Segurar para')
    expect(h).not.toContain('<svg')
  })
  test('já decidido: ícone segue o resultado', () => {
    const ok = renderToStaticMarkup(
      <BotaoAprovar
        estado="decidido"
        decidiu={{ porVoce: true, resultado: 'aprovada' }}
        onAprova={() => {}}
      />,
    )
    const x = renderToStaticMarkup(
      <BotaoAprovar
        estado="decidido"
        decidiu={{ porVoce: true, resultado: 'recusada' }}
        onAprova={() => {}}
      />,
    )
    expect(ok).toContain('m5 12 5 5')
    expect(x).toContain('M6 6l12 12')
    expect(x).toContain('Recusado por você')
  })
  test('texto do já decidido', () => {
    expect(textoDecidido()).toBe('Já decidido')
    expect(textoDecidido({ porVoce: true })).toBe('Aprovado por você')
    expect(textoDecidido({ porVoce: true, resultado: 'recusada' })).toBe('Recusado por você')
    expect(textoDecidido({ nome: 'Ana' })).toBe('Já decidido por Ana')
    const em = new Date(2026, 11, 11, 21, 40).getTime()
    expect(textoDecidido({ nome: 'Ana', em })).toBe('Já decidido por Ana, às 21:40')
  })
  test('sem estado: nada de erro nem trava', () => {
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel onAprova={() => {}} />)
    expect(h).not.toContain('role="alert"')
    expect(h).not.toContain('disabled')
    expect(h).not.toContain('aria-busy')
  })
})
