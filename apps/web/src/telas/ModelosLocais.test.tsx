import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { CorpoModelosLocais, enderecoCurto, SeloCapacidade, textoAviso } from './ModelosLocais'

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
      ramGb: 16,
      dados: {
        ramGb: 16,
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
            modelos: [{ id: 'gemma-2-9b', aviso: 'x' }],
          },
        ],
      },
    } as never)
    expect(h).toContain('127.0.0.1:11434')
    expect(h).toContain('Bom com ferramentas')
    expect(h).toContain('Só conversa')
    expect(h).toContain('Não testado')
    expect(h.match(/>Testar</g)?.length).toBe(1)
    expect(h).toContain('pesado para a sua memória (16 GB)')
  })
  test('aviso sem RAM omite os parênteses; endereço curto; testando', () => {
    expect(textoAviso()).toBe('Este modelo é pesado para a sua memória. Pode ficar lento.')
    expect(enderecoCurto('http://127.0.0.1:1234/v1')).toBe('127.0.0.1:1234')
    expect(renderToStaticMarkup(<SeloCapacidade capacidade="nao_testado" testando />)).toContain('Testando…')
  })
})
