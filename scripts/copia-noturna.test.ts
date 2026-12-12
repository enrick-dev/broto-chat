import { expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// o script da cópia mora dentro do instalar.sh (o instalador roda por curl | sh); aqui ele é
// extraído e executado de verdade com um "servidor" de mentira que só cria o arquivo.
const instalador = readFileSync(new URL('../instalar.sh', import.meta.url), 'utf8')
const script = instalador.split("<<'COPIA_SH'\n")[1]?.split('\nCOPIA_SH\n')[0] ?? ''

function prepara() {
  const raiz = mkdtempSync(join(tmpdir(), 'broto-copia-'))
  const bin = join(raiz, 'broto-servidor')
  writeFileSync(bin, '#!/bin/sh\n[ "$1" = copia ] && echo "banco de $(date +%s%N)" > "$2"\n')
  chmodSync(bin, 0o755)
  const sh = join(raiz, 'broto-copia')
  writeFileSync(sh, script)
  chmodSync(sh, 0o755)
  return { raiz, bin, sh, dados: join(raiz, 'dados') }
}

const roda = (p: ReturnType<typeof prepara>, extra: Record<string, string> = {}) =>
  Bun.spawnSync(['sh', p.sh], {
    env: { PATH: process.env.PATH ?? '', DATA_DIR: p.dados, BROTO_BIN: p.bin, ...extra },
  })

test('o instalador instala o script, o serviço e o timer noturno', () => {
  expect(script).toContain('"$BIN" copia')
  expect(instalador).toContain('broto-chat-copia.timer')
  expect(instalador).toContain('OnCalendar=*-*-* 03:30:00')
  expect(instalador).toContain('enable --now broto-chat-copia.timer')
  expect(Bun.spawnSync(['sh', '-n', new URL('../instalar.sh', import.meta.url).pathname]).exitCode).toBe(0)
})

test('mantém só as 14 cópias mais novas', () => {
  const p = prepara()
  const pasta = join(p.dados, 'copias')
  Bun.spawnSync(['mkdir', '-p', pasta])
  for (let d = 1; d <= 20; d++)
    writeFileSync(join(pasta, `broto-2026-11-${String(d).padStart(2, '0')}_03-30-00.db`), 'x')
  const r = roda(p)
  expect(r.exitCode).toBe(0)
  const ficaram = readdirSync(pasta).filter((n) => n.endsWith('.db'))
  expect(ficaram.length).toBe(14)
  expect(ficaram).not.toContain('broto-2026-11-01_03-30-00.db')
  expect(ficaram).toContain('broto-2026-11-20_03-30-00.db')
  expect(readdirSync(pasta).some((n) => n.endsWith('.parcial'))).toBe(false)
})

test('envio para fora vai cifrado e volta com a senha', () => {
  const p = prepara()
  const fora = join(p.raiz, 'fora')
  const senha = join(p.raiz, 'senha')
  writeFileSync(senha, 'uma-senha-longa-so-de-teste\n', { mode: 0o600 })
  const r = roda(p, { COPIA_FORA_PASTA: fora, COPIA_FORA_SENHA_ARQUIVO: senha })
  expect(r.exitCode).toBe(0)
  const enc = readdirSync(fora)
  expect(enc.length).toBe(1)
  const cifrada = readFileSync(join(fora, enc[0] as string))
  expect(cifrada.toString('latin1')).not.toContain('banco de')
  const original = readdirSync(join(p.dados, 'copias')).find((n) => n.endsWith('.db')) as string
  const volta = join(p.raiz, 'volta.db')
  const d = Bun.spawnSync([
    'openssl',
    'enc',
    '-d',
    '-aes-256-cbc',
    '-pbkdf2',
    '-iter',
    '600000',
    '-in',
    join(fora, enc[0] as string),
    '-out',
    volta,
    '-pass',
    `file:${senha}`,
  ])
  expect(d.exitCode).toBe(0)
  expect(readFileSync(volta, 'utf8')).toBe(readFileSync(join(p.dados, 'copias', original), 'utf8'))
}, 60_000)

test('sem a senha não envia nada para fora (nunca sem cifrar)', () => {
  const p = prepara()
  const fora = join(p.raiz, 'fora')
  const r = roda(p, { COPIA_FORA_PASTA: fora })
  expect(r.exitCode).not.toBe(0)
  expect(existsSync(fora)).toBe(false)
})

test('broto-servidor copia sem o banco sai com erro e não cria nada', () => {
  const dados = mkdtempSync(join(tmpdir(), 'broto-copia-sem-banco-'))
  const destino = join(dados, 'copia.db')
  const main = new URL('../apps/server/src/main.ts', import.meta.url).pathname
  const r = Bun.spawnSync(['bun', main, 'copia', destino], {
    env: { PATH: process.env.PATH ?? '', HOME: dados, DATA_DIR: dados },
  })
  expect(r.exitCode).not.toBe(0)
  expect(existsSync(join(dados, 'broto.db'))).toBe(false)
  expect(existsSync(destino)).toBe(false)
}, 30_000)

test('o serviço da cópia não recebe o ambiente do servidor (BROTO_SECRET)', () => {
  const unit = instalador.split('broto-chat-copia.service')[1]?.split('\nEOF\n')[0] ?? ''
  expect(unit).toContain('Environment=DATA_DIR=$DADOS')
  expect(unit).not.toContain('EnvironmentFile=$AMBIENTE')
  expect(unit).toContain('ProtectHome=true')
  expect(unit).toContain('PrivateTmp=true')
})

test('se a cópia falha, não sobra arquivo .parcial', () => {
  const p = prepara()
  writeFileSync(p.bin, '#!/bin/sh\necho "pela metade" > "$2"\nexit 1\n')
  const r = roda(p)
  expect(r.exitCode).not.toBe(0)
  expect(readdirSync(join(p.dados, 'copias'))).toEqual([])
})
