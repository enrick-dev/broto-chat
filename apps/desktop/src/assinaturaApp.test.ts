import { describe, expect, test } from 'bun:test'
import {
  AssinaturaRecusada,
  confereAssinatura,
  type Executor,
  requisitoDoTime,
  teamIdDe,
} from './assinaturaApp'

const TIME = 'ABCDE12345'
const OUTRO = 'ZZZZZ99999'

interface App {
  team?: string
  /** a assinatura confere (`--verify --deep --strict`) */
  integro?: boolean
  /** o Gatekeeper aceita (notarizado) */
  notarizado?: boolean
}

/** Simula o codesign e o spctl para dois apps: o atual e o novo. Guarda o que foi chamado. */
function simulador(apps: Record<string, App>) {
  const chamadas: string[] = []
  const exec: Executor = async (cmd, args) => {
    chamadas.push(`${cmd} ${args.join(' ')}`)
    const app = apps[args.at(-1) as string] ?? {}
    if (cmd === 'spctl') return { codigo: app.notarizado ? 0 : 3, texto: '' }
    if (args[0] === '-dv') {
      const team = app.team ?? 'not set'
      return { codigo: 0, texto: `Executable=/x\nIdentifier=chat.broto\nTeamIdentifier=${team}\n` }
    }
    if (app.integro === false) return { codigo: 1, texto: 'invalid signature' }
    const r = args.indexOf('-R')
    if (r >= 0 && args[r + 1] !== requisitoDoTime(app.team ?? '-')) return { codigo: 3, texto: '' }
    return { codigo: 0, texto: '' }
  }
  return { exec, chamadas }
}

const confere = (atual: App, novo: App, teamFixo = TIME) => {
  const s = simulador({ '/atual.app': atual, '/novo.app': novo })
  return { ...s, r: confereAssinatura('/novo.app', '/atual.app', { exec: s.exec, teamFixo }) }
}

describe('teamIdDe', () => {
  test('lê o Team ID e trata ad-hoc como sem time', async () => {
    const { exec } = simulador({ '/a.app': { team: TIME }, '/b.app': {} })
    expect(await teamIdDe('/a.app', exec)).toBe(TIME)
    expect(await teamIdDe('/b.app', exec)).toBeNull()
  })
  test('sem assinatura ou com um time fora do formato, não há time', async () => {
    const semAssinatura: Executor = async () => ({ codigo: 1, texto: 'code object is not signed at all' })
    expect(await teamIdDe('/a.app', semAssinatura)).toBeNull()
    const estranho: Executor = async () => ({ codigo: 0, texto: 'TeamIdentifier=abc"; x' })
    expect(await teamIdDe('/a.app', estranho)).toBeNull()
  })
})

describe('confereAssinatura', () => {
  test('ad-hoc para ad-hoc segue aceito, depois do --verify', async () => {
    const { r, chamadas } = confere({}, {})
    expect(await r).toEqual({ teamId: null })
    expect(chamadas[0]).toBe('codesign --verify --deep --strict /novo.app')
  })

  test('recusa um app com a assinatura quebrada', async () => {
    await expect(confere({}, { integro: false }).r).rejects.toThrow(AssinaturaRecusada)
  })

  test('mesmo time, notarizado: aceita (a atualização mantém a assinatura)', async () => {
    const { r, chamadas } = confere({ team: TIME }, { team: TIME, notarizado: true })
    expect(await r).toEqual({ teamId: TIME })
    expect(chamadas).toContain(`codesign --verify --deep --strict -R ${requisitoDoTime(TIME)} /novo.app`)
    expect(chamadas).toContain('spctl --assess --type execute /novo.app')
  })

  test('nunca rebaixa: com time no atual, recusa o novo ad-hoc', async () => {
    await expect(confere({ team: TIME }, {}).r).rejects.toThrow('não tem a assinatura da Apple')
  })

  test('recusa outro time, mesmo notarizado', async () => {
    await expect(confere({ team: TIME }, { team: OUTRO, notarizado: true }).r).rejects.toThrow(
      'outro desenvolvedor',
    )
  })

  test('recusa o mesmo time sem notarização', async () => {
    await expect(confere({ team: TIME }, { team: TIME, notarizado: false }).r).rejects.toThrow('notarizado')
  })

  test('transição: o ad-hoc aceita a primeira versão com o time fixo no código', async () => {
    expect(await confere({}, { team: TIME, notarizado: true }).r).toEqual({ teamId: TIME })
  })

  test('transição: o ad-hoc recusa um time que não é o do broto.chat', async () => {
    await expect(confere({}, { team: OUTRO, notarizado: true }).r).rejects.toThrow('outro desenvolvedor')
  })

  test('transição: sem time fixo no código, nenhuma versão com time passa', async () => {
    await expect(confere({}, { team: TIME, notarizado: true }, '').r).rejects.toThrow(AssinaturaRecusada)
  })
})
