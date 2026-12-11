import { spawn } from 'node:child_process'
import type { EventEmitter } from 'node:events'

/**
 * Ler e mexer na página aberta no navegador do agente, por dentro (Chrome DevTools Protocol).
 * O Chrome abre com `--remote-debugging-pipe` (sem porta de rede). Assim o agente lê o texto da página e
 * clica pelo nome do botão, sem depender só da foto da tela.
 */

export type AcaoPagina =
  | { acao: 'ler' }
  | { acao: 'clicar'; alvo: string }
  | { acao: 'preencher'; alvo: string; texto: string; enviar?: boolean }

export interface Pagina {
  url: string
  titulo: string
  texto: string
  links: { texto: string; href: string }[]
  campos: { tipo: string; nome: string; rotulo: string }[]
}

/**
 * O navegador do agente, falando por um pipe (`--remote-debugging-pipe`): nenhuma porta TCP fica
 * aberta, então outro usuário do mesmo computador não consegue controlar o Chrome do agente (e
 * ler os logins dele). Só quem abriu o processo tem os dois canais (fd 3 e 4), com mensagens JSON
 * separadas por byte nulo.
 */
export interface Navegador {
  /** o Chrome ainda está rodando */
  aberto: boolean
  /** abre um endereço em uma aba nova */
  abre(url: string): Promise<void>
  /** roda uma expressão na aba mais recente e devolve o valor */
  avalia<T>(expressao: string, ms?: number): Promise<T>
  kill(): void
}

type Resposta = { id?: number; result?: unknown; error?: { message: string } }

/** Argumentos que ligam a depuração por pipe (e nunca por porta). */
export const ARGS_DEPURACAO = ['--remote-debugging-pipe']

/** Inicia o Chrome com depuração por pipe. `args` não deve trazer `--remote-debugging-port`. */
export function lancaNavegador(
  bin: string,
  args: string[],
  env?: Record<string, string | undefined>,
): Navegador {
  if (args.some((a) => a.startsWith('--remote-debugging-port') || a.startsWith('--remote-debugging-address')))
    throw new Error('a depuração do navegador não pode usar porta de rede')
  const proc = spawn(bin, [...ARGS_DEPURACAO, ...args], {
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
    ...(env ? { env: env as NodeJS.ProcessEnv } : {}),
  })
  const entra = proc.stdio[3] as NodeJS.WritableStream
  const sai = proc.stdio[4] as NodeJS.ReadableStream
  let aberto = true
  let ultima = ''
  let n = 0
  let resto = ''
  const espera = new Map<number, (r: Resposta) => void>()
  const fecha = () => {
    aberto = false
    for (const f of espera.values()) f({ error: { message: 'o navegador fechou' } })
    espera.clear()
  }
  const ev = proc as unknown as EventEmitter
  ev.once('exit', fecha)
  ev.once('error', fecha)
  entra.on('error', () => {})
  sai.on('data', (d: Buffer) => {
    resto += d.toString('utf8')
    let i = resto.indexOf('\0')
    while (i >= 0) {
      const linha = resto.slice(0, i)
      resto = resto.slice(i + 1)
      try {
        const m = JSON.parse(linha) as Resposta
        if (m.id !== undefined) espera.get(m.id)?.(m)
        if (m.id !== undefined) espera.delete(m.id)
      } catch {}
      i = resto.indexOf('\0')
    }
  })
  const manda = <T>(method: string, params: object = {}, sessionId?: string, ms = 10_000) =>
    new Promise<T>((ok, falha) => {
      if (!aberto) return falha(new Error('o navegador não está aberto'))
      const id = ++n
      const prazo = setTimeout(() => {
        espera.delete(id)
        falha(new Error('a página não respondeu a tempo'))
      }, ms)
      espera.set(id, (r) => {
        clearTimeout(prazo)
        if (r.error) falha(new Error(r.error.message))
        else ok(r.result as T)
      })
      entra.write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`)
    })
  return {
    get aberto() {
      return aberto
    },
    async abre(url) {
      const r = await manda<{ targetId: string }>('Target.createTarget', { url })
      ultima = r.targetId
    },
    async avalia<T>(expressao: string, ms = 10_000) {
      const { targetInfos } = await manda<{ targetInfos: { targetId: string; type: string }[] }>(
        'Target.getTargets',
      )
      const paginas = targetInfos.filter((t) => t.type === 'page')
      const aba = paginas.find((t) => t.targetId === ultima) ?? paginas.at(-1)
      if (!aba) throw new Error('o navegador não tem nenhuma aba aberta')
      const { sessionId } = await manda<{ sessionId: string }>('Target.attachToTarget', {
        targetId: aba.targetId,
        flatten: true,
      })
      try {
        const r = await manda<{
          result?: { value?: unknown }
          exceptionDetails?: { text?: string; exception?: { description?: string } }
        }>(
          'Runtime.evaluate',
          { expression: expressao, returnByValue: true, awaitPromise: true, userGesture: true },
          sessionId,
          ms,
        )
        if (r.exceptionDetails)
          throw new Error(
            r.exceptionDetails.exception?.description ?? r.exceptionDetails.text ?? 'erro na página',
          )
        return r.result?.value as T
      } finally {
        manda('Target.detachFromTarget', { sessionId }).catch(() => {})
      }
    },
    kill() {
      proc.kill()
    },
  }
}

// O código abaixo roda dentro da página. Fica em texto porque vai pelo protocolo.

const ACHA = `
const visivel = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
const rotulo = (el) => (el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText)
  || el.placeholder || el.innerText || el.value || el.name || el.title || '').trim().replace(/\\s+/g, ' ')
const acha = (alvo, seletor) => {
  try { const el = document.querySelector(alvo); if (el) return el } catch {}
  const quer = alvo.trim().toLowerCase()
  const els = [...document.querySelectorAll(seletor)].filter(visivel)
  return els.find((el) => rotulo(el).toLowerCase() === quer) || els.find((el) => rotulo(el).toLowerCase().includes(quer))
}
`

export const JS_LER = `(() => {
${ACHA}
  return {
    url: location.href,
    titulo: document.title,
    texto: (document.body ? document.body.innerText : '').slice(0, 15000),
    links: [...document.links].filter(visivel).slice(0, 80)
      .map((a) => ({ texto: rotulo(a).slice(0, 80), href: a.href })),
    campos: [...document.querySelectorAll('input:not([type=hidden]), textarea, select, button, [role=button]')]
      .filter(visivel).slice(0, 60)
      .map((el) => ({ tipo: el.type || el.tagName.toLowerCase(), nome: el.name || el.id || '', rotulo: rotulo(el).slice(0, 80) })),
  }
})()`

export const jsClicar = (alvo: string) => `(() => {
${ACHA}
  const el = acha(${JSON.stringify(alvo)}, 'a, button, [role=button], [role=link], [role=tab], [role=menuitem], input[type=submit], input[type=button], input[type=checkbox], input[type=radio], label, summary')
  if (!el) throw new Error('não achei nada clicável com ' + ${JSON.stringify(JSON.stringify(alvo))})
  el.scrollIntoView({ block: 'center' })
  el.click()
  return rotulo(el).slice(0, 80) || el.tagName.toLowerCase()
})()`

export const jsPreencher = (alvo: string, texto: string, enviar: boolean) => `(() => {
${ACHA}
  const el = acha(${JSON.stringify(alvo)}, 'input:not([type=hidden]), textarea, select, [contenteditable=true]')
  if (!el) throw new Error('não achei o campo ' + ${JSON.stringify(JSON.stringify(alvo))})
  el.scrollIntoView({ block: 'center' })
  el.focus()
  if (el.isContentEditable) el.innerText = ${JSON.stringify(texto)}
  else {
    // o setter nativo faz React e companhia perceberem a mudança
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(texto)})
  }
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  if (${enviar ? 'true' : 'false'}) {
    if (el.form && el.form.requestSubmit) el.form.requestSubmit()
    else el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  }
  return rotulo(el).slice(0, 80) || el.name || el.tagName.toLowerCase()
})()`

/** Faz a ação na página e devolve como ela ficou. */
export async function naPagina(nav: Navegador, a: AcaoPagina): Promise<{ feito: string; pagina: Pagina }> {
  let feito = ''
  if (a.acao === 'clicar') feito = `Cliquei em "${await nav.avalia<string>(jsClicar(a.alvo))}".`
  if (a.acao === 'preencher') {
    const campo = await nav.avalia<string>(jsPreencher(a.alvo, a.texto, Boolean(a.enviar)))
    feito = `Preenchi "${campo}"${a.enviar ? ' e enviei' : ''}.`
  }
  if (a.acao !== 'ler') await Bun.sleep(900)
  // depois de um clique a página pode estar trocando; tenta de novo uma vez
  let pagina: Pagina
  try {
    pagina = await nav.avalia<Pagina>(JS_LER)
  } catch {
    await Bun.sleep(1200)
    pagina = await nav.avalia<Pagina>(JS_LER)
  }
  return { feito, pagina }
}
