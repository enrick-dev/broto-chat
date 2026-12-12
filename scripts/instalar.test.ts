import { expect, test } from 'bun:test'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const script = readFileSync(new URL('../instalar.sh', import.meta.url), 'utf8')

function rodarAviso(segredo: string) {
  const fn = script.match(/aviso_segredo\(\) \{[\s\S]*?\n\}/)?.[0] ?? ''
  const r = Bun.spawnSync([
    'sh',
    '-c',
    `AMBIENTE=/etc/broto-chat.env\nBROTO_SECRET='${segredo}'\n${fn}\naviso_segredo`,
  ])
  return r.stdout.toString() + r.stderr.toString()
}

test('o aviso diz onde está o segredo e por que guardar fora, sem o valor', () => {
  const valor = 'valor-secreto-de-teste-123'
  const saida = rodarAviso(valor)
  expect(saida).toContain('BROTO_SECRET')
  expect(saida).toContain('/etc/broto-chat.env')
  expect(saida).toContain('fora do servidor')
  expect(saida).toContain('não restaura o cofre')
  expect(saida).not.toContain(valor)
  expect(saida).not.toContain('—')
})

test('o instalador chama o aviso no fim e nunca imprime o segredo', () => {
  expect(script).toMatch(/\naviso_segredo\n[^\n]*\nexit 0/)
  expect(script).not.toMatch(/(echo|printf|diz)[^\n]*\$SEGREDO/)
})

// ---- #581: valor das opções, soma obrigatória, atualização que volta sozinha

// uma função do instalar.sh: de uma linha só ou com o } sozinho no fim
function funcao(nome: string) {
  const linha = script.match(new RegExp(`^${nome}\\(\\) \\{.*\\}$`, 'm'))?.[0]
  return linha ?? script.match(new RegExp(`^${nome}\\(\\) \\{\\n[\\s\\S]*?\\n\\}`, 'm'))?.[0] ?? ''
}
const base = ['diz', 'falha', 'valor', 'porta_valida'].map(funcao).join('\n')

// roda um trecho com comandos falsos (curl, systemctl, sha256sum) no começo do PATH
function rodar(corpo: string, falsos: Record<string, string>, extra = '') {
  const dir = mkdtempSync(join(tmpdir(), 'instalar-'))
  const bin = join(dir, 'bin')
  mkdirSync(bin)
  for (const [nome, conteudo] of Object.entries(falsos)) {
    writeFileSync(join(bin, nome), `#!/bin/sh\n${conteudo}\n`)
    chmodSync(join(bin, nome), 0o755)
  }
  const r = Bun.spawnSync(
    ['sh', '-c', `set -eu\nSUDO=""\nTMP='${dir}'\nPASTA='${dir}/opt'\n${base}\n${extra}\n${corpo}`],
    {
      env: { PATH: `${bin}:/usr/bin:/bin`, D: dir },
    },
  )
  return { codigo: r.exitCode, saida: r.stdout.toString() + r.stderr.toString(), dir }
}

test('opção sem valor para com mensagem clara, sem erro do shell', () => {
  for (const args of ['--porta', '--dominio --tailscale', '--versao ""']) {
    const r = rodar(`set -- ${args}\nvalor "$@"\necho passou`, {})
    expect(r.codigo).toBe(1)
    expect(r.saida).toContain(`a opção ${args.split(' ')[0]} precisa de um valor`)
    expect(r.saida).not.toContain('passou')
  }
  expect(rodar('set -- --porta 8080\nvalor "$@"\necho passou', {}).saida).toContain('passou')
  expect(script).toMatch(/--porta\) valor "\$@"; porta_valida "\$2"; PORTA=/)
})

const soma = funcao('confere_soma')
const curlSomas = (conteudo: string) => `[ "$3" = "-o" ] || exit 1\nprintf '%s' '${conteudo}' > "$4"`
const sha = 'echo "abc123  $1"'

test('soma SHA-256 confere: instala', () => {
  const r = rodar(
    'confere_soma "$D/x.tar.gz" https://x/SHA256SUMS broto.tar.gz && echo ok',
    {
      curl: curlSomas('abc123  broto.tar.gz\n'),
      sha256sum: sha,
    },
    soma,
  )
  expect(r.saida).toContain('ok')
})

test('sem SHA256SUMS, sem a linha do arquivo ou com soma diferente: não instala', () => {
  const casos: [string, string][] = [
    ['exit 22', 'não deu para baixar a soma'],
    [curlSomas('abc123  outro.tar.gz\n'), 'não está no SHA256SUMS'],
    [curlSomas('fff999  broto.tar.gz\n'), 'não confere (SHA-256)'],
  ]
  for (const [curl, msg] of casos) {
    const r = rodar(
      'confere_soma "$D/x.tar.gz" https://x/SHA256SUMS broto.tar.gz && echo instalou',
      { curl, sha256sum: sha },
      soma,
    )
    expect(r.codigo).toBe(1)
    expect(r.saida).toContain(msg)
    expect(r.saida).not.toContain('instalou')
  }
  // não sobra o caminho antigo, em que a soma era opcional
  expect(script).not.toMatch(/\[ -z "\$ESPERADO" \] \|\|/)
})

const atualiza = ['espera_saude', 'volta_anterior'].map(funcao).join('\n')

test('--atualizar: versão nova que não liga volta para a anterior, que fica no ar', () => {
  // a saúde só responde depois que a anterior volta (marca criada pelo systemctl falso)
  const r = rodar(
    'mkdir -p "$PASTA" "$PASTA.anterior"\ntouch "$PASTA/nova" "$PASTA.anterior/velha"\nsleep() { :; }\nespera_saude 47821 3 || volta_anterior 47821',
    {
      curl: '[ -f "$D/opt/velha" ]',
      systemctl: 'echo "systemctl $*" >> "$D/log"',
    },
    atualiza,
  )
  expect(r.codigo).toBe(1)
  expect(r.saida).toContain('a anterior voltou e está no ar')
  const log = readFileSync(join(r.dir, 'log'), 'utf8')
  expect(log).toContain('systemctl stop broto-chat')
  expect(log).toContain('systemctl restart broto-chat')
  expect(Bun.file(join(r.dir, 'opt', 'velha')).size).toBe(0)
  expect(Bun.file(join(r.dir, 'opt.quebrada', 'nova')).size).toBe(0)
})

test('--atualizar: versão nova que liga fica, sem voltar', () => {
  const r = rodar(
    'mkdir -p "$PASTA" "$PASTA.anterior"\nespera_saude 47821 3 || volta_anterior 47821\necho ficou',
    { curl: 'exit 0', systemctl: 'echo "systemctl $*" >> "$D/log"' },
    atualiza,
  )
  expect(r.saida).toContain('ficou')
  expect(r.saida).not.toContain('voltando')
})

test('--atualizar confere a saúde na porta do serviço instalado', () => {
  expect(script).toMatch(/PORTA_SERVICO="\$\(\$SUDO sed -n 's\/\^PORT=\/\/p' "\$AMBIENTE"/)
  expect(script).toMatch(/espera_saude "\$PORTA_SERVICO" 60 \|\| volta_anterior "\$PORTA_SERVICO"/)
})

test('porta só aceita número de 1 a 65535', () => {
  for (const p of ['0', '65536', 'abc', '80;x', '-1', '0000080']) {
    const r = rodar(`porta_valida '${p}' && echo passou`, {})
    expect(r.saida).toContain('porta inválida')
    expect(r.saida).not.toContain('passou')
  }
  for (const p of ['1', '8080', '65535'])
    expect(rodar(`porta_valida ${p} && echo passou`, {}).saida).toContain('passou')
})

test('--atualizar usa só a última linha PORT= do ambiente', () => {
  expect(script).toMatch(/s\/\^PORT=\/\/p' "\$AMBIENTE" 2>\/dev\/null \| tail -1/)
})

test('o script inteiro barra porta inválida ou sem valor antes de qualquer coisa', () => {
  const casos: [string[], string][] = [
    [['--porta', 'abc'], 'porta inválida'],
    [['--porta', '0'], 'porta inválida'],
    [['--porta', '70000'], 'porta inválida'],
    [['--porta'], 'precisa de um valor'],
  ]
  for (const [args, msg] of casos) {
    const r = Bun.spawnSync(['sh', join(import.meta.dir, '..', 'instalar.sh'), ...args], {
      stderr: 'pipe',
      stdout: 'pipe',
    })
    expect(r.exitCode).toBe(1)
    const erro = r.stderr.toString()
    expect(erro).toContain(msg)
    expect(erro).not.toContain('not found')
  }
})

test('a sintaxe do instalar.sh é válida', () => {
  const r = Bun.spawnSync(['sh', '-n', new URL('../instalar.sh', import.meta.url).pathname])
  expect(r.exitCode).toBe(0)
})

test('o padrão escuta só em 127.0.0.1 e 0.0.0.0 só vem com --inseguro', () => {
  expect(script).toContain('HOST=127.0.0.1')
  const atribuicoes = script.match(/^\s+HOST=0\.0\.0\.0$/gm) ?? []
  expect(atribuicoes.length).toBe(1)
  const i = script.search(/^\s+HOST=0\.0\.0\.0$/m)
  expect(script.lastIndexOf('"$INSEGURO" = 1', i)).toBeGreaterThan(-1)
  expect(script).toContain('--inseguro) INSEGURO=1')
})

test('o fim mostra o túnel SSH no modo local', () => {
  expect(script).toContain('ssh -L $PORTA:127.0.0.1:$PORTA')
})
