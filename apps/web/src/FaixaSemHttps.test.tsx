import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { COMANDO_HTTPS, FaixaSemHttps } from './FaixaSemHttps'
import { muda } from './store'

const poe = (cargo: 'dono' | 'membro', semHttps: boolean) =>
  muda(
    () =>
      ({
        conta: { pessoa: { id: 'p' }, workspaces: [{ id: 'w', cargo }], semHttps },
        painel: { workspace: { id: 'w' } },
      }) as never,
  )

describe('faixa sem HTTPS (#460)', () => {
  test('aparece para o dono quando o servidor avisa', () => {
    poe('dono', true)
    const h = renderToStaticMarkup(<FaixaSemHttps />)
    expect(h).toContain('Este servidor está sem HTTPS.')
    expect(h).toContain('Senhas passam abertas.')
    expect(h).toContain('--dominio')
    expect(COMANDO_HTTPS).toContain('instalar.sh')
  })
  test('não aparece para quem não é dono nem sem o aviso', () => {
    poe('membro', true)
    expect(renderToStaticMarkup(<FaixaSemHttps />)).toBe('')
    poe('dono', false)
    expect(renderToStaticMarkup(<FaixaSemHttps />)).toBe('')
  })
})
