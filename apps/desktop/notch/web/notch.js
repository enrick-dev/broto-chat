// A página do notch: só desenha a cena que o ajudante manda e devolve cliques pela ponte do
// WKWebView. Sem rede, sem armazenamento, sem segredo. Texto de gente entra por textContent,
// nunca como HTML.
;(() => {
  const ilha = document.getElementById('ilha')
  let cena = null
  let geo = null
  let relogio = null

  const el = (tag, cls, texto) => {
    const e = document.createElement(tag)
    if (cls) e.className = cls
    if (texto !== undefined) e.textContent = texto
    return e
  }

  const manda = (msg) => {
    const p = window.webkit?.messageHandlers?.acao
    if (p) p.postMessage(msg)
  }

  const ESTADOS = { trabalhando: 'trabalhando', esperando: 'esperando', dormindo: 'dormindo' }

  function broto(estado, tamanho, mov) {
    const b = document.createElement('broto-pet')
    b.setAttribute('state', ESTADOS[estado] || 'idle')
    b.setAttribute('size', String(tamanho))
    if (mov.tipo !== 'cheio') b.setAttribute('frozen', '0')
    b.dataset.parado = mov.tipo === 'parado' ? '1' : ''
    b.dataset.quadros = mov.tipo === 'quadros' ? '1' : ''
    return b
  }

  // poucos quadros por segundo: o broto congela num instante que avança no ritmo pedido
  function ritmo(mov) {
    if (relogio) {
      clearInterval(relogio)
      relogio = null
    }
    if (mov.tipo !== 'quadros') return
    const inicio = performance.now()
    relogio = setInterval(
      () => {
        const t = (performance.now() - inicio) / 1000
        for (const b of ilha.querySelectorAll('broto-pet[data-quadros="1"]'))
          b.setAttribute('frozen', String(t))
      },
      Math.max(50, Math.round(1000 / (mov.fps || 4))),
    )
  }

  function faixa(c, g, mov) {
    const f = el('div', 'faixa')
    const altura = g.ilha ? g.ilha.h : g.notch ? g.notch.h : 24
    f.style.height = `${altura}px`
    const esq = el('div', 'aba')
    for (const a of c.time.slice(0, 2)) esq.appendChild(broto(a.estado, Math.min(24, altura - 6), mov))
    f.appendChild(esq)
    if (g.notch) {
      const vao = el('div', 'vaoNotch')
      vao.style.width = `${g.notch.w}px`
      f.appendChild(vao)
    }
    const dir = el('div', 'aba direita')
    if (c.pedeVoce > 0) {
      const n = el('span', 'conta', String(c.pedeVoce))
      n.setAttribute('aria-label', c.pedeVoce === 1 ? '1 pede você' : `${c.pedeVoce} pedem você`)
      dir.appendChild(n)
    }
    f.appendChild(dir)
    return f
  }

  function aviso(c) {
    const a = c.aviso
    const corpo = el('div', 'corpo')
    const l = el('div', 'linha')
    l.appendChild(el('span', 'nome', a.agente))
    l.appendChild(
      el(
        'span',
        `texto ${a.reacao === 'falha' ? 'falha' : a.reacao === 'entrega' ? 'entrega' : 'pedidoTag'}`,
        a.texto,
      ),
    )
    corpo.appendChild(l)
    return corpo
  }

  function aberto(c) {
    const corpo = el('div', 'corpo')
    corpo.appendChild(el('div', 'titulo', 'Pede você'))
    if (c.pedidos.length === 0) corpo.appendChild(el('div', 'vazio', 'Nada esperando'))
    for (const p of c.pedidos.slice(0, 2)) {
      const l = el('div', 'pedido')
      l.appendChild(el('span', 'nome', p.agente))
      l.appendChild(el('span', 'texto', p.texto))
      if (p.risco === 'alto') l.appendChild(el('span', 'risco', 'risco alto'))
      if (p.podePermitir) {
        const ok = el('button', 'principal', 'Permitir')
        ok.disabled = !p.podeDecidir
        ok.onclick = () => manda({ tipo: 'permitir', id: p.id })
        l.appendChild(ok)
      } else {
        const ab = el('button', 'principal', 'Abrir no app')
        ab.onclick = () => manda({ tipo: 'abrir', id: p.id })
        l.appendChild(ab)
      }
      const no = el('button', '', 'Recusar')
      no.disabled = !p.podeDecidir
      no.onclick = () => manda({ tipo: 'recusar', id: p.id })
      l.appendChild(no)
      corpo.appendChild(l)
    }
    const titulo = el('div', 'titulo', 'Trabalhando')
    corpo.appendChild(titulo)
    if (c.execucoes.length === 0) corpo.appendChild(el('div', 'vazio', 'Nenhuma execução agora'))
    for (const x of c.execucoes.slice(0, 1)) {
      const l = el('div', 'linha execucao')
      l.appendChild(el('span', 'nome', x.agente))
      l.appendChild(el('span', 'texto', x.passo))
      corpo.appendChild(l)
    }
    // o resto fica no app; o "+N" vai no título, sem linha própria que possa ser cortada
    corpo.dataset.mais = String(Math.max(0, c.pedidos.length - 2) + Math.max(0, c.execucoes.length - 1))
    corpo.titulo = titulo
    // o clique na lista de execuções leva ao app
    corpo.onclick = (e) => {
      if (!(e.target instanceof HTMLButtonElement)) manda({ tipo: 'abrir', id: null })
    }
    return corpo
  }

  // O que não cabe na altura do painel sai da lista e entra no "+N" do título, sempre com o
  // respiro de baixo: primeiro a execução, depois o último pedido.
  function cabe(corpo) {
    let mais = Number(corpo.dataset.mais || 0)
    const sobra = () => {
      const ult = corpo.lastElementChild
      return !!ult && ult.getBoundingClientRect().bottom > corpo.getBoundingClientRect().bottom - 12 + 0.5
    }
    while (sobra()) {
      const ex = corpo.querySelector('.execucao')
      const peds = corpo.querySelectorAll('.pedido')
      if (ex) ex.remove()
      else if (peds.length > 1) peds[peds.length - 1].remove()
      else break
      mais += 1
    }
    if (mais > 0 && corpo.titulo) corpo.titulo.textContent = `Trabalhando · +${mais}`
  }

  function desenha() {
    if (!cena || !geo) return
    const { area, temNotch } = geo
    // só o recolhido é pílula; aviso e aberto são cartões de cantos de 14 pt
    const forma = !temNotch && cena.vista === 'recolhido' ? 'pilula' : temNotch ? 'com-notch' : 'cartao'
    ilha.className = forma + (cena.movimento.tipo === 'parado' ? ' sem-movimento' : '')
    ilha.style.left = `${area.x}px`
    ilha.style.width = `${area.w}px`
    ilha.style.height = `${area.h}px`
    ilha.replaceChildren()
    ilha.appendChild(faixa(cena, geo, cena.movimento))
    if (cena.vista === 'aviso' && cena.aviso) ilha.appendChild(aviso(cena))
    if (cena.vista === 'aberto') {
      const corpo = aberto(cena)
      const alta = geo.ilha ? geo.ilha.h : geo.notch ? geo.notch.h : 24
      corpo.style.height = `${Math.max(0, area.h - alta)}px`
      ilha.appendChild(corpo)
      cabe(corpo)
    }
    ritmo(cena.movimento)
  }

  // o que o ajudante chama
  window.brotoNotch = {
    aplica(c, g) {
      cena = c
      geo = g
      desenha()
    },
  }
})()
