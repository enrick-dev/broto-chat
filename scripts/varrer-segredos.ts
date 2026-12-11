// Varredura de segredos nos arquivos versionados (sem rede, sem dependência).
// Uso: bun scripts/varrer-segredos.ts   (sai com 1 se achar algo)
import { readFileSync } from 'node:fs'

export type Achado = { arquivo: string; linha: number; regra: string }

// Os padrões são montados em pedaços para este arquivo não casar com ele mesmo.
const REGRAS: { nome: string; re: RegExp }[] = [
  { nome: 'chave privada', re: new RegExp(`-----BEGIN ${'[A-Z ]*'}PRIVATE ${'KEY'}-----`) },
  { nome: 'chave AWS', re: new RegExp(`\\b(AK${'IA'}|AS${'IA'})[0-9A-Z]{16}\\b`) },
  { nome: 'token GitHub', re: new RegExp(`\\bgh[pousr]${'_'}[A-Za-z0-9]{36,}\\b`) },
  { nome: 'token Slack', re: new RegExp(`\\bxox[baprs]${'-'}[A-Za-z0-9-]{20,}`) },
  { nome: 'chave de IA', re: new RegExp(`\\bsk${'-'}(ant-)?[A-Za-z0-9_-]{32,}`) },
]

export function varrerTexto(arquivo: string, texto: string): Achado[] {
  const achados: Achado[] = []
  texto.split('\n').forEach((linha, i) => {
    for (const r of REGRAS) {
      // Testes usam chaves de IA falsas de propósito.
      if (r.nome === 'chave de IA' && arquivo.endsWith('.test.ts')) continue
      if (r.re.test(linha)) achados.push({ arquivo, linha: i + 1, regra: r.nome })
    }
  })
  return achados
}

if (import.meta.main) {
  const lista = Bun.spawnSync(['git', 'ls-files', '-z']).stdout.toString().split('\0').filter(Boolean)
  const achados: Achado[] = []
  for (const f of lista) {
    if (/\.(png|jpe?g|gif|ico|icns|woff2?|zip|lock)$/.test(f)) continue
    let t: string
    try {
      t = readFileSync(f, 'utf8')
    } catch {
      continue
    }
    achados.push(...varrerTexto(f, t))
  }
  // Nunca imprime o trecho achado, só onde está.
  for (const a of achados) console.error(`${a.arquivo}:${a.linha} ${a.regra}`)
  if (achados.length) process.exit(1)
  console.log(`varredura de segredos ok (${lista.length} arquivos)`)
}
