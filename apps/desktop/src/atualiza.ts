/**
 * Atualização do app pelos lançamentos do GitHub. De madrugada (se ligada e se nenhum agente
 * estiver trabalhando) o app procura uma versão nova, baixa, confere o SHA-256, troca o app de
 * lugar e abre de novo. A versão de antes fica guardada ao lado: se a nova não chegar a abrir
 * direito duas vezes seguidas, o app volta sozinho para ela.
 *
 * No Mac, além do SHA-256, o app novo só entra se a assinatura conferir (ADR 0043): o mesmo Team
 * ID da Apple do app atual, notarizado, e nunca uma versão sem assinatura no lugar de uma assinada.
 * O arquivo baixado pelo próprio app não recebe a marca de quarentena.
 */
import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { app } from 'electron'
import { confereAssinatura } from './assinaturaApp'
import { registra } from './computador'
import { config, salva } from './config'
import { confereSoma } from './verifica'
import { aceitaDeNovo, desfeitaDepoisDeTentar, recusa, recusasValendo, valeInstalar } from './versoes'

export const REPO = 'enrick-dev/broto-chat'
const plataforma = process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'windows' : 'linux'
const marca = () => join(app.getPath('userData'), 'atualizacao.json')

interface Lancamento {
  versao: string
  zip: string
  somas: string | null
  notas: string
}

/** A pessoa pediu para tentar de novo uma versão desfeita: ela deixa de ser recusada. */
export function tentaDeNovo(versao: string) {
  const a = config().atualizacao
  salva({
    atualizacao: {
      ...a,
      recusadas: aceitaDeNovo(a.recusadas, versao),
      desfeita: desfeitaDepoisDeTentar(a.desfeita, versao),
    },
  })
  registra({ tipo: 'atualizacao', texto: `A versão ${versao} pode ser instalada de novo` })
}

export async function procura(): Promise<Lancamento | null> {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'broto.chat' },
    signal: AbortSignal.timeout(15_000),
  })
  salva({ atualizacao: { ...config().atualizacao, ultimaVerificacao: Date.now() } })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`o GitHub respondeu ${r.status}`)
  const j = (await r.json()) as {
    tag_name: string
    body?: string
    assets: { name: string; browser_download_url: string }[]
  }
  const versao = j.tag_name.replace(/^v/, '')
  const nome = `broto.chat-${versao}-${plataforma}-${process.arch}.zip`
  const zip = j.assets.find((a) => a.name === nome)?.browser_download_url
  const recusadas = recusasValendo(config().atualizacao.recusadas, app.getVersion())
  if (!zip || !valeInstalar(versao, app.getVersion(), recusadas)) {
    salva({ atualizacao: { ...config().atualizacao, disponivel: null, recusadas } })
    return null
  }
  salva({ atualizacao: { ...config().atualizacao, disponivel: versao } })
  return {
    versao,
    zip,
    somas: j.assets.find((a) => a.name === 'SHA256SUMS')?.browser_download_url ?? null,
    notas: j.body ?? '',
  }
}

const exec = (cmd: string, args: string[]) =>
  new Promise<void>((ok, falha) =>
    execFile(cmd, args, { timeout: 300_000 }, (e, _s, erro) =>
      e ? falha(new Error(String(erro || e.message))) : ok(),
    ),
  )

async function descompacta(zip: string, destino: string) {
  mkdirSync(destino, { recursive: true })
  if (process.platform === 'darwin') return exec('ditto', ['-x', '-k', zip, destino])
  if (process.platform === 'win32')
    return exec('powershell', [
      '-NoProfile',
      '-Command',
      `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${destino}' -Force`,
    ])
  return exec('unzip', ['-q', '-o', zip, '-d', destino]).catch(() =>
    exec('python3', ['-m', 'zipfile', '-e', zip, destino]),
  )
}

/** Onde o app está instalado: o .app no Mac, a pasta do programa no Windows e no Linux. */
function ondeEstou() {
  if (process.platform === 'darwin') return resolve(process.execPath, '..', '..', '..')
  return dirname(process.execPath)
}

export async function instala(l: Lancamento) {
  if (!app.isPackaged) throw new Error('em desenvolvimento não há o que atualizar')
  registra({ tipo: 'atualizacao', texto: `Baixando a versão ${l.versao}` })
  const tmp = join(tmpdir(), `broto-atualizacao-${l.versao}`)
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp, { recursive: true })
  const r = await fetch(l.zip, { signal: AbortSignal.timeout(600_000) })
  if (!r.ok) throw new Error(`o download falhou (${r.status})`)
  const bytes = Buffer.from(await r.arrayBuffer())
  const somas = l.somas ? await (await fetch(l.somas, { signal: AbortSignal.timeout(60_000) })).text() : null
  confereSoma(bytes, somas, l.zip.split('/').pop() ?? '')
  const zip = join(tmp, 'novo.zip')
  writeFileSync(zip, bytes)
  const aqui = ondeEstou()
  // descompacta ao lado do app: trocar de lugar no mesmo disco é instantâneo e não falha no meio
  const ao = join(dirname(aqui), `.broto-atualizacao-${l.versao}`)
  rmSync(ao, { recursive: true, force: true })
  await descompacta(zip, ao)
  const novo =
    process.platform === 'darwin'
      ? join(ao, 'broto.chat.app')
      : join(ao, `broto.chat-${process.platform}-${process.arch}`)
  if (!existsSync(novo)) throw new Error('o pacote baixado não tem o app')
  if (process.platform === 'darwin') {
    try {
      await confereAssinatura(novo, aqui)
    } catch (e) {
      rmSync(ao, { recursive: true, force: true })
      registra({ tipo: 'erro', texto: `Atualização para a ${l.versao} recusada: ${(e as Error).message}` })
      throw e
    }
  }
  const anterior = `${aqui}.anterior`
  writeFileSync(
    marca(),
    JSON.stringify({ de: app.getVersion(), para: l.versao, aqui, anterior, tentativas: 0, em: Date.now() }),
  )
  if (process.platform === 'win32') {
    // no Windows o programa aberto prende a pasta: um script espera o app fechar e troca
    const script = join(tmp, 'troca.cmd')
    writeFileSync(
      script,
      [
        '@echo off',
        'timeout /t 3 /nobreak >nul',
        `if exist "${anterior}" rmdir /s /q "${anterior}"`,
        `move "${aqui}" "${anterior}"`,
        `move "${novo}" "${aqui}"`,
        `rmdir /s /q "${ao}"`,
        `start "" "${join(aqui, 'broto.chat.exe')}"`,
      ].join('\r\n'),
    )
    spawn('cmd', ['/c', script], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
    registra({ tipo: 'atualizacao', texto: `Instalando a versão ${l.versao}` })
    app.exit(0)
    return
  }
  rmSync(anterior, { recursive: true, force: true })
  renameSync(aqui, anterior)
  renameSync(novo, aqui)
  rmSync(ao, { recursive: true, force: true })
  registra({ tipo: 'atualizacao', texto: `Versão ${l.versao} instalada, abrindo de novo` })
  app.relaunch({
    execPath:
      process.platform === 'darwin' ? join(aqui, 'Contents', 'MacOS', 'broto.chat') : process.execPath,
  })
  app.exit(0)
}

/**
 * Ao abrir: se acabou de atualizar, conta a tentativa. Duas aberturas sem chegar a confirmar
 * (o servidor não ligou, o app caiu) e ele volta para a versão de antes.
 */
export function confereAoAbrir() {
  if (!existsSync(marca())) return
  const m = JSON.parse(readFileSync(marca(), 'utf8')) as {
    de: string
    para: string
    aqui: string
    anterior: string
    tentativas: number
  }
  if (app.getVersion() !== m.para) {
    // voltou para a de antes (ou a troca não aconteceu): não há o que conferir
    rmSync(marca(), { force: true })
    return
  }
  m.tentativas++
  writeFileSync(marca(), JSON.stringify(m))
  if (m.tentativas <= 2 || !existsSync(m.anterior) || process.platform === 'win32') return
  registra({ tipo: 'atualizacao', texto: `A versão ${m.para} não abriu direito; voltando para a ${m.de}` })
  // guarda a versão que falhou: sem isso, a madrugada seguinte baixava a mesma de novo (#686)
  const a = config().atualizacao
  salva({
    atualizacao: {
      ...a,
      disponivel: null,
      recusadas: recusa(a.recusadas, m.para),
      desfeita: { de: m.para, para: m.de, em: Date.now(), avisada: false },
    },
  })
  const quebrada = `${m.aqui}.quebrada`
  rmSync(quebrada, { recursive: true, force: true })
  renameSync(m.aqui, quebrada)
  renameSync(m.anterior, m.aqui)
  rmSync(marca(), { force: true })
  app.relaunch({
    execPath:
      process.platform === 'darwin' ? join(m.aqui, 'Contents', 'MacOS', 'broto.chat') : process.execPath,
  })
  app.exit(0)
}

/** Chamado quando o app abriu de verdade (servidor e janela prontos): a versão nova fica. */
export function confirma() {
  if (!existsSync(marca())) return
  const m = JSON.parse(readFileSync(marca(), 'utf8')) as { para: string; anterior: string }
  if (app.getVersion() !== m.para) return
  rmSync(marca(), { force: true })
  rmSync(m.anterior, { recursive: true, force: true })
  registra({ tipo: 'atualizacao', texto: `Atualizado para a versão ${m.para}` })
}

/** De madrugada (entre 4h e 5h), se ligada e ninguém trabalhando: procura e instala. */
export function agendaAtualizacao(semTrabalho: () => Promise<boolean>) {
  const confere = async () => {
    const a = config().atualizacao
    const h = new Date().getHours()
    const ontem = Date.now() - 20 * 3600_000
    if (!a.automatica || h !== 4 || (a.ultimaVerificacao ?? 0) > ontem) return
    try {
      const l = await procura()
      if (l && (await semTrabalho())) await instala(l)
    } catch (e) {
      registra({ tipo: 'erro', texto: `Atualização: ${(e as Error).message}` })
    }
  }
  return setInterval(confere, 15 * 60_000)
}
