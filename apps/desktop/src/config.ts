/**
 * O que o app guarda sobre este computador: como ele é usado (servidor aqui, outro servidor ou
 * a nuvem), alcance, cópias, atualização e as máquinas que ele liga para os agentes. Um JSON na
 * pasta do app; os tokens das máquinas vão cifrados pelo sistema (Keychain, DPAPI ou libsecret).
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, safeStorage } from 'electron'

/** Como o app é usado: o servidor roda aqui, é outro (pelo endereço) ou é a nuvem. */
export type Modo = 'local' | 'servidor' | 'nuvem'

/** Quem alcança o servidor deste computador. */
export type Alcance =
  | { tipo: 'local' }
  | { tipo: 'tailscale' }
  | { tipo: 'funnel' }
  | { tipo: 'endereco'; endereco: string }

/** Uma máquina que este app liga: os agentes de um workspace usam este computador. */
export interface MaquinaDoApp {
  servidor: string
  workspaceId: string
  workspaceNome: string
  maquinaId: string
  /** o token cifrado pelo sistema, em base64 */
  token: string
  ligada: boolean
}

export interface ConfigApp {
  modo: Modo | null
  /** modo servidor ou nuvem: o endereço */
  endereco: string
  alcance: Alcance
  copias: { ligadas: boolean; hora: number; ultima: number | null; outraPasta: string | null }
  atualizacao: {
    automatica: boolean
    ultimaVerificacao: number | null
    disponivel: string | null
    /** versões que não abriram direito e foram desfeitas: a madrugada não as baixa de novo (#686) */
    recusadas: string[]
    /** a última volta automática, para a tela mostrar e o servidor do workspace saber */
    desfeita: { de: string; para: string; em: number; avisada: boolean } | null
  }
  naoDormir: boolean
  /** "Broto no notch" (só Mac): null até a pessoa escolher, e aí vale o padrão (ligado só com notch) */
  notch: boolean | null
  maquinas: MaquinaDoApp[]
}

const PADRAO: ConfigApp = {
  modo: null,
  endereco: '',
  alcance: { tipo: 'local' },
  copias: { ligadas: true, hora: 3, ultima: null, outraPasta: null },
  atualizacao: {
    automatica: true,
    ultimaVerificacao: null,
    disponivel: null,
    recusadas: [],
    desfeita: null,
  },
  naoDormir: true,
  notch: null,
  maquinas: [],
}

const arquivo = () => join(app.getPath('userData'), 'app.json')
let atual: ConfigApp | null = null

export function config(): ConfigApp {
  if (atual) return atual
  try {
    const lido = existsSync(arquivo())
      ? (JSON.parse(readFileSync(arquivo(), 'utf8')) as Partial<ConfigApp>)
      : {}
    atual = {
      ...PADRAO,
      ...lido,
      copias: { ...PADRAO.copias, ...lido.copias },
      atualizacao: { ...PADRAO.atualizacao, ...lido.atualizacao },
    }
  } catch {
    atual = structuredClone(PADRAO)
  }
  const r = atual.atualizacao.recusadas
  atual.atualizacao.recusadas = Array.isArray(r) ? r.filter((v) => typeof v === 'string') : []
  // quem já usava o app antes das boas-vindas tem os dados aqui: continua no modo local
  if (atual.modo === null && existsSync(join(app.getPath('userData'), 'dados', 'broto.db')))
    atual.modo = 'local'
  return atual
}

export function salva(muda: Partial<ConfigApp>): ConfigApp {
  atual = { ...config(), ...muda }
  // grava num arquivo ao lado e troca: um corte de luz não deixa o JSON pela metade
  const tmp = `${arquivo()}.novo`
  writeFileSync(tmp, JSON.stringify(atual, null, 2), { mode: 0o600 })
  renameSync(tmp, arquivo())
  return atual
}

export const cifra = (t: string) =>
  safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(t).toString('base64') : `claro:${t}`

export const decifra = (t: string) =>
  t.startsWith('claro:') ? t.slice(6) : safeStorage.decryptString(Buffer.from(t, 'base64'))
