import { describe, expect, test } from 'bun:test'
import { aprovaSoNoApp } from './notch'

describe('aprovaSoNoApp (#655)', () => {
  test('risco alto, ação que não volta, cofre e comando só no app', () => {
    expect(aprovaSoNoApp({ risco: 'alto', ferramenta: 'web_buscar' })).toBe(true)
    expect(aprovaSoNoApp({ risco: 'baixo', irreversivel: true, ferramenta: 'email_enviar' })).toBe(true)
    expect(aprovaSoNoApp({ risco: 'baixo', ferramenta: 'cofre_usar' })).toBe(true)
    expect(aprovaSoNoApp({ risco: 'baixo', ferramenta: 'rodar_comando' })).toBe(true)
  })
  test('baixo e médio que voltam podem ir pelo notch', () => {
    expect(aprovaSoNoApp({ risco: 'baixo', ferramenta: 'web_buscar' })).toBe(false)
    expect(aprovaSoNoApp({ risco: 'medio', ferramenta: 'arquivo_escrever' })).toBe(false)
    expect(aprovaSoNoApp({ risco: 'baixo', ferramenta: 'rodar_comandos' })).toBe(false)
  })
})
