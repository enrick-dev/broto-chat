// Boas-vindas do app: escolher onde o broto.chat roda. Fala com o app por window.brotoInicio.
const app = window.brotoInicio
const $ = (s) => document.querySelector(s)
const reduzido = matchMedia('(prefers-reduced-motion: reduce)').matches
// movimento reduzido: o Broto grande não segue o mouse
if (reduzido) $('#abertura broto-pet')?.removeAttribute('follow')

// ---- o jardim: Brotos de várias cores boiando, os de longe menores e desfocados

const CORES = ['ouro', 'bleu', 'vert', 'violet', 'orange', 'rose', 'turquoise', 'ambre']
const EXPRESSOES = ['heureux', 'curieux', 'neutre', 'attentif', 'timide', 'fier', 'somnolent']
const sorteio = (() => {
  // semente fixa: o jardim é o mesmo toda vez que abre
  let s = 7
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
})()
const jardim = $('.jardim')
for (let i = 0; i < 22; i++) {
  const longe = sorteio()
  const b = document.createElement('broto-pet')
  const tam = Math.round(18 + (1 - longe) * 30)
  b.setAttribute('size', String(tam))
  b.setAttribute('color', CORES[i % CORES.length])
  b.setAttribute('expression', EXPRESSOES[i % EXPRESSOES.length])
  b.setAttribute('frozen', String((i * 0.37) % 3))
  // fora do miolo, onde fica o cartão
  let x = sorteio() * 100
  if (x > 32 && x < 68) x = x < 50 ? x - 30 : x + 30
  b.style.left = `${x}%`
  b.style.top = `${4 + sorteio() * 88}%`
  b.style.setProperty('--o', String(0.25 + (1 - longe) * 0.5))
  b.style.setProperty('--b', `${(longe * 1.6).toFixed(1)}px`)
  b.style.setProperty('--t', `${10 + sorteio() * 10}s`)
  b.style.setProperty('--d', `${-sorteio() * 10}s`)
  b.style.setProperty('--x', `${Math.round((sorteio() - 0.5) * 40)}px`)
  b.style.setProperty('--y', `${Math.round(-12 - sorteio() * 30)}px`)
  jardim.append(b)
}

// ---- telas

let info = { comando: '', erro: '', anterior: '' }
function mostra(tela) {
  for (const s of document.querySelectorAll('[data-tela]')) s.hidden = s.dataset.tela !== tela
  const foco = document.querySelector(`[data-tela="${tela}"] input`)
  foco?.focus()
  if (tela === 'servidor') procura()
}
for (const b of document.querySelectorAll('[data-volta]')) b.addEventListener('click', () => mostra('boas'))

const erro = (id, texto) => {
  const e = $(id)
  e.textContent = texto || ''
  e.hidden = !texto
}

// ---- neste computador

const ORDEM = ['pasta', 'servidor', 'pronto']
app.progresso((p) => {
  const i = ORDEM.indexOf(p)
  for (const li of document.querySelectorAll('#passos li')) {
    const j = ORDEM.indexOf(li.dataset.passo)
    li.className = j < i ? 'feito' : j === i ? 'agora' : ''
  }
})
async function usaAqui() {
  mostra('local')
  erro('#erro-local', '')
  $('#local-tenta').hidden = true
  const r = await app.usaAqui()
  if (!r.ok) {
    erro('#erro-local', `Não deu para ligar aqui: ${r.erro}`)
    $('#local-tenta').hidden = false
    for (const li of document.querySelectorAll('#passos li.agora')) li.className = ''
  }
}
$('#op-local').addEventListener('click', usaAqui)
$('#local-tenta').addEventListener('click', usaAqui)

// ---- num servidor

const campo = $('#endereco')
campo.addEventListener('input', () => {
  $('#entra').disabled = !campo.value.trim()
})
async function entra(endereco) {
  erro('#erro-servidor', '')
  $('#entra').disabled = true
  $('#entra').textContent = 'Entrando…'
  const r = await app.entra(endereco)
  $('#entra').textContent = 'Entrar'
  $('#entra').disabled = false
  if (!r.ok) erro('#erro-servidor', r.erro)
  return r
}
$('#form-servidor').addEventListener('submit', (e) => {
  e.preventDefault()
  if (campo.value.trim()) entra(campo.value)
})
async function procura() {
  const ul = $('#lista-encontrados')
  ul.innerHTML = '<li class="vazio">Procurando neste computador e na rede do Tailscale…</li>'
  const achados = await app.procura()
  ul.innerHTML = ''
  if (!achados.length) {
    ul.innerHTML = '<li class="vazio">Nenhum por perto. Digite o endereço acima.</li>'
    return
  }
  for (const a of achados) {
    const li = document.createElement('li')
    const nome = document.createElement('span')
    nome.className = 'nome'
    nome.innerHTML = '<strong></strong><small></small>'
    nome.querySelector('strong').textContent = a.nome
    nome.querySelector('small').textContent = a.aqui ? 'O broto.chat está rodando aqui' : a.endereco
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'botao pequeno'
    b.textContent = 'Usar'
    b.addEventListener('click', () => {
      campo.value = a.endereco
      entra(a.endereco)
    })
    li.append(nome, b)
    ul.append(li)
  }
}
$('#procura').addEventListener('click', procura)
$('#op-servidor').addEventListener('click', () => mostra('servidor'))
$('#ir-servidor').addEventListener('click', () => mostra('servidor'))

// ---- nuvem

$('#op-nuvem').addEventListener('click', async () => {
  erro('#erro-boas', '')
  const b = $('#op-nuvem')
  b.disabled = true
  const r = await app.nuvem()
  b.disabled = false
  if (!r.ok) erro('#erro-boas', r.erro)
})

// ---- instalar num servidor

for (const id of ['#ver-instalar', '#ver-instalar-2'])
  $(id).addEventListener('click', () => mostra('instalar'))
const copiado = (b) => {
  const antes = b.textContent
  b.textContent = 'Copiado'
  setTimeout(() => {
    b.textContent = antes
  }, 1400)
}
$('#copia-comando').addEventListener('click', (e) => {
  app.copia(info.comando)
  copiado(e.currentTarget)
})
$('#copia-instrucoes').addEventListener('click', (e) => {
  app.copia(
    [
      'Para instalar o broto.chat num servidor Linux (uma VPS, por exemplo):',
      '',
      '1. Entre no servidor por SSH.',
      `2. Rode: ${info.comando}`,
      '3. No fim aparece um endereço. Mande para mim: eu entro por ele no app do broto.chat, em "Num servidor".',
      '',
      'Para entrar pelo Tailscale (sem abrir portas), rode com --tailscale no fim.',
    ].join('\n'),
  )
  copiado(e.currentTarget)
})

// ---- não alcançou o de sempre

$('#outro-lugar').addEventListener('click', () => mostra('boas'))
$('#tenta-anterior').addEventListener('click', async (e) => {
  e.currentTarget.disabled = true
  const r = await app.entra(info.anterior)
  e.currentTarget.disabled = false
  if (!r.ok) $('#erro-texto').textContent = r.erro
})

// ---- começo: a abertura e depois o cartão
;(async () => {
  info = await app.info()
  $('#comando').textContent = info.comando
  const achados = await app.procura().catch(() => [])
  const aqui = achados.find((a) => a.aqui)
  if (aqui) {
    $('#achado').hidden = false
    $('#achado-usa').addEventListener('click', () => {
      mostra('servidor')
      campo.value = aqui.endereco
      entra(aqui.endereco)
    })
  }
  setTimeout(
    () => {
      $('#abertura').classList.add('sai')
      $('#cena').hidden = false
      if (info.erro) {
        $('#erro-texto').textContent = info.erro
        mostra('erro')
      } else mostra('boas')
    },
    reduzido ? 0 : 1500,
  )
})()
