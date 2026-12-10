import { expect, test } from 'bun:test'
import { ambienteSeguro } from './ambiente'

test('comando do agente não herda segredos do servidor', () => {
  const r = ambienteSeguro({
    PATH: '/usr/bin',
    HOME: '/h',
    LC_ALL: 'pt_BR.UTF-8',
    BROTO_SECRET: 'x',
    APP_TOKEN: 'x',
    SMTP_URL: 'smtp://u:p@h',
    ANTHROPIC_API_KEY: 'k',
    BROTO_TOKEN: 't',
    OPENAI_API_KEY: 'k',
  })
  expect(r).toEqual({ PATH: '/usr/bin', HOME: '/h', LC_ALL: 'pt_BR.UTF-8' })
})
