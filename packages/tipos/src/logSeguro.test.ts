import { describe, expect, test } from 'bun:test'
import { argsSemSegredo, descreveErro, redige, urlSemSegredo } from './logSeguro'

const falso = (n: number) => 'x'.repeat(n)

describe('log seguro', () => {
  test('oculta tokens, senhas e cabeçalhos', () => {
    const v = falso(20)
    expect(redige(`falhou com Authorization: Bearer ${v}`)).not.toContain(v)
    expect(redige(`token=${v}`)).toBe('token=[oculto]')
    expect(redige(`{"password":"${v}"}`)).not.toContain(v)
    expect(redige(`chave sk-${v}`)).not.toContain(v)
  })

  test('oculta usuário e senha em endereços', () => {
    const t = redige('conexão smtp://usuario:minhasenha@smtp.exemplo.com:587 recusada')
    expect(t).not.toContain('minhasenha')
    expect(t).toContain('smtp.exemplo.com')
  })

  test('mantém o texto comum', () => {
    expect(redige('canal não encontrado')).toBe('canal não encontrado')
  })

  test('descreve erros, textos e objetos sem segredo', () => {
    const v = falso(12)
    expect(descreveErro(new Error(`APP_TOKEN=${v} inválido`))).not.toContain(v)
    expect(descreveErro(`secret: ${v}`)).toBe('secret: [oculto]')
    expect(descreveErro({ senha: 'a', token: v })).not.toContain(v)
  })
})

describe('auditoria de conexão (#678)', () => {
  test('urlSemSegredo tira usuário, senha e valores dos parâmetros', () => {
    expect(urlSemSegredo('https://u:s3nh4@host.com/mcp?api_key=abc&x=1#frag')).toBe(
      'https://host.com/mcp?api_key=[oculto]&x=[oculto]',
    )
    expect(urlSemSegredo('https://host.com/mcp')).toBe('https://host.com/mcp')
    expect(urlSemSegredo('não é url token=abc123')).not.toContain('abc123')
  })

  test('argsSemSegredo esconde o valor de opção e chave sensíveis', () => {
    expect(
      argsSemSegredo(['--token', 'a1', '--password=b2', 'API_KEY=c3', '--senha', 'd4', '-v', 'livre']),
    ).toEqual([
      '--token',
      '[oculto]',
      '--password=[oculto]',
      'API_KEY=[oculto]',
      '--senha',
      '[oculto]',
      '-v',
      'livre',
    ])
    expect(argsSemSegredo(['--x', 'brt_abcdef'])).toEqual(['--x', '[oculto]'])
    expect(
      argsSemSegredo([
        '--access-token',
        'a',
        '--api-token',
        'b',
        '--client-secret',
        'c',
        '--bearer',
        'd',
        '--porta',
        '1',
      ]),
    ).toEqual([
      '--access-token',
      '[oculto]',
      '--api-token',
      '[oculto]',
      '--client-secret',
      '[oculto]',
      '--bearer',
      '[oculto]',
      '--porta',
      '1',
    ])
  })

  test('urlSemSegredo esconde token no caminho', () => {
    expect(urlSemSegredo('https://h.com/mcp/a1b2c3d4e5f6g7h8i9j0k1')).toBe('https://h.com/mcp/[oculto]')
    expect(urlSemSegredo('https://h.com/api/v1/servidor-mcp')).toBe('https://h.com/api/v1/servidor-mcp')
  })

  test('argsSemSegredo roda em tempo linear com entrada longa', () => {
    const longo = 'key'.repeat(20000)
    const inicio = performance.now()
    const saida = argsSemSegredo([`${longo}!`, `--${longo}!`, `${longo}!=x`, `--${longo}=x`])
    redige(`${'a'.repeat(60000)}!`)
    urlSemSegredo(`https://h.com/${longo}!?${longo}=1`)
    expect(performance.now() - inicio).toBeLessThan(50)
    expect(saida[3]).toBe(`--${longo}=[oculto]`)
  })
})
