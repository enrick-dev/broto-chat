import { describe, expect, test } from 'bun:test'
import { filtraPassos, instrucaoDosPassos, OCULTO } from './gravacao'

describe('filtro de segredos da gravação', () => {
  test('campo de senha vira oculto e sensível', () => {
    const [p] = filtraPassos([{ tipo: 'digitar', alvo: 'Campo Senha', valor: 'abc12345', campo: 'password' }])
    expect(p?.valor).toBe(OCULTO)
    expect(p?.sensivel).toBe(true)
  })
  test('autocompletar de credencial', () => {
    const [p] = filtraPassos([
      { tipo: 'digitar', alvo: 'Campo', valor: 'x', autocompletar: 'current-password' },
    ])
    expect(p?.sensivel).toBe(true)
    expect(p?.valor).toBe(OCULTO)
  })
  test('token, chave e cartão no valor', () => {
    const casos = [
      `sk-${'x'.repeat(24)}`,
      `ghp_${'a'.repeat(30)}`,
      '4111 1111 1111 1111',
      'x'.repeat(40),
      `eyJ${'a'.repeat(10)}.${'b'.repeat(10)}.${'c'.repeat(10)}`,
    ]
    for (const valor of casos) {
      const [p] = filtraPassos([{ tipo: 'digitar', alvo: 'Campo livre', valor }])
      expect(p?.valor).toBe(OCULTO)
      expect(p?.sensivel).toBe(true)
    }
  })
  test('valor comum passa e ordem é 1..n', () => {
    const r = filtraPassos([
      { tipo: 'abrir', alvo: 'https://exemplo.com', valor: 'ignorado' },
      { tipo: 'digitar', alvo: 'Busca', valor: 'relatório de maio' },
    ])
    expect(r.map((p) => p.ordem)).toEqual([1, 2])
    expect(r[0]?.valor).toBeUndefined()
    expect(r[1]).toMatchObject({ valor: 'relatório de maio', sensivel: false })
  })
  test('endereço com usuário e senha perde a senha', () => {
    const [p] = filtraPassos([{ tipo: 'abrir', alvo: 'https://u:segredo@exemplo.com/x' }])
    expect(p?.alvo).not.toContain('segredo')
  })
  test('clicar em pagar ou enviar é sensível', () => {
    expect(filtraPassos([{ tipo: 'clicar', alvo: 'Botão Pagar' }])[0]?.sensivel).toBe(true)
  })
  test('a instrução nunca leva valor sensível', () => {
    const t = instrucaoDosPassos(
      filtraPassos([{ tipo: 'digitar', alvo: 'Senha', valor: 'hunter2hunter2', campo: 'password' }]),
    )
    expect(t).not.toContain('hunter2')
    expect(t).toContain('cartão de aprovação')
  })

  test('chave longa no alvo de clicar ou escolher some e marca sensível', () => {
    const chave = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'
    for (const tipo of ['clicar', 'escolher', 'abrir'] as const) {
      const [p] = filtraPassos([{ tipo, alvo: `https://x/api?k=${chave}` }])
      expect(p?.alvo).toBe(OCULTO)
      expect(p?.sensivel).toBe(true)
    }
  })
  test('endereço com usuário e senha marca o passo como sensível', () => {
    const [p] = filtraPassos([{ tipo: 'abrir', alvo: 'https://usuario:senha@host.com/x' }])
    expect(p?.alvo).not.toContain('senha@')
    expect(p?.sensivel).toBe(true)
  })
})
