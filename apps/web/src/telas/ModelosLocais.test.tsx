import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { CorpoModelosLocais, enderecoCurto, SeloCapacidade } from './ModelosLocais'

const fonte = { procura: async () => ({ runtimes: [] }), testa: async () => 'so_conversa' as const }
const corpo = (busca: Parameters<typeof CorpoModelosLocais>[0]['busca']) =>
  renderToStaticMarkup(<CorpoModelosLocais busca={busca} fonte={fonte} aoProcurar={() => {}} />)

describe('modelos neste computador', () => {
  test('procurando', () => {
    const h = corpo({ estado: 'procurando' })
    expect(h).toContain('Procurando Ollama e LM Studio…')
    expect(h).toContain('aria-live="polite"')
  })
  test('nada encontrado', () => {
    const h = corpo({
      estado: 'ok',
      dados: { runtimes: [{ nome: 'Ollama', base: 'http://127.0.0.1:11434/v1', modelos: [] }] },
    })
    expect(h).toContain('Nenhum modelo local por aqui.')
    expect(h).toContain('Procurar de novo')
  })
  test('erro', () => {
    const h = corpo({ estado: 'erro' })
    expect(h).toContain('Não deu para procurar agora.')
    expect(h).toContain('Tentar de novo')
  })
  test('encontrado: grupos, selos, Testar só no não testado e aviso de RAM', () => {
    const h = corpo({
      estado: 'ok',
      dados: {
        runtimes: [
          {
            nome: 'Ollama',
            base: 'http://127.0.0.1:11434/v1',
            modelos: [
              { id: 'qwen2.5:7b', capacidade: 'bom_com_ferramentas' },
              { id: 'llama3.2:3b', capacidade: 'so_conversa' },
            ],
          },
          {
            nome: 'LM Studio',
            base: 'http://127.0.0.1:1234/v1',
            modelos: [
              {
                id: 'gemma-2-9b',
                aviso: 'Este modelo precisa de uns 6.4 GB e a máquina tem 8 GB. Pode ficar lento ou travar.',
              },
            ],
          },
        ],
      },
    } as never)
    expect(h).toContain('127.0.0.1:11434')
    expect(h).toContain('Bom com ferramentas')
    expect(h).toContain('Só conversa')
    expect(h).toContain('Não testado')
    expect(h.match(/>Testar</g)?.length).toBe(1)
    expect(h).toContain('a máquina tem 8 GB')
  })
  test('endereço curto; testando', () => {
    expect(enderecoCurto('http://127.0.0.1:1234/v1')).toBe('127.0.0.1:1234')
    expect(renderToStaticMarkup(<SeloCapacidade capacidade="nao_testado" testando />)).toContain('Testando…')
  })
})

describe('modelos neste computador: ajustes da revisão', () => {
  test('erro usa só role=alert e o aviso de RAM usa o ícone de aviso', () => {
    const h = renderToStaticMarkup(
      <CorpoModelosLocais busca={{ estado: 'erro' }} fonte={fonte} aoProcurar={() => {}} />,
    )
    expect(h).toContain('role="alert"')
    expect(h).not.toContain('aria-live')
    const ok = renderToStaticMarkup(
      <CorpoModelosLocais
        busca={{
          estado: 'ok',
          dados: {
            runtimes: [
              { nome: 'Ollama', base: 'http://127.0.0.1:11434/v1', modelos: [{ id: 'x', aviso: 'ram' }] },
            ],
          },
        }}
        fonte={fonte}
        aoProcurar={() => {}}
      />,
    )
    expect(ok).toContain('modelo-local-aviso')
    expect(ok).not.toContain('pontos-estaticos')
  })
  test('rota inexistente (404) esconde o bloco', () => {
    const h = renderToStaticMarkup(
      <CorpoModelosLocais busca={{ estado: 'indisponivel' }} fonte={fonte} aoProcurar={() => {}} />,
    )
    expect(h).toBe('')
  })
  test('procurando mostra as reticências uma vez só', () => {
    const h = renderToStaticMarkup(
      <CorpoModelosLocais busca={{ estado: 'procurando' }} fonte={fonte} aoProcurar={() => {}} />,
    )
    expect(h.match(/…/g)?.length).toBe(1)
  })
})
