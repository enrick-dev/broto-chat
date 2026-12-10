import { useEffect, useState } from 'react'
import { api } from './api'
import { Casca } from './Casca'
import { casa, useCaminho, vai } from './rota'
import { abreWorkspace, fechaWorkspace, muda, useEstado } from './store'
import { type ConviteAberto, Entrar } from './telas/Entrar'
import { Avisos } from './ui/Avisos'
import { Dicas } from './ui/Dicas'

export function App() {
  return (
    <>
      <Dicas />
      <Conteudo />
      <Avisos />
    </>
  )
}

function Conteudo() {
  const caminho = useCaminho()
  const conta = useEstado((e) => e.conta)
  const painel = useEstado((e) => e.painel)
  const [erro, setErro] = useState('')
  // /convite/:token: mostra de que time é e leva para o cadastro (ou aceita, se já entrou)
  const token = casa('/convite/:token', caminho)?.token ?? null
  const [convite, setConvite] = useState<ConviteAberto | null | 'invalido'>(null)
  useEffect(() => {
    if (!token) return
    api
      .convite(token)
      .then((c) => setConvite({ token, email: c.email, workspace: c.workspace }))
      .catch(() => setConvite('invalido'))
  }, [token])

  useEffect(() => {
    api
      .conta()
      .then((c) => muda(() => ({ conta: c })))
      .catch(() => setErro('Não consegui falar com o servidor. Ele está rodando?'))
  }, [])

  const ws = casa('/w/:ws', caminho.split('/').slice(0, 3).join('/'))?.ws ?? null

  useEffect(() => {
    if (!conta?.pessoa) return
    // logado e com um convite aberto: aceita e abre o time novo
    if (token) {
      if (!convite || convite === 'invalido') return
      api
        .aceitaConvite(token)
        .then((r) => {
          muda(() => ({ conta: { ...conta, workspaces: r.workspaces } }))
          vai(`/w/${r.workspaceId}`, true)
        })
        .catch(() => vai('/', true))
      return
    }
    if (!ws) {
      const primeiro = conta.workspaces?.[0]
      if (primeiro) vai(`/w/${primeiro.id}`, true)
      return
    }
    abreWorkspace(ws).catch(() => {
      fechaWorkspace()
      vai('/', true)
    })
  }, [conta, ws, token, convite])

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
  if (token && convite === 'invalido')
    return (
      <main className="tela-cheia">
        <p>Este convite já foi usado ou foi cancelado. Peça um novo a quem convidou você.</p>
        <button type="button" className="link-botao" onClick={() => vai('/', true)}>
          Ir para o broto.chat
        </button>
      </main>
    )
  if (!conta.pessoa)
    return token && !convite ? (
      <main className="tela-cheia" aria-busy="true">
        <broto-pet state="conectando" size={96} />
      </main>
    ) : (
      <Entrar
        primeiroAcesso={Boolean(conta.primeiroAcesso)}
        convite={convite && convite !== 'invalido' ? convite : undefined}
      />
    )
  if (!painel)
    return (
      <main className="tela-cheia" aria-busy="true">
        <broto-pet state="conectando" size={96} />
      </main>
    )
  return <Casca caminho={caminho} />
}
