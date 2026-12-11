#!/usr/bin/env bun
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, platform } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { spawn, spawnSync } from 'bun'
import { conectaMaquina } from '../../maquina/src/conecta'
import { recursos, tem } from '../../maquina/src/tela'
import raiz from '../../../package.json'
import { diagnostico } from './doctor'

/**
 * `broto`: o broto.chat no seu computador, numa VPS ou ligado à nuvem, num comando só.
 * É o núcleo do app de computador: o app vai chamar estes mesmos comandos.
 */

const RAIZ = resolve(import.meta.dir, '..', '..', '..')
const AJUDA = `broto: o broto.chat no seu computador

  broto iniciar              liga o broto.chat aqui e abre no navegador
      --porta 3000             porta (padrão 3000)
      --dados ~/.broto         onde ficam o banco e as pastas dos agentes
      --publico URL            endereço público, para VPS e máquinas na nuvem
      --sem-abrir              não abre o navegador
  broto verificar            confere o que este computador tem (tela, navegador, Docker)
  broto doctor               diagnostica a instalação: dados, servidor, /api/health e ponte MCP
      --porta 3000             porta do servidor a conferir
  broto preparar             instala a tela e o navegador dos agentes (Linux com apt)
  broto conectar             liga este computador como máquina de um broto.chat
      --servidor URL           o endereço do broto.chat (o seu, de uma VPS ou da nuvem)
      --token T                o token que aparece ao adicionar a máquina
  broto servico instalar     liga o broto.chat sozinho quando o computador ligar (Linux, systemd)
  broto servico remover
`

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    porta: { type: 'string' },
    dados: { type: 'string' },
    publico: { type: 'string' },
    'sem-abrir': { type: 'boolean' },
    servidor: { type: 'string' },
    token: { type: 'string' },
    ajuda: { type: 'boolean', short: 'h' },
  },
})

const [comando = 'ajuda', sub] = positionals
const ok = (s: string) => console.log(`  \x1b[32m✓\x1b[0m ${s}`)
const falta = (s: string) => console.log(`  \x1b[33m✗\x1b[0m ${s}`)
const linux = platform() === 'linux'

function abreNoNavegador(url: string) {
  const prog = platform() === 'darwin' ? 'open' : platform() === 'win32' ? 'explorer' : 'xdg-open'
  if (platform() === 'win32' || tem(prog)) spawn([prog, url], { stdout: 'ignore', stderr: 'ignore' })
}

async function iniciar() {
  const porta = Number(o.porta ?? process.env.PORT ?? 3000)
  const dados = resolve(o.dados ?? process.env.DATA_DIR ?? join(homedir(), '.broto'))
  const web = join(RAIZ, 'apps', 'web', 'dist')
  mkdirSync(dados, { recursive: true })
  if (!existsSync(join(web, 'index.html'))) {
    console.log('Montando a interface (só na primeira vez)…')
    const b = spawnSync(['bun', 'run', '--filter', '@broto/web', 'build'], {
      cwd: RAIZ,
      stdout: 'inherit',
      stderr: 'inherit',
    })
    if (b.exitCode !== 0) process.exit(b.exitCode ?? 1)
  }
  const local = `http://localhost:${porta}`
  const srv = spawn(['bun', join(RAIZ, 'apps', 'server', 'src', 'main.ts')], {
    cwd: RAIZ,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(porta),
      DATA_DIR: dados,
      WEB_DIR: web,
      PUBLIC_URL: o.publico ?? process.env.PUBLIC_URL ?? local,
    },
    stdout: 'inherit',
    stderr: 'inherit',
  })
  const para = () => srv.kill('SIGTERM')
  process.on('SIGINT', para)
  process.on('SIGTERM', para)
  for (let i = 0; i < 100; i++) {
    if (srv.exitCode !== null) process.exit(srv.exitCode)
    const vivo = await fetch(`${local}/api/health`)
      .then((r) => r.ok)
      .catch(() => false)
    if (vivo) {
      console.log(`\nPronto: ${local}${o.publico ? ` (público: ${o.publico})` : ''}. Ctrl+C desliga.`)
      if (!o['sem-abrir']) abreNoNavegador(local)
      break
    }
    await Bun.sleep(150)
  }
  process.exit(await srv.exited)
}

function verificar() {
  console.log('broto.chat neste computador:\n')
  const v = Bun.version.split('.').map(Number)
  if ((v[0] ?? 0) > 1 || ((v[0] ?? 0) === 1 && (v[1] ?? 0) >= 2)) ok(`Bun ${Bun.version}`)
  else falta(`Bun ${Bun.version}: atualize com "bun upgrade"`)
  const r = recursos()
  if (!linux) {
    falta('tela dos agentes: por enquanto só em Linux (aqui eles usam terminal e arquivos)')
  } else {
    if (r.tela) ok('tela dos agentes (Xtigervnc, xdotool, ImageMagick)')
    else falta('tela dos agentes: rode "broto preparar"')
    if (r.janelas) ok(`gerenciador de janelas (${r.janelas})`)
    else falta('gerenciador de janelas: rode "broto preparar"')
  }
  if (r.navegador) ok(`navegador (${r.navegador})`)
  else falta('navegador: instale o Google Chrome ou o Chromium')
  if (tem('docker')) ok('Docker (para máquinas em contêiner)')
  else console.log('  · Docker não encontrado (opcional: máquinas em contêiner)')
  console.log(`\nDados em ${resolve(o.dados ?? join(homedir(), '.broto'))}`)
}

async function doctor() {
  const porta = Number(o.porta ?? process.env.PORT ?? 3000)
  const dados = resolve(o.dados ?? process.env.DATA_DIR ?? join(homedir(), '.broto'))
  console.log('broto doctor:\n')
  const r = await diagnostico({ versao: raiz.version, dados, servidor: `http://localhost:${porta}` })
  for (const c of r) (c.ok ? ok : falta)(c.texto)
  const falhas = r.filter((c) => !c.ok).length
  console.log(falhas ? `\n${falhas} problema(s).` : '\nTudo certo.')
  process.exit(falhas ? 1 : 0)
}

function preparar() {
  if (!linux || !tem('apt-get')) {
    console.log(
      'Por enquanto, "broto preparar" instala sozinho só em Linux com apt. Em outro sistema, os agentes trabalham com terminal e arquivos.',
    )
    return
  }
  const sudo = process.getuid?.() === 0 ? [] : ['sudo']
  const pacotes = [
    'tigervnc-standalone-server',
    'openbox',
    'xdotool',
    'imagemagick',
    'x11-xserver-utils',
    'fonts-noto-color-emoji',
  ]
  console.log(`Vou instalar: ${pacotes.join(' ')}${recursos().navegador ? '' : ' e o navegador'}`)
  const roda = (cmd: string[]) => {
    const p = spawnSync([...sudo, ...cmd], {
      stdout: 'inherit',
      stderr: 'inherit',
      env: { ...process.env, DEBIAN_FRONTEND: 'noninteractive' },
    })
    if (p.exitCode !== 0) process.exit(p.exitCode ?? 1)
  }
  roda(['apt-get', 'update', '-qq'])
  roda(['apt-get', 'install', '-y', '-qq', ...pacotes])
  if (!recursos().navegador) {
    const arq = spawnSync(['dpkg', '--print-architecture']).stdout.toString().trim()
    if (arq === 'amd64') {
      const deb = '/tmp/broto-chrome.deb'
      roda([
        'curl',
        '-fsSL',
        '-o',
        deb,
        'https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb',
      ])
      roda(['apt-get', 'install', '-y', '-qq', deb])
    } else roda(['apt-get', 'install', '-y', '-qq', 'chromium'])
  }
  console.log('')
  verificar()
}

function conectar() {
  const servidor = o.servidor ?? process.env.BROTO_SERVIDOR
  const token = o.token ?? process.env.BROTO_TOKEN
  if (!servidor || !token) {
    console.error('uso: broto conectar --servidor <endereço> --token <token>')
    process.exit(1)
  }
  const m = conectaMaquina({
    servidor,
    token,
    raiz: process.env.BROTO_RAIZ ?? join(homedir(), '.broto-maquina'),
    log: (s) => console.log(`[máquina] ${s}`),
  })
  const sai = () => {
    m.para()
    process.exit(0)
  }
  process.on('SIGINT', sai)
  process.on('SIGTERM', sai)
}

function servico() {
  if (!linux || !tem('systemctl')) {
    console.log('O serviço automático usa o systemd (Linux). Em outro sistema, rode "broto iniciar".')
    return
  }
  const pasta = join(homedir(), '.config', 'systemd', 'user')
  const arq = join(pasta, 'broto.service')
  if (sub === 'remover') {
    spawnSync(['systemctl', '--user', 'disable', '--now', 'broto'])
    rmSync(arq, { force: true })
    spawnSync(['systemctl', '--user', 'daemon-reload'])
    console.log('Serviço removido.')
    return
  }
  if (sub !== 'instalar') {
    console.log('uso: broto servico instalar | remover')
    return
  }
  mkdirSync(pasta, { recursive: true })
  const args = ['iniciar', '--sem-abrir']
  if (o.porta) args.push('--porta', o.porta)
  if (o.dados) args.push('--dados', resolve(o.dados))
  if (o.publico) args.push('--publico', o.publico)
  writeFileSync(
    arq,
    `[Unit]
Description=broto.chat
After=network-online.target

[Service]
ExecStart=${process.execPath} ${join(import.meta.dir, 'main.ts')} ${args.join(' ')}
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
`,
  )
  spawnSync(['systemctl', '--user', 'daemon-reload'])
  const r = spawnSync(['systemctl', '--user', 'enable', '--now', 'broto'], {
    stdout: 'inherit',
    stderr: 'inherit',
  })
  if (r.exitCode !== 0) {
    console.log(`Escrevi ${arq}, mas o systemd não ligou. Veja com "systemctl --user status broto".`)
    return
  }
  console.log(
    'Pronto: o broto.chat liga sozinho com o computador. Numa VPS, rode também "loginctl enable-linger" para ele seguir ligado sem você entrar.',
  )
}

if (o.ajuda || comando === 'ajuda' || comando === 'help') console.log(AJUDA)
else if (comando === 'iniciar') await iniciar()
else if (comando === 'verificar') verificar()
else if (comando === 'doctor') await doctor()
else if (comando === 'preparar') preparar()
else if (comando === 'conectar') conectar()
else if (comando === 'servico') servico()
else {
  console.error(`comando desconhecido: ${comando}\n`)
  console.log(AJUDA)
  process.exit(1)
}
