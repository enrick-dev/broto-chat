import { expect, test } from 'bun:test'
import { acorda } from './Broto'

test('acorda: só a 1ª tecla acorda; as seguintes mantêm os olhos abertos (#554)', () => {
  expect(acorda('dorminhoco')).toBe(true)
  expect(acorda('dorminhoco')).toBe(false)
  expect(acorda('outro')).toBe(true)
})
