import { useEffect, useState } from 'react'
import { api } from './api'
import { Casca } from './Casca'
import { casa, useCaminho, vai } from './rota'
import { abreWorkspace, fechaWorkspace, muda, useEstado } from './store'
import { Entrar } from './telas/Entrar'

export function App() {
  const caminho = useCaminho()
  const conta = useEstado((e) => e.conta)
  const painel = useEstado((e) => e.painel)
  const [erro, setErro] = useState('')

  useEffect(() => {
    api
      .conta()
      .then((c) => muda(() => ({ conta: c })))
      .catch(() => setErro('Não consegui falar com o servidor. Ele está rodando?'))
  }, [])

  const ws = casa('/w/:ws', caminho.split('/').slice(0, 3).join('/'))?.ws ?? null

  useEffect(() => {
    if (!conta?.pessoa) return
    if (!ws) {
      const primeiro = conta.workspaces?.[0]
      if (primeiro) vai(`/w/${primeiro.id}`, true)
      return
    }
    abreWorkspace(ws).catch(() => {
      fechaWorkspace()
      vai('/', true)
    })
  }, [conta, ws])

  if (erro)
    return (
      <main className="tela-cheia">
        <p>{erro}</p>
      </main>
    )
  if (!conta)
    return (
      <main className="tela-cheia" aria-busy="true">
        <broto-pet state="conectando" size={96} />
      </main>
    )
  if (!conta.pessoa) return <Entrar primeiroAcesso={Boolean(conta.primeiroAcesso)} />
  if (!painel)
    return (
      <main className="tela-cheia" aria-busy="true">
        <broto-pet state="conectando" size={96} />
      </main>
    )
  return <Casca caminho={caminho} />
}
