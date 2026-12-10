import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Ler e mexer na página aberta no navegador do agente, por dentro (Chrome DevTools Protocol).
 * O Chrome abre com `--remote-debugging-port=0`: escolhe uma porta livre, só em 127.0.0.1, e a
 * escreve em `DevToolsActivePort` no perfil do agente. Assim o agente lê o texto da página e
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

/** A porta de depuração do Chrome desse perfil, se ele estiver aberto. */
export function portaDoPerfil(perfil: string) {
  const arq = join(perfil, 'DevToolsActivePort')
  if (!existsSync(arq)) return null
  const porta = Number(readFileSync(arq, 'utf8').split('\n')[0])
  return Number.isFinite(porta) && porta > 0 ? porta : null
}

async function abaAtual(porta: number) {
  const r = await fetch(`http://127.0.0.1:${porta}/json/list`)
  const abas = (await r.json()) as { type: string; url: string; webSocketDebuggerUrl?: string }[]
  // a primeira da lista é a usada mais recentemente
  const aba = abas.find((a) => a.type === 'page' && a.webSocketDebuggerUrl)
  if (!aba?.webSocketDebuggerUrl) throw new Error('o navegador não tem nenhuma aba aberta')
  return aba.webSocketDebuggerUrl
}

/** Roda uma expressão na aba atual e devolve o valor. */
export async function avalia<T>(porta: number, expressao: string, ms = 10_000): Promise<T> {
  const url = await abaAtual(porta)
  const ws = new WebSocket(url)
  return await new Promise<T>((ok, falha) => {
    const prazo = setTimeout(() => {
      ws.close()
      falha(new Error('a página não respondeu a tempo'))
    }, ms)
    const fim = (f: () => void) => {
      clearTimeout(prazo)
      ws.close()
      f()
    }
    ws.onopen = () =>
      ws.send(
        JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: { expression: expressao, returnByValue: true, awaitPromise: true, userGesture: true },
        }),
      )
    ws.onmessage = (ev) => {
      const m = JSON.parse(String(ev.data)) as {
        id?: number
        result?: {
          result?: { value?: unknown }
          exceptionDetails?: { text?: string; exception?: { description?: string } }
        }
        error?: { message: string }
      }
      if (m.id !== 1) return
      if (m.error) return fim(() => falha(new Error(m.error?.message)))
      const ex = m.result?.exceptionDetails
      if (ex) return fim(() => falha(new Error(ex.exception?.description ?? ex.text ?? 'erro na página')))
      fim(() => ok(m.result?.result?.value as T))
    }
    ws.onerror = () => fim(() => falha(new Error('não consegui falar com o navegador')))
  })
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
export async function naPagina(porta: number, a: AcaoPagina): Promise<{ feito: string; pagina: Pagina }> {
  let feito = ''
  if (a.acao === 'clicar') feito = `Cliquei em "${await avalia<string>(porta, jsClicar(a.alvo))}".`
  if (a.acao === 'preencher') {
    const campo = await avalia<string>(porta, jsPreencher(a.alvo, a.texto, Boolean(a.enviar)))
    feito = `Preenchi "${campo}"${a.enviar ? ' e enviei' : ''}.`
  }
  if (a.acao !== 'ler') await Bun.sleep(900)
  // depois de um clique a página pode estar trocando; tenta de novo uma vez
  let pagina: Pagina
  try {
    pagina = await avalia<Pagina>(porta, JS_LER)
  } catch {
    await Bun.sleep(1200)
    pagina = await avalia<Pagina>(porta, JS_LER)
  }
  return { feito, pagina }
}
