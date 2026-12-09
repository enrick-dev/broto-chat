import { expect, test } from 'bun:test'
import { config } from '@broto/config'
import { criaApp } from './app'

test('GET /api/health responde ok', async () => {
  const res = await criaApp(config({})).request('/api/health')
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({ ok: true })
})
