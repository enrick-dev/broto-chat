import { type FormEvent, useEffect, useState } from 'react'
import { api, ErroApi } from '../api'
import { vai } from '../rota'
import { muda } from '../store'
import { reage } from '../ui/Broto'
import { Botao, Campo } from '../ui/base'
import { CartaoEntrada, TrioEntrada } from '../ui/CartaoEntrada'
import { EntrarNesteComputador } from './EntrarNesteComputador'
import { PainelServidor } from './PainelServidor'

export interface ConviteAberto {
  token: string
  email: string
  workspace: string
}

export function Entrar({
  primeiroAcesso,
  convite,
}: {
  primeiroAcesso: boolean
  /** veio por um convite: cadastro já entra no time (ou entra e aceita) */
  convite?: ConviteAberto | undefined
}) {
  const [modo, setModo] = useState<'entrar' | 'cadastro'>(primeiroAcesso || convite ? 'cadastro' : 'entrar')
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState(convite?.email ?? '')
  // dois fatores: depois da senha certa, o servidor pede o código do app
  const [codigo, setCodigo] = useState('')
  const [pedeCodigo, setPedeCodigo] = useState(false)
  const [senha, setSenha] = useState('')
  const [workspace, setWorkspace] = useState('')
  // o provedor de SSO devolve aqui com ?erro= quando algo falha
  const [erro, setErro] = useState(() => {
    try {
      return new URLSearchParams(location.search).get('erro') ?? ''
    } catch {
      return ''
    }
  })
  const [ocupado, setOcupado] = useState(false)
  const [sso, setSso] = useState<{ id: string; nome: string; exigir: boolean }[]>([])

  // e-mail de uma empresa com SSO: oferece o login da empresa (e esconde a senha se for o único)
  useEffect(() => {
    if (modo !== 'entrar' || !/@[^@\s]+\.[a-z]{2,}$/i.test(email)) {
      setSso([])
      return
    }
    const t = setTimeout(() => {
      api
        .ssoDescobre(email)
        .then(setSso)
        .catch(() => setSso([]))
    }, 350)
    return () => clearTimeout(t)
  }, [email, modo])
  const soSso = sso.some((x) => x.exigir)
  const entraSso = (id: string) => {
    location.href = `/api/sso/${id}/inicio?email=${encodeURIComponent(email)}`
  }
  // o Broto acompanha o formulário: olha o campo, desvia o olhar da senha, fica triste com erro
  const [foco, setFoco] = useState<'texto' | 'senha' | null>(null)
  const largo = typeof matchMedia === 'function' && matchMedia('(min-width: 64rem)').matches
  const olhar =
    foco === 'senha'
      ? largo
        ? 'esquerda'
        : 'cima'
      : foco === 'texto'
        ? largo
          ? 'direita'
          : 'baixo'
        : undefined
  const ondeFoco = (f: 'texto' | 'senha') => ({ onFocus: () => setFoco(f), onBlur: () => setFoco(null) })

  const envia = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    setOcupado(true)
    try {
      let conta =
        modo === 'entrar'
          ? await api.entrar({ email, senha, ...(pedeCodigo ? { codigo } : {}) })
          : await api.cadastro({
              nome,
              email,
              senha,
              ...(convite ? { convite: convite.token } : workspace.trim() ? { workspace } : {}),
            })
      // quem já tinha conta e entrou por um convite: aceita agora
      if (convite && modo === 'entrar') {
        const r = await api.aceitaConvite(convite.token).catch(() => null)
        if (r) conta = { ...conta, workspaces: r.workspaces }
      }
      if (convite) {
        const novo = conta.workspaces?.find((w) => w.nome === convite.workspace)
        if (novo) vai(`/w/${novo.id}`, true)
      }
      reage('entrar', 'respondeu')
      // deixa o aceno aparecer antes de trocar de tela
      await new Promise((r) => setTimeout(r, 450))
      muda(() => ({ conta }))
    } catch (x) {
      if (x instanceof ErroApi && x.dados?.precisaCodigo) {
        setPedeCodigo(true)
        setErro(pedeCodigo ? x.message : '')
        reage('entrar', pedeCodigo ? 'triste' : 'attentif')
        return
      }
      setErro((x as Error).message)
      reage('entrar', 'triste')
    } finally {
      setOcupado(false)
    }
  }

  const titulo = convite
    ? `Entrar no ${convite.workspace}`
    : modo === 'entrar'
      ? 'Entrar no broto.chat'
      : primeiroAcesso
        ? 'Comece por aqui'
        : 'Criar conta'
  const expressao = foco === 'senha' ? 'timide' : foco ? 'attentif' : 'heureux'
  const reduzido = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  return (
    <CartaoEntrada
      passo={modo}
      cabecalho={
        <TrioEntrada expressao={expressao} olhar={olhar} ocupado={ocupado} seguir={!foco && !reduzido} />
      }
      fora="Cada agente com o próprio computador. Senhas no cofre. O que precisa de você, num lugar só."
    >
      <form className="entrada-form" onSubmit={envia}>
        {convite && <p className="entrada-sobretitulo">Convite</p>}
        <h1>{titulo}</h1>
        {convite ? (
          <p className="entrada-suave">
            Você foi convidado para o time {convite.workspace}.{' '}
            {modo === 'cadastro' ? 'Crie a sua conta para entrar.' : 'Entre com a sua conta para aceitar.'}
          </p>
        ) : modo === 'entrar' ? (
          <p className="entrada-suave">Agentes de IA trabalhando com você e com o seu time.</p>
        ) : null}
        {modo === 'cadastro' && (
          <Campo rotulo="Seu nome">
            <input
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              required
              autoComplete="name"
              {...ondeFoco('texto')}
            />
          </Campo>
        )}
        <Campo rotulo="E-mail">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            {...ondeFoco('texto')}
          />
        </Campo>
        {modo === 'entrar' &&
          sso.map((w) => (
            <Botao
              key={w.id}
              tipo={soSso ? 'principal' : 'secundario'}
              icone="cadeado"
              onClick={() => entraSso(w.id)}
            >
              Entrar com o login de {w.nome}
            </Botao>
          ))}
        {!soSso && (
          <Campo rotulo="Senha" {...(modo === 'cadastro' ? { dica: 'Pelo menos 8 caracteres.' } : {})}>
            <input
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              required
              minLength={modo === 'cadastro' ? 8 : 1}
              autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'}
              {...ondeFoco('senha')}
            />
          </Campo>
        )}
        {pedeCodigo && modo === 'entrar' && (
          <Campo rotulo="Código do app autenticador" dica="Os 6 números que aparecem no app agora.">
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
              className="campo-codigo"
              {...ondeFoco('texto')}
            />
          </Campo>
        )}
        {modo === 'cadastro' && !convite && (
          <Campo rotulo="Nome do time" dica="Opcional. Dá para mudar depois.">
            <input
              value={workspace}
              onChange={(e) => setWorkspace(e.target.value)}
              placeholder="Estúdio Norte"
              {...ondeFoco('texto')}
            />
          </Campo>
        )}
        {erro && (
          <p className="erro-texto" role="alert">
            {erro}
          </p>
        )}
        {!soSso && (
          <Botao tipo="principal" type="submit" disabled={ocupado} className="entrada-botao">
            {modo === 'entrar' ? 'Entrar' : 'Criar e entrar'}
          </Botao>
        )}
        {modo === 'entrar' && !convite && (
          <EntrarNesteComputador
            aoEntrar={(conta) => {
              reage('entrar', 'respondeu')
              muda(() => ({ conta }))
            }}
          />
        )}
        <p className="entrada-rodape">
          {modo === 'entrar' ? 'Ainda não tem conta? ' : 'Já tem conta? '}
          <button
            type="button"
            className="link-botao"
            onClick={() => setModo(modo === 'entrar' ? 'cadastro' : 'entrar')}
          >
            {modo === 'entrar' ? 'Criar uma' : 'Entrar'}
          </button>
        </p>
        <PainelServidor />
      </form>
    </CartaoEntrada>
  )
}
