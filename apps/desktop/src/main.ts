/**
 * broto.chat para Mac, Windows e Linux. Na primeira vez, as boas-vindas perguntam onde o broto
 * roda: neste computador (o app liga o servidor aqui, grátis, os dados ficam aqui), num servidor
 * que a pessoa ou o time já tem (pelo endereço) ou na nuvem. Depois, a interface abre numa
 * janela e fechar a janela não para nada: o broto fica na barra de menu (ou na bandeja) e os
 * agentes seguem trabalhando. Sair de verdade é pelo menu.
 *
 * Em qualquer modo, este computador também pode servir aos agentes: eles veem a tela e mexem no
 * mouse e no teclado (com as permissões do sistema), pela seção "Este computador".
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, hostname } from 'node:os'
import { join } from 'node:path'
import type { AjustesApp, AlcanceApp, EstadoComputador } from '@broto/tipos'
import { avisoDeVersao } from '@broto/tipos/versoes'
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  type IpcMainInvokeEvent,
  ipcMain,
  Menu,
  nativeImage,
  powerMonitor,
  session,
  shell,
  Tray,
} from 'electron'
import {
  DOWNLOAD_TAILSCALE,
  desligaTailscale,
  estadoTailscale,
  ligaTailscale,
  servidoresNaRede,
} from './alcance'
import { agendaAtualizacao, confereAoAbrir, confirma, instala, procura, tentaDeNovo } from './atualiza'
import { pastaPermitida } from './caminhos'
import {
  abreAjustesDoSistema,
  acordado,
  aoMudar,
  atividadeRecente,
  atualizaFerramentas,
  conectorLigado,
  emUso,
  encerraConectores,
  esqueceMaquina,
  ferramentasConhecidas,
  guardaMaquina,
  ligaMaquinasSalvas,
  naoDorme,
  paraTodas,
  pedePermissao,
  permissoes,
  registra,
} from './computador'
import { cifra, config, salva } from './config'
import { agendaCopias, copiaAgora, copias, pastaDasCopias, restaura } from './copias'
import { criaPonteNotch, notchLigado, type PonteNotch, perguntaTemNotch } from './notch'
import { AssinanteNotch } from './notchEventos'
import { ServidorDoNotch } from './notchServidor'
import {
  dados,
  defineEnderecoTailscale,
  ehBroto,
  endereco,
  enderecoPublico,
  ligaServidor,
  PORTA_PREFERIDA,
  paraServidor,
  recursos,
  registros,
  rodando,
  saudeDoBroto,
  sistema,
} from './servidorLocal'

const NOME = 'broto.chat'
/** a nuvem do broto.chat (enquanto não abre, a opção avisa e oferece as outras) */
const NUVEM = process.env.BROTO_NUVEM ?? 'https://nuvem.broto.chat'
const INSTALAR = 'curl -fsSL https://raw.githubusercontent.com/enrick-dev/broto-chat/main/instalar.sh | sh'
const mac = process.platform === 'darwin'

app.setName(NOME)
if (!app.requestSingleInstanceLock()) app.quit()

const pastaDoApp = app.getAppPath()
let janela: BrowserWindow | null = null
let inicio: BrowserWindow | null = null
let bandeja: Tray | null = null
let saindo = false
let erroDoInicio = ''

/** De onde a interface vem agora: o servidor daqui, um servidor da pessoa ou a nuvem. */
function origem(): string {
  const c = config()
  return c.modo === 'local' ? endereco() : c.endereco.replace(/\/$/, '')
}
const daOrigem = (url: string) => {
  const o = origem()
  return Boolean(o) && (url === o || url.startsWith(`${o}/`))
}

// ---- janelas

const fundo = '#0e0e0e'
const comBarra = mac
  ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 16, y: 13 } }
  : { autoHideMenuBar: true }
const icone = () => nativeImage.createFromPath(join(recursos, 'icone.png'))

function abreInicio(erro = '') {
  erroDoInicio = erro
  if (inicio) {
    inicio.webContents.reload()
    inicio.show()
    return
  }
  inicio = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 720,
    minHeight: 560,
    title: NOME,
    show: false,
    backgroundColor: fundo,
    icon: icone(),
    ...comBarra,
    webPreferences: {
      preload: join(pastaDoApp, 'dist', 'preloadInicio.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  inicio.once('ready-to-show', () => inicio?.show())
  inicio.loadFile(join(recursos, 'inicio', 'index.html'))
  inicio.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  inicio.webContents.on('will-navigate', (e) => e.preventDefault())
  inicio.on('closed', () => {
    inicio = null
    if (!janela && !saindo && !config().modo) app.quit()
  })
}

/**
 * Abre a janela do app. Vindo da tela de início, nasce no mesmo lugar e tamanho
 * dela e a de início só some depois que a nova aparece: sem piscar nem "reabrir".
 */
function abreJanela(daInicio?: BrowserWindow | null) {
  if (!config().modo) return abreInicio()
  if (janela) {
    if (janela.isMinimized()) janela.restore()
    janela.show()
    janela.focus()
    if (daInicio && !daInicio.isDestroyed()) daInicio.destroy()
    return
  }
  const larga = daInicio && !daInicio.isDestroyed() ? daInicio.getBounds() : { width: 1320, height: 860 }
  janela = new BrowserWindow({
    ...larga,
    minWidth: 760,
    minHeight: 520,
    title: NOME,
    show: false,
    backgroundColor: fundo,
    icon: icone(),
    ...comBarra,
    webPreferences: {
      preload: join(pastaDoApp, 'dist', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  })
  janela.once('ready-to-show', () => {
    if (daInicio && !daInicio.isDestroyed() && daInicio.isMaximized()) janela?.maximize()
    janela?.show()
    if (daInicio && !daInicio.isDestroyed()) daInicio.destroy()
  })
  if (origem()) janela.loadURL(origem())
  else janela.loadFile(join(recursos, 'inicio', 'carregando.html'))
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (daOrigem(url)) return { action: 'allow' }
    if (/^https?:|^mailto:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  janela.webContents.on('will-navigate', (e, url) => {
    if (daOrigem(url) || url.startsWith('file:')) return
    // o login da empresa (SSO) passa pelo provedor e volta: deixa a janela seguir
    if (/^https:/.test(url)) return
    e.preventDefault()
  })
  janela.on('close', (e) => {
    if (saindo) return
    e.preventDefault()
    janela?.hide()
  })
  janela.on('closed', () => {
    janela = null
  })
}

const carrega = () => {
  if (janela && origem()) janela.loadURL(origem())
}

// ---- ligar conforme o modo

async function liga() {
  const c = config()
  if (c.modo === 'local') {
    if (c.alcance.tipo === 'tailscale' || c.alcance.tipo === 'funnel') {
      const t = await estadoTailscale()
      if (t.nome) defineEnderecoTailscale(`https://${t.nome}`)
    }
    await ligaServidor((erro) => {
      registra({ tipo: 'erro', texto: erro })
      dialog.showErrorBox('O broto.chat parou', erro)
    })
    registra({ tipo: 'servidor', texto: `Servidor ligado em ${endereco()}` })
  } else if (c.modo) {
    const versao = await ehBroto(c.endereco, 8000)
    if (!versao) throw new Error(`não alcancei ${c.endereco}`)
    registra({ tipo: 'app', texto: `Conectado a ${c.endereco}` })
    // app e servidor em versões que não combinam: avisa em vez de quebrar em silêncio
    const aviso = avisoDeVersao(app.getVersion(), (await saudeDoBroto(c.endereco, 8000)) ?? {})
    if (aviso) {
      registra({ tipo: 'erro', texto: aviso.texto })
      void dialog.showMessageBox({
        type: 'warning',
        title: aviso.quem === 'app' ? 'O app precisa de atualização' : 'O servidor precisa de atualização',
        message: aviso.texto,
      })
    }
  }
  carrega()
  await ligaMaquinasSalvas()
  confirma()
  atualizaBandeja()
}

async function reiniciaServidor() {
  if (config().modo !== 'local') return
  await paraServidor()
  await ligaServidor((erro) => dialog.showErrorBox('O broto.chat parou', erro))
  registra({ tipo: 'servidor', texto: 'Servidor reiniciado' })
  carrega()
}

async function trocaModo() {
  encerraConectores()
  await paraServidor()
  salva({ modo: null })
  janela?.destroy()
  janela = null
  abreInicio()
  atualizaBandeja()
}

// ---- abrir ao ligar o computador

function abreAoLigar(): boolean {
  if (process.platform === 'linux')
    return existsSync(join(homedir(), '.config', 'autostart', 'broto.chat.desktop'))
  return app.getLoginItemSettings().openAtLogin
}
function mudaAbreAoLigar(ligado: boolean) {
  if (process.platform === 'linux') {
    const arq = join(homedir(), '.config', 'autostart', 'broto.chat.desktop')
    if (!ligado) return rmSync(arq, { force: true })
    mkdirSync(join(homedir(), '.config', 'autostart'), { recursive: true })
    writeFileSync(
      arq,
      `[Desktop Entry]\nType=Application\nName=broto.chat\nExec="${process.execPath}" --escondido\nX-GNOME-Autostart-enabled=true\n`,
    )
    return
  }
  app.setLoginItemSettings({ openAtLogin: ligado, args: ['--escondido'] })
}
const abertoEscondido = () =>
  app.getLoginItemSettings().wasOpenedAtLogin || process.argv.includes('--escondido')

// ---- barra de menu (ou bandeja)

function atualizaBandeja() {
  if (!bandeja) {
    const img = nativeImage.createFromPath(join(recursos, mac ? 'trayTemplate.png' : 'icone.png'))
    if (mac) img.setTemplateImage(true)
    bandeja = new Tray(mac ? img : img.resize({ width: 16, height: 16 }))
    bandeja.setToolTip(NOME)
    if (!mac) bandeja.on('click', () => abreJanela())
  }
  const c = config()
  const usando = emUso()
  const onde =
    c.modo === 'local'
      ? `Neste computador · ${rodando() ? 'ligado' : 'desligado'}`
      : c.modo
        ? `Em ${c.endereco.replace(/^https?:\/\//, '')}`
        : 'Escolha onde o broto roda'
  bandeja.setContextMenu(
    Menu.buildFromTemplate([
      { label: onde, enabled: false },
      ...(usando.length
        ? [
            {
              label: `${usando.length === 1 ? 'Um agente está' : `${usando.length} agentes estão`} usando este computador`,
              enabled: false,
            },
            {
              label: 'Parar os agentes neste computador',
              click: () => {
                paraTodas()
                atualizaBandeja()
              },
            },
          ]
        : []),
      { type: 'separator' },
      { label: 'Abrir o broto.chat', click: () => abreJanela() },
      { label: 'Este computador…', enabled: Boolean(c.modo), click: () => vai('ajustes/computador') },
      { label: 'Abrir no navegador', enabled: Boolean(origem()), click: () => shell.openExternal(origem()) },
      { type: 'separator' },
      {
        label: mac ? 'Abrir ao ligar o Mac' : 'Abrir ao ligar o computador',
        type: 'checkbox',
        checked: abreAoLigar(),
        click: (item) => {
          mudaAbreAoLigar(item.checked)
          atualizaBandeja()
        },
      },
      { label: 'Trocar onde o broto roda…', click: () => trocaModo() },
      { type: 'separator' },
      { label: 'Sair do broto.chat', accelerator: mac ? 'Command+Q' : 'Ctrl+Q', click: () => app.quit() },
    ]),
  )
}

function vai(rota: string) {
  abreJanela()
  janela?.webContents.executeJavaScript(
    `window.dispatchEvent(new CustomEvent('broto:ir', { detail: ${JSON.stringify(rota)} }))`,
  )
}

function montaMenu() {
  const ajuda = [
    { label: 'Abrir no navegador', click: () => origem() && shell.openExternal(origem()) },
    { label: 'Mostrar a pasta dos dados', click: () => shell.openPath(dados) },
    { label: 'Mostrar o registro do servidor', click: () => shell.openPath(join(registros, 'servidor.log')) },
  ]
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(mac
        ? [
            {
              label: NOME,
              submenu: [
                { role: 'about' as const, label: 'Sobre o broto.chat' },
                { type: 'separator' as const },
                { label: 'Ajustes…', accelerator: 'Command+,', click: () => vai('ajustes') },
                { label: 'Este computador…', click: () => vai('ajustes/computador') },
                { type: 'separator' as const },
                { role: 'hide' as const, label: 'Ocultar o broto.chat' },
                { role: 'hideOthers' as const, label: 'Ocultar os outros' },
                { role: 'unhide' as const, label: 'Mostrar tudo' },
                { type: 'separator' as const },
                { role: 'quit' as const, label: 'Sair do broto.chat' },
              ],
            },
          ]
        : [
            {
              label: 'Arquivo',
              submenu: [
                { label: 'Ajustes…', accelerator: 'Ctrl+,', click: () => vai('ajustes') },
                { label: 'Este computador…', click: () => vai('ajustes/computador') },
                { type: 'separator' as const },
                { role: 'quit' as const, label: 'Sair' },
              ],
            },
          ]),
      {
        label: 'Editar',
        submenu: [
          { role: 'undo', label: 'Desfazer' },
          { role: 'redo', label: 'Refazer' },
          { type: 'separator' },
          { role: 'cut', label: 'Recortar' },
          { role: 'copy', label: 'Copiar' },
          { role: 'paste', label: 'Colar' },
          { role: 'pasteAndMatchStyle', label: 'Colar sem formatação' },
          { role: 'selectAll', label: 'Selecionar tudo' },
        ],
      },
      {
        label: 'Visualizar',
        submenu: [
          { role: 'reload', label: 'Recarregar' },
          { role: 'toggleDevTools', label: 'Ferramentas do desenvolvedor' },
          { type: 'separator' },
          { role: 'resetZoom', label: 'Tamanho real' },
          { role: 'zoomIn', label: 'Aumentar' },
          { role: 'zoomOut', label: 'Diminuir' },
          { type: 'separator' },
          { role: 'togglefullscreen', label: 'Tela cheia' },
        ],
      },
      {
        label: 'Janela',
        submenu: [
          { role: 'minimize', label: 'Minimizar' },
          { role: 'zoom', label: 'Zoom' },
          { role: 'close', label: 'Fechar a janela' },
        ],
      },
      { role: 'help', label: 'Ajuda', submenu: ajuda },
    ]),
  )
}

// ---- boas-vindas

const progresso = (p: string) => inicio?.webContents.send('broto:inicio:progresso', p)

function normaliza(e: string) {
  let t = e.trim().replace(/\/+$/, '')
  if (!/^https?:\/\//.test(t))
    t = /^(localhost|127\.|\d+\.\d+\.\d+\.\d+)/.test(t) ? `http://${t}` : `https://${t}`
  return t
}

async function encontrados() {
  const achados: { nome: string; endereco: string; aqui?: boolean }[] = []
  for (const p of [PORTA_PREFERIDA, 3000]) {
    const e = `http://localhost:${p}`
    if (e !== endereco() && (await ehBroto(e, 800)))
      achados.push({ nome: 'Este computador', endereco: e, aqui: true })
  }
  return [...achados, ...(await servidoresNaRede().catch(() => []))]
}

ipcMain.handle('broto:inicio:info', async () => ({
  versao: app.getVersion(),
  nome: hostname().replace(/\.local$/, ''),
  plataforma: process.platform,
  comando: INSTALAR,
  erro: erroDoInicio,
  anterior: config().endereco,
  temDados: existsSync(join(dados, 'broto.db')),
}))

ipcMain.handle('broto:inicio:local', async () => {
  try {
    progresso('pasta')
    salva({ modo: 'local' })
    progresso('servidor')
    await liga()
    progresso('pronto')
    abreJanela(inicio)
    return { ok: true }
  } catch (e) {
    salva({ modo: null })
    return { ok: false, erro: (e as Error).message }
  }
})

async function entraEm(modo: 'servidor' | 'nuvem', bruto: string) {
  const e = normaliza(bruto)
  if (!(await ehBroto(e, 8000)))
    return {
      ok: false,
      erro:
        modo === 'nuvem'
          ? 'A nuvem do broto.chat ainda não abriu. Use neste computador ou num servidor seu.'
          : `Não achei um broto.chat em ${e}. Confira o endereço (o mesmo que você abre no navegador).`,
    }
  salva({ modo, endereco: e })
  await liga().catch(() => {})
  abreJanela(inicio)
  return { ok: true }
}

ipcMain.handle('broto:inicio:entra', (_e, endereco: string) => entraEm('servidor', String(endereco)))
ipcMain.handle('broto:inicio:nuvem', () => entraEm('nuvem', NUVEM))
ipcMain.handle('broto:inicio:procura', () => encontrados())
ipcMain.handle('broto:inicio:copia', (_e, t: string) => clipboard.writeText(String(t)))
ipcMain.handle('broto:inicio:link', (_e, url: string) => {
  if (/^https:\/\//.test(String(url))) shell.openExternal(String(url))
})

// ---- a seção "Este computador" (só a página do próprio broto pede)

function daPagina(e: IpcMainInvokeEvent) {
  if (!janela || e.sender !== janela.webContents || !daOrigem(e.senderFrame?.url ?? ''))
    throw new Error('pedido de fora do broto.chat')
}
const trata = (canal: string, f: (...a: never[]) => unknown) =>
  ipcMain.handle(`broto:pc:${canal}`, async (e, ...args) => {
    daPagina(e)
    return f(...(args as never[]))
  })
const tenta = async (f: () => Promise<unknown>) => {
  try {
    const r = await f()
    return { ok: true, ...(r && typeof r === 'object' ? r : {}) }
  } catch (e) {
    return { ok: false, erro: (e as Error).message }
  }
}
const avisa = () => janela?.webContents.send('broto:pc:mudou')

/**
 * Entrar neste computador, sem senha (#356/#357): pede ao servidor local um bilhete de uso único
 * com o token do app e entrega à página. Sem servidor local, ou com a entrada desligada (404),
 * devolve null. O bilhete nunca é registrado nem guardado aqui.
 */
trata('entrada-local-bilhete', async () => {
  if (!endereco()) return null
  try {
    const r = await sistema<{ bilhete?: unknown }>('entrada-local', {})
    return typeof r.bilhete === 'string' && r.bilhete ? r.bilhete : null
  } catch {
    return null
  }
})
aoMudar(() => {
  avisa()
  atualizaBandeja()
})

async function estado(): Promise<EstadoComputador> {
  const c = config()
  const ts = await estadoTailscale()
  const perms = permissoes()
  const usando = c.maquinas.some((m) => m.ligada)
  return {
    plataforma: process.platform as EstadoComputador['plataforma'],
    versao: app.getVersion(),
    nome: hostname().replace(/\.local$/, ''),
    modo: c.modo ?? 'local',
    endereco: origem(),
    servidor:
      c.modo === 'local'
        ? {
            rodando: rodando(),
            porta: Number(endereco().split(':').pop()) || null,
            publico: enderecoPublico(),
            registro: join(registros, 'servidor.log'),
          }
        : null,
    permissoes: perms,
    pendencias: usando
      ? perms.filter((p) => p.estado === 'nao' && !['disco', 'microfone'].includes(p.id)).length
      : 0,
    alcance: c.alcance,
    tailscale: { ...ts, download: DOWNLOAD_TAILSCALE },
    abreAoLigar: abreAoLigar(),
    copias: { ...c.copias, lista: c.modo === 'local' ? copias() : [] },
    atualizacao: c.atualizacao,
    naoDormir: c.naoDormir,
    acordado: acordado(),
    notch: { disponivel: temAjudante, temNotch: temNotch(), ligado: notchAgora() },
    maquinas: c.maquinas
      .filter((m) => m.servidor === origem())
      .map(({ token: _, ...m }) => ({ ...m, conectada: conectorLigado({ ...m, token: '' }) })),
    emUso: emUso(),
    ferramentas: ferramentasConhecidas(),
    pastas: pastasDoApp(c.modo === 'local'),
    atividade: atividadeRecente(),
  }
}

// Pastas que a tela mostra e que o canal "abre" aceita: uma lista só, para não divergirem (#548).
function pastasDoApp(local: boolean) {
  return {
    dados: local ? dados : null,
    registros,
    copias: pastaDasCopias(),
    agentes: join(app.getPath('userData'), 'computador', 'agentes'),
  }
}

trata('estado', estado)
trata('permissao', (id: string) => pedePermissao(String(id)).then(avisa))
trata('ajustes-sistema', (id: string) => abreAjustesDoSistema(String(id)))
trata('muda', (a: AjustesApp) => {
  const c = config()
  if (typeof a.abreAoLigar === 'boolean') mudaAbreAoLigar(a.abreAoLigar)
  salva({
    ...(typeof a.naoDormir === 'boolean' ? { naoDormir: a.naoDormir } : {}),
    ...(typeof a.notch === 'boolean' && temAjudante ? { notch: a.notch } : {}),
    ...(a.copias
      ? {
          copias: {
            ...c.copias,
            ...(typeof a.copias.ligadas === 'boolean' ? { ligadas: a.copias.ligadas } : {}),
            ...(Number.isInteger(a.copias.hora) &&
            (a.copias.hora as number) >= 0 &&
            (a.copias.hora as number) < 24
              ? { hora: a.copias.hora as number }
              : {}),
          },
        }
      : {}),
    ...(a.atualizacao
      ? {
          atualizacao: {
            ...c.atualizacao,
            ...(typeof a.atualizacao.automatica === 'boolean'
              ? { automatica: a.atualizacao.automatica }
              : {}),
            ...(a.atualizacao.desfeitaAvisada === true && c.atualizacao.desfeita
              ? { desfeita: { ...c.atualizacao.desfeita, avisada: true } }
              : {}),
          },
        }
      : {}),
  })
  if (typeof a.notch === 'boolean') aplicaNotch()
  avisa()
  atualizaBandeja()
})
trata('alcance', (a: AlcanceApp) =>
  tenta(async () => {
    if (config().modo !== 'local') throw new Error('só vale para o servidor deste computador')
    const antes = config().alcance
    if (a.tipo === 'tailscale' || a.tipo === 'funnel') {
      const porta = Number(endereco().split(':').pop())
      if (antes.tipo === 'tailscale' || antes.tipo === 'funnel') await desligaTailscale()
      const e = await ligaTailscale(porta, a.tipo === 'funnel')
      defineEnderecoTailscale(e)
      salva({ alcance: { tipo: a.tipo } })
      registra({
        tipo: 'servidor',
        texto:
          a.tipo === 'funnel' ? `Aberto na internet em ${e}` : `Alcançável pela rede do Tailscale em ${e}`,
      })
    } else if (a.tipo === 'endereco') {
      const e = normaliza(a.endereco)
      if (!e.startsWith('https://')) throw new Error('use um endereço com https')
      salva({ alcance: { tipo: 'endereco', endereco: e } })
      registra({ tipo: 'servidor', texto: `Alcançável em ${e}` })
    } else {
      salva({ alcance: { tipo: 'local' } })
      registra({ tipo: 'servidor', texto: 'Só neste computador' })
    }
    const tsAntes = antes.tipo === 'tailscale' || antes.tipo === 'funnel'
    if (tsAntes && a.tipo !== 'tailscale' && a.tipo !== 'funnel') await desligaTailscale()
    await reiniciaServidor()
    avisa()
    return { endereco: enderecoPublico() }
  }),
)
trata('copia', () => tenta(() => copiaAgora('pedido').then(avisa)))
trata('restaura', (caminho: string) =>
  tenta(async () => {
    if (!copias().some((x) => x.caminho === caminho)) throw new Error('essa cópia não é desta pasta')
    const { response } = await dialog.showMessageBox(janela as BrowserWindow, {
      type: 'warning',
      buttons: ['Restaurar', 'Cancelar'],
      defaultId: 1,
      cancelId: 1,
      message: 'Restaurar esta cópia?',
      detail: 'O broto.chat volta ao que era nessa hora. O de agora vira uma cópia, para dar para voltar.',
    })
    if (response !== 0) throw new Error('cancelado')
    encerraConectores()
    await paraServidor()
    restaura(caminho)
    await ligaServidor((erro) => dialog.showErrorBox('O broto.chat parou', erro))
    await ligaMaquinasSalvas()
    carrega()
  }),
)
trata('outra-pasta', async () => {
  const r = await dialog.showOpenDialog(janela as BrowserWindow, {
    title: 'Onde guardar uma cópia também',
    properties: ['openDirectory', 'createDirectory'],
  })
  if (!r.canceled && r.filePaths[0]) salva({ copias: { ...config().copias, outraPasta: r.filePaths[0] } })
  avisa()
})
trata('procura-atualizacao', async () => {
  try {
    const l = await procura()
    avisa()
    return { versao: l?.versao ?? null }
  } catch (e) {
    return { versao: null, erro: (e as Error).message }
  }
})
trata('atualiza', () =>
  tenta(async () => {
    const l = await procura()
    if (!l) throw new Error('já está na versão mais nova')
    await instala(l)
  }),
)
trata('tenta-de-novo', (versao: string) =>
  tenta(async () => {
    const v = String(versao).replace(/^v/, '')
    if (!config().atualizacao.recusadas.includes(v)) throw new Error('essa versão não foi desfeita')
    tentaDeNovo(v)
    const l = await procura()
    avisa()
    if (!l) throw new Error('já está na versão mais nova')
    await instala(l)
  }),
)
trata('reinicia', reiniciaServidor)
trata(
  'liga-maquina',
  (m: { workspaceId: string; workspaceNome: string; maquinaId: string; token?: string; ligada: boolean }) =>
    tenta(async () => {
      const servidor = origem()
      const ja = config().maquinas.find((x) => x.servidor === servidor && x.workspaceId === m.workspaceId)
      const token = m.token ? cifra(String(m.token)) : ja?.token
      if (!token) throw new Error('falta o token da máquina')
      await guardaMaquina({
        servidor,
        workspaceId: String(m.workspaceId),
        workspaceNome: String(m.workspaceNome).slice(0, 80),
        maquinaId: String(m.maquinaId),
        token,
        ligada: Boolean(m.ligada),
      })
      avisa()
    }),
)
trata('esquece-maquina', (workspaceId: string) => {
  esqueceMaquina(origem(), String(workspaceId))
  avisa()
})
trata('para-todas', () => {
  paraTodas()
  avisa()
})
trata('troca-modo', trocaModo)
trata('abre', (caminho: unknown) => {
  // só as pastas do próprio app, comparadas depois de resolver ../ e links (#548)
  const permitidas = Object.values(pastasDoApp(config().modo === 'local')).filter((p): p is string =>
    Boolean(p),
  )
  const pasta = pastaPermitida(caminho, permitidas)
  if (pasta) return shell.openPath(pasta)
  console.warn('[abre] caminho recusado: fora das pastas do app')
})

// ---- Broto no notch (ADR 0039, passo 5): só Mac, com o ajudante dentro do app

const ajudanteNotch = join(recursos, 'broto-notch')
const temAjudante = mac && existsSync(ajudanteNotch)
/** Se alguma tela tem notch. Até o ajudante responder (uma vez só, na abertura), conta como não. */
let temNotchCache = false
const temNotch = () => temNotchCache
let ponteNotch: PonteNotch | null = null
/** O notch ao vivo: o SSE do servidor, pela sessão do app, traduzido para o ajudante (#630). */
let assinanteNotch: AssinanteNotch | null = null
const notchAgora = () =>
  notchLigado({ plataforma: process.platform, temAjudante, escolha: config().notch, temNotch: temNotch() })

/** Liga ou desliga o ajudante conforme o ajuste. Desligar encerra o processo dele. */
function aplicaNotch() {
  if (!notchAgora()) {
    if (ponteNotch && ponteNotch.estado !== 'desligada') {
      ponteNotch.desliga()
      registra({ tipo: 'app', texto: 'Broto no notch desligado' })
    }
    assinanteNotch?.desliga()
    return
  }
  ponteNotch ??= criaPonteNotch(ajudanteNotch, {
    registra: (texto) => console.warn(`[notch] ${texto}`),
    // aprovar e recusar pelo notch chegam no passo 4; até lá, qualquer ação abre o app
    aoAgir: () => abreJanela(),
  })
  if (ponteNotch && (ponteNotch.estado === 'desligada' || ponteNotch.estado === 'desistiu')) {
    ponteNotch.liga()
    registra({ tipo: 'app', texto: 'Broto no notch ligado' })
  }
  const ponte = ponteNotch
  if (!ponte) return
  assinanteNotch ??= new AssinanteNotch({
    servidor: () =>
      origem() ? new ServidorDoNotch(origem(), (url, init) => session.defaultSession.fetch(url, init)) : null,
    fluxo: (url, init) => session.defaultSession.fetch(url, init),
    envia: (m) => ponte.envia(m),
    registra: (texto) => console.warn(`[notch] ${texto}`),
  })
  assinanteNotch.liga()
}

// ---- ciclo de vida

// o Mac acordou: a conexão do notch com o servidor costuma ter morrido, então refaz na hora
powerMonitor.on('resume', () => assinanteNotch?.acordou())

app.on('second-instance', () => abreJanela())
app.on('activate', () => abreJanela())
app.on('window-all-closed', () => {
  // o broto continua na barra de menu (ou na bandeja)
})
app.on('before-quit', (e) => {
  if (saindo) return
  saindo = true
  e.preventDefault()
  encerraConectores()
  assinanteNotch?.desliga()
  ponteNotch?.desliga()
  paraServidor().then(() => app.quit())
})

ipcMain.on('broto:marca', (_e, n: unknown) => {
  const total = Number(n) || 0
  if (mac) app.dock?.setBadge(total > 0 ? String(total) : '')
  else app.setBadgeCount(total)
})

/** A cada 20 s: há agente trabalhando? (não dormir) e a barra de menu em dia. */
async function trabalhando(): Promise<boolean> {
  if (config().modo !== 'local' || !rodando()) return emUso().length > 0
  try {
    return (await sistema<{ trabalhando: number }>('estado')).trabalhando > 0
  } catch {
    return false
  }
}

app.whenReady().then(async () => {
  confereAoAbrir()
  app.setAboutPanelOptions({
    applicationName: NOME,
    applicationVersion: app.getVersion(),
    copyright: 'AGPL-3.0',
    credits: 'Agentes de IA de qualquer provedor, trabalhando com o seu time.',
  })
  // microfone (ditado) e notificações só para a página do próprio broto
  session.defaultSession.setPermissionRequestHandler((wc, permissao, ok) => {
    ok(
      daOrigem(wc.getURL()) &&
        ['media', 'notifications', 'clipboard-sanitized-write', 'fullscreen'].includes(permissao),
    )
  })
  montaMenu()
  atualizaBandeja()
  // a pergunta ao ajudante não trava a abertura; o ajuste vale assim que ele responde
  if (temAjudante)
    perguntaTemNotch(ajudanteNotch).then((sim) => {
      temNotchCache = sim
      aplicaNotch()
    })
  else aplicaNotch()
  atualizaFerramentas().then(avisa)
  agendaCopias(() => config().modo === 'local' && rodando())
  agendaAtualizacao(async () => !(await trabalhando()))
  setInterval(async () => {
    naoDorme(await trabalhando())
    atualizaBandeja()
  }, 20_000)

  if (!config().modo) return abreInicio()
  if (!abertoEscondido()) abreJanela()
  try {
    await liga()
  } catch (erro) {
    registra({ tipo: 'erro', texto: (erro as Error).message })
    if (config().modo === 'local') {
      dialog.showErrorBox(
        'O broto.chat não ligou',
        `${(erro as Error).message}\n\nO registro está em ${join(registros, 'servidor.log')}.`,
      )
      saindo = true
      app.quit()
      return
    }
    // o servidor de fora não respondeu: as boas-vindas explicam e deixam tentar ou trocar
    janela?.destroy()
    janela = null
    abreInicio(`Não alcancei ${config().endereco}. Ele pode estar desligado, ou a rede mudou.`)
  }
})
