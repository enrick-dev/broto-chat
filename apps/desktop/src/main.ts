/**
 * broto.chat para Mac. O app liga o servidor do broto (compilado, sem precisar de Bun instalado)
 * neste computador e abre a interface numa janela. Fechar a janela não para nada: o broto fica
 * na barra de menu e os agentes seguem trabalhando (rotinas, webhooks, tarefas longas). Sair de
 * verdade é pelo menu ou ⌘Q.
 */
import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  safeStorage,
  session,
  shell,
  Tray,
} from 'electron'

const NOME = 'broto.chat'
const PORTA_PREFERIDA = 47821

app.setName(NOME)

// um broto por computador: abrir de novo traz a janela que já existe
if (!app.requestSingleInstanceLock()) app.quit()

const empacotado = app.isPackaged
// a pasta do app (dentro do .app é o app.asar); __dirname não serve: o empacotador o fixa
const pastaDoApp = app.getAppPath()
const recursos = empacotado ? process.resourcesPath : join(pastaDoApp, 'recursos')
const raizRepo = join(pastaDoApp, '..', '..')
const dados = join(app.getPath('userData'), 'dados')
const registros = app.getPath('logs')

let janela: BrowserWindow | null = null
let bandeja: Tray | null = null
let servidor: ChildProcess | null = null
let endereco = ''
let saindo = false
let quedas = 0

// ---- o servidor

/** Uma porta livre: a de sempre (o endereço fica igual entre aberturas) ou outra. */
function portaLivre(preferida: number): Promise<number> {
  const tenta = (p: number) =>
    new Promise<number>((ok, falha) => {
      const s = createServer()
      s.once('error', falha)
      s.listen(p, '127.0.0.1', () => {
        const porta = (s.address() as { port: number }).port
        s.close(() => ok(porta))
      })
    })
  return tenta(preferida).catch(() => tenta(0))
}

/**
 * Apps abertos pelo Finder recebem um PATH mínimo. Os agentes precisam do PATH do terminal da
 * pessoa para achar o Claude Code, o git, o Ollama e o que mais ela instalou.
 */
function pathDoTerminal(): Promise<string> {
  const extras = [
    '/opt/homebrew/bin',
    '/opt/homebrew/sbin',
    '/usr/local/bin',
    join(homedir(), '.bun', 'bin'),
    join(homedir(), '.local', 'bin'),
    join(homedir(), '.npm-global', 'bin'),
  ]
  const junta = (...listas: string[]) =>
    [...new Set(listas.flatMap((l) => l.split(delimiter)).filter(Boolean))].join(delimiter)
  return new Promise((ok) => {
    const shellDaPessoa = process.env.SHELL || '/bin/zsh'
    execFile(shellDaPessoa, ['-ilc', 'printf "%s" "$PATH"'], { timeout: 4000 }, (erro, saida) => {
      ok(
        junta(
          erro ? '' : (String(saida).trim().split('\n').pop() ?? ''),
          process.env.PATH ?? '',
          extras.join(delimiter),
        ),
      )
    })
  })
}

/**
 * O segredo que cifra chaves e senhas do banco fica no Keychain (safeStorage), não num arquivo
 * solto. Quem já tem o arquivo de antes continua com ele.
 */
function segredoMestre(): string | undefined {
  if (existsSync(join(dados, 'segredo'))) return undefined
  const guardado = join(app.getPath('userData'), 'segredo.keychain')
  if (!safeStorage.isEncryptionAvailable()) return undefined
  if (existsSync(guardado)) return safeStorage.decryptString(readFileSync(guardado))
  const novo = randomBytes(32).toString('base64url')
  writeFileSync(guardado, safeStorage.encryptString(novo), { mode: 0o600 })
  return novo
}

async function ligaServidor() {
  mkdirSync(dados, { recursive: true })
  mkdirSync(registros, { recursive: true })
  const porta = await portaLivre(PORTA_PREFERIDA)
  endereco = `http://localhost:${porta}`
  const segredo = segredoMestre()
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: await pathDoTerminal(),
    NODE_ENV: 'production',
    PORT: String(porta),
    PUBLIC_URL: endereco,
    DATA_DIR: dados,
    WEB_DIR: empacotado ? join(recursos, 'web') : join(raizRepo, 'apps', 'web', 'dist'),
    ...(segredo ? { BROTO_SECRET: segredo } : {}),
  }
  const [cmd, args] = empacotado
    ? [join(recursos, 'servidor', 'broto-servidor'), [] as string[]]
    : ['bun', [join(raizRepo, 'apps', 'server', 'src', 'main.ts')]]
  const log = createWriteStream(join(registros, 'servidor.log'), { flags: 'a' })
  log.write(`\n--- ${new Date().toISOString()} ligando em ${endereco}\n`)
  servidor = spawn(cmd, args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
  servidor.stdout?.pipe(log, { end: false })
  servidor.stderr?.pipe(log, { end: false })
  servidor.on('exit', (codigo, sinal) => {
    log.write(`--- servidor saiu (código ${codigo}, sinal ${sinal})\n`)
    servidor = null
    if (saindo) return
    // caiu: tenta de novo com espera crescente; depois de 5 quedas seguidas, avisa
    quedas++
    if (quedas > 5) {
      dialog.showErrorBox(
        'O broto.chat parou',
        `O servidor caiu ${quedas} vezes seguidas. O registro está em ${join(registros, 'servidor.log')}.`,
      )
      return
    }
    setTimeout(() => ligaServidor().then(() => janela?.loadURL(endereco)), 1000 * quedas)
  })
  await esperaPronto()
  quedas = 0
}

async function esperaPronto(limiteMs = 30_000) {
  const fim = Date.now() + limiteMs
  while (Date.now() < fim) {
    try {
      const r = await fetch(`${endereco}/api/health`)
      if (r.ok) return
    } catch {}
    if (!servidor) throw new Error('o servidor não ligou')
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error('o servidor demorou demais para ligar')
}

function paraServidor(): Promise<void> {
  const s = servidor
  if (!s) return Promise.resolve()
  return new Promise((ok) => {
    const prazo = setTimeout(() => {
      s.kill('SIGKILL')
      ok()
    }, 5000)
    s.once('exit', () => {
      clearTimeout(prazo)
      ok()
    })
    s.kill('SIGTERM')
  })
}

// ---- a janela

const CARREGANDO = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#121110;color:#a8a29e;font:13px -apple-system,system-ui,sans-serif;-webkit-app-region:drag}
main{height:100%;display:grid;place-items:center;align-content:center;gap:14px}
.b{width:56px;height:56px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#f8dc7a,#f0c040 60%,#d9a520);animation:r 1.6s ease-in-out infinite}
@keyframes r{50%{transform:scale(.92)}}@media (prefers-reduced-motion:reduce){.b{animation:none}}</style></head>
<body><main><div class="b"></div><div>Ligando o broto.chat…</div></main></body></html>`)}`

function abreJanela() {
  if (janela) {
    if (janela.isMinimized()) janela.restore()
    janela.show()
    janela.focus()
    return
  }
  janela = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 760,
    minHeight: 520,
    title: NOME,
    show: false,
    backgroundColor: '#121110',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 13 },
    webPreferences: {
      preload: join(pastaDoApp, 'dist', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  })
  janela.once('ready-to-show', () => janela?.show())
  janela.loadURL(endereco || CARREGANDO)

  // links de fora abrem no navegador; o broto fica na janela
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(endereco)) return { action: 'allow' }
    if (/^https?:|^mailto:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  janela.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(endereco) || url.startsWith('data:')) return
    // o login da empresa (SSO) passa pelo provedor e volta: deixa a janela seguir
    if (/^https:/.test(url)) return
    e.preventDefault()
  })

  // fechar esconde: os agentes seguem trabalhando na barra de menu
  janela.on('close', (e) => {
    if (saindo) return
    e.preventDefault()
    janela?.hide()
  })
  janela.on('closed', () => {
    janela = null
  })
}

// ---- barra de menu e menus

function montaBandeja() {
  const icone = nativeImage.createFromPath(join(recursos, 'trayTemplate.png'))
  icone.setTemplateImage(true)
  bandeja = new Tray(icone)
  bandeja.setToolTip(NOME)
  const atualiza = () => {
    const entra = app.getLoginItemSettings().openAtLogin
    bandeja?.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Abrir o broto.chat', click: abreJanela },
        { label: 'Abrir no navegador', click: () => endereco && shell.openExternal(endereco) },
        { type: 'separator' },
        {
          label: 'Abrir ao ligar o Mac',
          type: 'checkbox',
          checked: entra,
          click: (item) => {
            app.setLoginItemSettings({ openAtLogin: item.checked })
            atualiza()
          },
        },
        { label: 'Mostrar a pasta dos dados', click: () => shell.openPath(dados) },
        {
          label: 'Mostrar o registro do servidor',
          click: () => shell.openPath(join(registros, 'servidor.log')),
        },
        { type: 'separator' },
        { label: 'Sair do broto.chat', accelerator: 'Command+Q', click: () => app.quit() },
      ]),
    )
  }
  atualiza()
}

function montaMenu() {
  const vai = (rota: string) => () => {
    abreJanela()
    janela?.webContents.executeJavaScript(
      `window.dispatchEvent(new CustomEvent('broto:ir', { detail: ${JSON.stringify(rota)} }))`,
    )
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: NOME,
        submenu: [
          { role: 'about', label: 'Sobre o broto.chat' },
          { type: 'separator' },
          { label: 'Ajustes…', accelerator: 'Command+,', click: vai('ajustes') },
          { type: 'separator' },
          { role: 'hide', label: 'Ocultar o broto.chat' },
          { role: 'hideOthers', label: 'Ocultar os outros' },
          { role: 'unhide', label: 'Mostrar tudo' },
          { type: 'separator' },
          { role: 'quit', label: 'Sair do broto.chat' },
        ],
      },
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
          { type: 'separator' },
          { role: 'front', label: 'Trazer tudo para a frente' },
        ],
      },
      {
        role: 'help',
        label: 'Ajuda',
        submenu: [
          { label: 'Abrir no navegador', click: () => endereco && shell.openExternal(endereco) },
          { label: 'Mostrar a pasta dos dados', click: () => shell.openPath(dados) },
          {
            label: 'Mostrar o registro do servidor',
            click: () => shell.openPath(join(registros, 'servidor.log')),
          },
        ],
      },
    ]),
  )
}

// ---- ciclo de vida

app.on('second-instance', abreJanela)
app.on('activate', abreJanela)
app.on('window-all-closed', () => {
  // no Mac o app continua na barra de menu
})
app.on('before-quit', (e) => {
  if (saindo) return
  saindo = true
  e.preventDefault()
  paraServidor().then(() => app.quit())
})

// a página avisa quantas coisas esperam a pessoa; vira o número no ícone do Dock
ipcMain.on('broto:marca', (_e, n: unknown) => {
  const total = Number(n) || 0
  app.dock?.setBadge(total > 0 ? String(total) : '')
})

app.whenReady().then(async () => {
  app.setAboutPanelOptions({
    applicationName: NOME,
    applicationVersion: app.getVersion(),
    copyright: 'AGPL-3.0',
    credits: 'Agentes de IA de qualquer provedor, trabalhando com o seu time.',
  })
  // microfone (ditado) e notificações só para a página do próprio broto
  session.defaultSession.setPermissionRequestHandler((wc, permissao, ok) => {
    const daqui = wc.getURL().startsWith(endereco)
    ok(daqui && ['media', 'notifications', 'clipboard-sanitized-write', 'fullscreen'].includes(permissao))
  })
  montaMenu()
  montaBandeja()
  // aberto ao ligar o Mac: começa escondido, só na barra de menu
  const escondido = app.getLoginItemSettings().wasOpenedAtLogin
  if (!escondido) abreJanela()
  try {
    await ligaServidor()
    janela?.loadURL(endereco)
  } catch (erro) {
    dialog.showErrorBox(
      'O broto.chat não ligou',
      `${(erro as Error).message}\n\nO registro está em ${join(registros, 'servidor.log')}.`,
    )
    saindo = true
    app.quit()
  }
})
