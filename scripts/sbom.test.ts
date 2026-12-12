import { expect, test } from 'bun:test'
import { gerarSbom, type Lock, purl, separar } from './sbom'

const lock: Lock = {
  packages: {
    '@broto/web': ['@broto/web@workspace:apps/web'],
    '@babel/core': ['@babel/core@7.29.0', '', {}, 'sha512-AAEC'],
    zod: ['zod@4.1.0', '', {}, 'sha512-/w=='],
    'outro/zod': ['zod@4.1.0', '', {}, 'sha512-/w=='],
  },
}

test('separa nome com escopo e versão', () => {
  expect(separar('@babel/core@7.29.0')).toEqual(['@babel/core', '7.29.0'])
  expect(separar('zod@4.1.0')).toEqual(['zod', '4.1.0'])
  expect(purl('@babel/core', '7.29.0')).toBe('pkg:npm/%40babel/core@7.29.0')
  // Todo @ do nome vira %40, não só o primeiro (CodeQL js/incomplete-sanitization).
  expect(purl('@a/b@c', '1.0.0')).toBe('pkg:npm/%40a/b%40c@1.0.0')
})

test('SBOM CycloneDX sem pacotes do próprio repositório, sem repetidos e com hash em hex', () => {
  const s = gerarSbom(lock, '0.2.0', new Date('2026-12-11T00:00:00Z'))
  expect(s.bomFormat).toBe('CycloneDX')
  expect(s.metadata.component.version).toBe('0.2.0')
  expect(s.components.map((c) => c.purl)).toEqual(['pkg:npm/%40babel/core@7.29.0', 'pkg:npm/zod@4.1.0'])
  expect(s.components[0]?.hashes).toEqual([{ alg: 'SHA-512', content: '000102' }])
  expect(s.components[1]?.hashes?.[0]?.content).toBe('ff')
})
