import '@broto/tokens/tokens.css'
import './estilo.css'
import './molde.css'
import './equipe.css'
import './entrada.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { aplicaTema, temaSalvo } from './telas/Ajustes'

aplicaTema(temaSalvo())

const raiz = document.getElementById('raiz')
if (!raiz) throw new Error('elemento #raiz não encontrado')

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// service worker só da casca (issue #475); precisa de HTTPS (ou localhost) e só roda no build
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
