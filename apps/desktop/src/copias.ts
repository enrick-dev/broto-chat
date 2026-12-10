/**
 * Cópias do banco do broto.chat deste computador: toda noite (na hora escolhida) e quando a
 * pessoa pede. Ficam as 14 mais novas na pasta do app e, se ela escolheu, uma cópia também numa
 * outra pasta (iCloud Drive, OneDrive, um disco externo). Restaurar para o servidor, troca o
 * arquivo e liga de novo; o banco de antes vira uma cópia também, para dar para voltar.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { registra } from './computador'
import { config, salva } from './config'
import { dados, sistema } from './servidorLocal'

export const pastaDasCopias = () => join(app.getPath('userData'), 'copias')
const MANTER = 14

const nomeDe = (d = new Date()) =>
  `broto-${d.toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '-')}.db`

export function copias() {
  const p = pastaDasCopias()
  if (!existsSync(p)) return []
  return readdirSync(p)
    .filter((n) => n.startsWith('broto-') && n.endsWith('.db'))
    .map((n) => ({
      nome: n,
      caminho: join(p, n),
      em: statSync(join(p, n)).mtimeMs,
      bytes: statSync(join(p, n)).size,
    }))
    .sort((a, b) => b.em - a.em)
}

export async function copiaAgora(motivo: 'noite' | 'pedido' = 'pedido') {
  mkdirSync(pastaDasCopias(), { recursive: true })
  const destino = join(pastaDasCopias(), nomeDe())
  // o servidor faz a cópia (VACUUM INTO): consistente mesmo com os agentes trabalhando
  await sistema('copia', { destino })
  const outra = config().copias.outraPasta
  if (outra) {
    try {
      mkdirSync(outra, { recursive: true })
      copyFileSync(destino, join(outra, 'broto-ultima.db'))
    } catch (e) {
      registra({ tipo: 'erro', texto: `Não deu para copiar para ${outra}: ${(e as Error).message}` })
    }
  }
  for (const velha of copias().slice(MANTER)) rmSync(velha.caminho, { force: true })
  salva({ copias: { ...config().copias, ultima: Date.now() } })
  registra({ tipo: 'copia', texto: motivo === 'noite' ? 'Cópia da noite feita' : 'Cópia feita agora' })
  return destino
}

/**
 * Troca o banco por uma cópia. Quem chama para o servidor antes e liga depois. O banco atual
 * também vira cópia, para quem restaurou a errada.
 */
export function restaura(caminho: string) {
  if (!existsSync(caminho)) throw new Error('essa cópia não existe mais')
  const banco = join(dados, 'broto.db')
  mkdirSync(pastaDasCopias(), { recursive: true })
  if (existsSync(banco)) renameSync(banco, join(pastaDasCopias(), `antes-de-restaurar-${nomeDe()}`))
  for (const extra of ['-wal', '-shm']) rmSync(`${banco}${extra}`, { force: true })
  copyFileSync(caminho, banco)
  registra({ tipo: 'copia', texto: `Restaurou a cópia ${caminho.split(/[\\/]/).pop()}` })
}

/** Confere a cada 10 minutos se passou da hora da cópia de hoje. */
export function agendaCopias(podeCopiar: () => boolean) {
  const confere = () => {
    const c = config().copias
    if (!c.ligadas || !podeCopiar()) return
    const agora = new Date()
    const hoje = new Date(agora)
    hoje.setHours(c.hora, 0, 0, 0)
    if (agora >= hoje && (c.ultima ?? 0) < hoje.getTime())
      copiaAgora('noite').catch((e) =>
        registra({ tipo: 'erro', texto: `Cópia da noite falhou: ${(e as Error).message}` }),
      )
  }
  setTimeout(confere, 60_000)
  return setInterval(confere, 10 * 60_000)
}
