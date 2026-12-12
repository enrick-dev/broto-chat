/**
 * Conferência da assinatura do app de Mac antes de uma atualização (ADR 0043). O SHA-256 prova
 * que o zip chegou inteiro; isto prova quem o fez. Quem troca o lançamento no GitHub troca o zip e
 * o SHA256SUMS juntos, mas não consegue assinar com o Team ID do broto.chat sem a chave da Apple.
 *
 * Só roda no Mac. Os comandos (`codesign`, `spctl`) entram por um executor, para os testes
 * simularem a saída deles sem chamar a Apple.
 */
import { execFile } from 'node:child_process'

/**
 * Team ID da conta Apple do broto.chat. Vazio enquanto não houver a conta (ADR 0043): o app
 * ad-hoc de hoje só aceita como primeira versão com Developer ID uma que tenha este Team ID.
 * Fica no código, e não numa configuração, para ninguém trocá-lo sem passar pela revisão.
 */
export const TEAM_ID_BROTO = ''

export interface Saida {
  codigo: number
  texto: string
}
export type Executor = (cmd: string, args: string[]) => Promise<Saida>

/** Executor de verdade: junta a saída e o erro, porque o `codesign -dv` escreve no erro. */
export const executa: Executor = (cmd, args) =>
  new Promise((ok) =>
    execFile(cmd, args, { timeout: 120_000 }, (e, saida, erro) =>
      ok({ codigo: e ? (typeof e.code === 'number' ? e.code : 1) : 0, texto: `${saida}${erro}` }),
    ),
  )

/** Team ID de um app assinado, ou null quando é ad-hoc ou não tem assinatura. */
export async function teamIdDe(app: string, exec: Executor = executa): Promise<string | null> {
  const r = await exec('codesign', ['-dv', '--verbose=2', app])
  if (r.codigo !== 0) return null
  const id = /^TeamIdentifier=(.+)$/m.exec(r.texto)?.[1]?.trim()
  return id && id !== 'not set' && /^[A-Z0-9]{10}$/.test(id) ? id : null
}

/**
 * Cadeia da Apple, certificado intermediário de Developer ID (1.2.840.113635.100.6.2.6), folha
 * "Developer ID Application" (1.2.840.113635.100.6.1.13) e o nosso Team ID. Outro certificado do
 * mesmo time (de desenvolvimento, por exemplo) não passa.
 */
export const requisitoDoTime = (teamId: string) =>
  '=anchor apple generic' +
  ' and certificate 1[field.1.2.840.113635.100.6.2.6] exists' +
  ' and certificate leaf[field.1.2.840.113635.100.6.1.13] exists' +
  ` and certificate leaf[subject.OU] = "${teamId}"`

export class AssinaturaRecusada extends Error {}

/**
 * Decide se o app novo pode substituir o atual. Recusa (lança AssinaturaRecusada) quando:
 * - a assinatura do app novo não confere (`codesign --verify --deep --strict`);
 * - o atual tem Team ID e o novo não, ou tem outro (nunca rebaixa nem troca de dono);
 * - o novo tem Team ID mas o Gatekeeper não o aceita (não notarizado);
 * - o atual é ad-hoc e o novo traz um Team ID que não é o do broto.chat.
 * Ad-hoc para ad-hoc segue aceito (é o que existe hoje), depois do `--verify`.
 */
export async function confereAssinatura(
  novo: string,
  atual: string,
  { exec = executa, teamFixo = TEAM_ID_BROTO }: { exec?: Executor; teamFixo?: string } = {},
): Promise<{ teamId: string | null }> {
  const verifica = await exec('codesign', ['--verify', '--deep', '--strict', novo])
  if (verifica.codigo !== 0) throw new AssinaturaRecusada('a assinatura do app baixado não confere')

  const teamAtual = await teamIdDe(atual, exec)
  const teamNovo = await teamIdDe(novo, exec)
  if (!teamNovo) {
    if (teamAtual)
      throw new AssinaturaRecusada('o app baixado não tem a assinatura da Apple que este app tem')
    return { teamId: null }
  }

  const esperado = teamAtual ?? teamFixo
  if (!esperado || teamNovo !== esperado)
    throw new AssinaturaRecusada('o app baixado foi assinado por outro desenvolvedor')
  const requisito = await exec('codesign', [
    '--verify',
    '--deep',
    '--strict',
    '-R',
    requisitoDoTime(esperado),
    novo,
  ])
  if (requisito.codigo !== 0)
    throw new AssinaturaRecusada('o app baixado não tem a assinatura da Apple do broto.chat')
  const gatekeeper = await exec('spctl', ['--assess', '--type', 'execute', novo])
  if (gatekeeper.codigo !== 0) throw new AssinaturaRecusada('o app baixado não foi notarizado pela Apple')
  return { teamId: teamNovo }
}
