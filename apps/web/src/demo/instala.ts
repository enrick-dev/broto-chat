import { api } from '../api'
import { vai } from '../rota'
import { arquivoDeAgente, arquivoDeEntrega, FonteDemo, responde } from './servidor'

/**
 * Liga a demonstração: /api vai para o servidor em memória, o tempo real para a fonte de
 * mentira, e os links de arquivo abrem num leitor dentro da página.
 */
const fetchOriginal = window.fetch.bind(window)
window.fetch = ((entrada: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
  const caminho = url.replace(/^https?:\/\/[^/]+/, '')
  if (caminho.startsWith('/api')) {
    return responde(init?.method ?? 'GET', caminho, typeof init?.body === 'string' ? init.body : null)
  }
  return fetchOriginal(entrada, init)
}) as typeof fetch
;(window as unknown as { EventSource: unknown }).EventSource = FonteDemo

api.urlEntrega = (_ws, id) => `#arquivo:entrega:${encodeURIComponent(id)}`
// na demonstração não há servidor: mostra o endereço como ficaria rodando local
api.urlGatilho = (token) => `http://localhost:3000/api/gatilho/${token}`
api.urlArquivo = (_ws, agenteId, caminho) =>
  `#arquivo:agente:${encodeURIComponent(agenteId)}:${encodeURIComponent(caminho)}`

// foto da tela: uma área de trabalho desenhada, com uma janela de navegador
const FOTO_TELA = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 800">
<rect width="1280" height="800" fill="#2b2f36"/>
<rect x="80" y="60" width="1120" height="680" rx="10" fill="#f5f5f2"/>
<rect x="80" y="60" width="1120" height="48" rx="10" fill="#dcdcd6"/>
<circle cx="110" cy="84" r="7" fill="#e0685a"/><circle cx="134" cy="84" r="7" fill="#e5b549"/><circle cx="158" cy="84" r="7" fill="#6cbf6a"/>
<rect x="200" y="72" width="760" height="24" rx="12" fill="#fff"/>
<rect x="140" y="150" width="420" height="34" rx="6" fill="#30343b"/>
<rect x="140" y="210" width="980" height="14" rx="7" fill="#c9c9c2"/>
<rect x="140" y="240" width="900" height="14" rx="7" fill="#c9c9c2"/>
<rect x="140" y="270" width="940" height="14" rx="7" fill="#c9c9c2"/>
<rect x="140" y="330" width="460" height="300" rx="10" fill="#e8e6dc"/>
<rect x="640" y="330" width="480" height="300" rx="10" fill="#e8e6dc"/>
</svg>`)}`
api.urlFotoTela = () => FOTO_TELA

// ---- leitor de arquivos

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  )

function inline(s: string) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
}

/** Markdown mínimo: títulos, listas, tabelas e parágrafos. */
function markdown(md: string) {
  const linhas = md.split('\n')
  const out: string[] = []
  let i = 0
  while (i < linhas.length) {
    const l = linhas[i] as string
    if (/^#{1,3} /.test(l)) {
      const n = (l.match(/^#+/) as RegExpMatchArray)[0].length
      out.push(`<h${n}>${inline(l.slice(n + 1))}</h${n}>`)
      i++
    } else if (/^- /.test(l)) {
      const itens: string[] = []
      while (i < linhas.length && /^- /.test(linhas[i] as string))
        itens.push(`<li>${inline((linhas[i++] as string).slice(2))}</li>`)
      out.push(`<ul>${itens.join('')}</ul>`)
    } else if (/^\|/.test(l)) {
      const rows: string[][] = []
      while (i < linhas.length && /^\|/.test(linhas[i] as string)) {
        const r = (linhas[i++] as string)
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim())
        if (!r.every((c) => /^-+$/.test(c))) rows.push(r)
      }
      const [cab, ...corpo] = rows
      out.push(
        `<div class="leitor-tabela"><table><thead><tr>${(cab ?? []).map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${corpo
          .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`,
      )
    } else if (l.trim() === '') i++
    else {
      const par: string[] = []
      while (i < linhas.length && (linhas[i] as string).trim() && !/^(#|- |\|)/.test(linhas[i] as string))
        par.push(linhas[i++] as string)
      out.push(`<p>${inline(par.join(' '))}</p>`)
    }
  }
  return out.join('')
}

const estilo = document.createElement('style')
estilo.textContent = `
.leitor-fundo{position:fixed;inset:0;z-index:1000;background:rgb(0 0 0/.55);display:grid;place-items:center;padding:16px}
.leitor{width:min(720px,100%);max-height:min(86dvh,900px);display:flex;flex-direction:column;background:var(--superficie);color:var(--texto);border:1px solid var(--linha);border-radius:14px;box-shadow:0 24px 60px rgb(0 0 0/.4);overflow:hidden}
.leitor header{display:flex;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid var(--linha)}
.leitor header div{flex:1;min-width:0}
.leitor header strong{display:block;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.leitor header span{font:12px var(--fonte-codigo);color:var(--texto-fraco)}
.leitor header button{font:inherit;font-size:13px;color:var(--texto);background:var(--elevada);border:1px solid var(--linha);border-radius:8px;padding:7px 12px;cursor:pointer;min-height:36px}
.leitor header button:hover{border-color:var(--texto-fraco)}
.leitor article{padding:8px 22px 22px;overflow:auto;font-size:15px;line-height:1.6}
.leitor h1{font-size:22px;margin:16px 0 4px}.leitor h2{font-size:16px;margin:22px 0 6px}.leitor h3{font-size:15px}
.leitor ul{padding-left:20px}.leitor code{font:13px var(--fonte-codigo);background:var(--elevada);padding:1px 5px;border-radius:5px}
.leitor pre{font:13px/1.55 var(--fonte-codigo);background:var(--elevada);padding:14px;border-radius:10px;overflow:auto;white-space:pre}
.leitor-tabela{overflow-x:auto}.leitor table{border-collapse:collapse;width:100%;font-size:14px}
.leitor th,.leitor td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--linha)}.leitor td:not(:first-child){font-variant-numeric:tabular-nums}
.demo-selo{position:fixed;z-index:999;left:50%;top:8px;transform:translateX(-50%);display:flex;align-items:center;gap:6px;font:12px/1.3 var(--fonte-texto);color:var(--texto-suave);background:var(--elevada);border:1px solid var(--linha);border-radius:999px;padding:5px 6px 5px 12px;box-shadow:0 6px 20px rgb(0 0 0/.3);transition:opacity .4s}
.demo-selo button{width:22px;height:22px;border:0;border-radius:50%;background:transparent;color:inherit;font-size:16px;line-height:1;cursor:pointer}
.demo-selo button:hover{background:color-mix(in srgb,var(--texto) 10%,transparent)}
@media (max-width:64rem){.demo-selo{top:6px;max-width:calc(100vw - 24px)}}
`
document.head.append(estilo)

function abreLeitor(arq: { titulo: string; caminho: string; conteudo: string }) {
  const fundo = document.createElement('div')
  fundo.className = 'leitor-fundo'
  const ehMd = /\.md$/i.test(arq.caminho)
  fundo.innerHTML = `<section class="leitor" role="dialog" aria-modal="true" aria-label="${esc(arq.titulo)}">
    <header><div><strong>${esc(arq.titulo)}</strong><span>${esc(arq.caminho)}</span></div>
    <button type="button" data-copiar>Copiar</button><button type="button" data-fechar>Fechar</button></header>
    <article>${ehMd ? markdown(arq.conteudo) : `<pre>${esc(arq.conteudo)}</pre>`}</article></section>`
  const fecha = () => {
    fundo.remove()
    document.removeEventListener('keydown', tecla)
  }
  const tecla = (e: KeyboardEvent) => {
    if (e.key === 'Escape') fecha()
  }
  fundo.addEventListener('click', (e) => {
    const alvo = e.target as HTMLElement
    if (alvo === fundo || alvo.closest('[data-fechar]')) fecha()
    const copiar = alvo.closest('[data-copiar]') as HTMLButtonElement | null
    if (copiar) {
      navigator.clipboard
        ?.writeText(arq.conteudo)
        .then(() => {
          copiar.textContent = 'Copiado'
        })
        .catch(() => {
          copiar.textContent = 'Não deu'
        })
    }
  })
  document.addEventListener('keydown', tecla)
  document.body.append(fundo)
  ;(fundo.querySelector('[data-fechar]') as HTMLButtonElement).focus()
}

document.addEventListener(
  'click',
  (e) => {
    const a = (e.target as HTMLElement).closest('a[href^="#arquivo:"]') as HTMLAnchorElement | null
    if (!a) return
    e.preventDefault()
    e.stopPropagation()
    const [, tipo, x, y] = (a.getAttribute('href') ?? '').split(':')
    const arq =
      tipo === 'entrega'
        ? arquivoDeEntrega(decodeURIComponent(x ?? ''))
        : arquivoDeAgente(decodeURIComponent(x ?? ''), decodeURIComponent(y ?? ''))
    abreLeitor(
      arq ?? { titulo: 'Arquivo', caminho: '', conteudo: 'O arquivo não está mais no computador do agente.' },
    )
  },
  true,
)

// ---- selo de demonstração

// no topo e com um x: nunca cobre um botão, e quem já leu fecha
window.addEventListener('load', () => {
  const selo = document.createElement('div')
  selo.className = 'demo-selo'
  selo.setAttribute('role', 'status')
  const texto = document.createElement('span')
  texto.textContent = 'Demonstração: dados de exemplo, tudo roda no seu navegador'
  const fecha = document.createElement('button')
  fecha.type = 'button'
  fecha.textContent = '×'
  fecha.setAttribute('aria-label', 'Fechar o aviso')
  const some = () => {
    selo.style.opacity = '0'
    setTimeout(() => selo.remove(), 400)
  }
  fecha.addEventListener('click', some)
  selo.append(texto, fecha)
  document.body.append(selo)
  setTimeout(some, 6000)
})

// para conferir telas por automação: window.__vai('/w/broto/agentes')
;(window as unknown as { __vai: typeof vai }).__vai = vai
