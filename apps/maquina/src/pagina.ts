import { type ChildProcess, spawn } from 'node:child_process'
import type { Readable, Writable } from 'node:stream'

/**
 * Ler e mexer na página aberta no navegador do agente, por dentro (Chrome DevTools Protocol).
 * O Chrome abre com `--remote-debugging-pipe`: o protocolo anda por dois canais herdados do
 * processo que o abriu (fds 3 e 4), sem porta TCP nenhuma. Assim nenhum outro usuário do
 * computador (nem outro programa) alcança o navegador do agente: com `--remote-debugging-port`
 * qualquer processo local que ache a porta controla o Chrome e os logins do perfil.
 */

export const ARGS_DEPURACAO = ['--remote-debugging-pipe']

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

interface Resposta {
  id?: number
  result?: Record<string, unknown>
  error?: { message: string }
}

/** O Chrome aberto pelo broto.chat e o canal em pipe até ele. */
export class Navegador {
  private proximo = 1
  private espera = new Map<number, (r: Resposta) => void>()
  private resto = ''
  private entrada: Writable
  readonly proc: ChildProcess

  constructor(args: string[], env?: Record<string, string | undefined>) {
    const [bin, ...resto] = args
    this.proc = spawn(bin as string, resto, {
      env: env as NodeJS.ProcessEnv | undefined,
      stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
    })
    this.entrada = this.proc.stdio[3] as Writable
    const saida = this.proc.stdio[4] as Readable
    // mensagens do protocolo terminam em \0
    saida.on('data', (d: Buffer) => {
      this.resto += d.toString()
      const partes = this.resto.split('\0')
      this.resto = partes.pop() ?? ''
      for (const p of partes) {
        try {
          const m = JSON.parse(p) as Resposta
          if (m.id !== undefined) this.espera.get(m.id)?.(m)
        } catch {}
      }
    })
    this.entrada.addListener('error', () => {})
    saida.addListener('error', () => {})
    ;(this.proc as unknown as { once(ev: string, f: () => void): void }).once('exit', () => {
      for (const f of this.espera.values()) f({ error: { message: 'o navegador fechou' } })
      this.espera.clear()
    })
  }

  get exitCode() {
    return this.proc.exitCode
  }

  kill() {
    this.proc.kill()
  }

  envia(method: string, params: object = {}, sessionId?: string, ms = 10_000) {
    return new Promise<Record<string, unknown>>((ok, falha) => {
      const id = this.proximo++
      const prazo = setTimeout(() => {
        this.espera.delete(id)
        falha(new Error('a página não respondeu a tempo'))
      }, ms)
      this.espera.set(id, (r) => {
        clearTimeout(prazo)
        this.espera.delete(id)
        if (r.error) falha(new Error(r.error.message))
        else ok(r.result ?? {})
      })
      const msg = JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })
      if (!this.entrada.writable) {
        clearTimeout(prazo)
        this.espera.delete(id)
        return falha(new Error('não consegui falar com o navegador'))
      }
      this.entrada.write(`${msg}\0`)
    })
  }

  /** Roda uma expressão na aba atual e devolve o valor. */
  async avalia<T>(expressao: string, ms = 10_000): Promise<T> {
    const { targetInfos } = (await this.envia('Target.getTargets', {}, undefined, ms)) as {
      targetInfos: { targetId: string; type: string }[]
    }
    const aba = targetInfos.find((t) => t.type === 'page')
    if (!aba) throw new Error('o navegador não tem nenhuma aba aberta')
    const { sessionId } = (await this.envia(
      'Target.attachToTarget',
      { targetId: aba.targetId, flatten: true },
      undefined,
      ms,
    )) as { sessionId: string }
    try {
      const r = (await this.envia(
        'Runtime.evaluate',
        { expression: expressao, returnByValue: true, awaitPromise: true, userGesture: true },
        sessionId,
        ms,
      )) as {
        result?: { value?: unknown }
        exceptionDetails?: { text?: string; exception?: { description?: string } }
      }
      const ex = r.exceptionDetails
      if (ex) throw new Error(ex.exception?.description ?? ex.text ?? 'erro na página')
      return r.result?.value as T
    } finally {
      this.envia('Target.detachFromTarget', { sessionId }, undefined, 2000).catch(() => {})
    }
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
