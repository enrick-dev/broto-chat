import { type FormEvent, useState } from 'react'
import { api } from '../api'
import { muda } from '../store'
import { Broto, reage } from '../ui/Broto'
import { Botao, Campo } from '../ui/base'
import { Icone } from '../ui/Icone'

export function Entrar({ primeiroAcesso }: { primeiroAcesso: boolean }) {
  const [modo, setModo] = useState<'entrar' | 'cadastro'>(primeiroAcesso ? 'cadastro' : 'entrar')
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [workspace, setWorkspace] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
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
      const conta =
        modo === 'entrar'
          ? await api.entrar({ email, senha })
          : await api.cadastro({ nome, email, senha, ...(workspace.trim() ? { workspace } : {}) })
      reage('entrar', 'respondeu')
      // deixa o aceno aparecer antes de trocar de tela
      await new Promise((r) => setTimeout(r, 450))
      muda(() => ({ conta }))
    } catch (x) {
      setErro((x as Error).message)
      reage('entrar', 'triste')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <main className="entrar">
      <div className="entrar-marca">
        <Broto
          cor="ouro"
          tamanho={210}
          estado={ocupado ? 'pensando' : 'parado'}
          seguir={!foco}
          interativo
          agenteId="entrar"
          expressao={foco === 'senha' ? 'timide' : foco ? 'attentif' : 'heureux'}
          olhar={olhar}
        />
        <h1>broto.chat</h1>
        <p>Seu time e seus agentes, na mesma conversa. Roda na sua máquina.</p>
        <ul className="entrar-pontos">
          <li>
            <Icone nome="computador" tamanho={16} /> Cada agente com o próprio computador, que você assiste e
            assume
          </li>
          <li>
            <Icone nome="cadeado" tamanho={16} /> Senhas no cofre: os agentes usam sem ver
          </li>
          <li>
            <Icone nome="caixa" tamanho={16} /> O que precisa de você, num lugar só
          </li>
        </ul>
      </div>
      <form className="entrar-form" onSubmit={envia}>
        <h2>{modo === 'entrar' ? 'Entrar' : primeiroAcesso ? 'Comece por aqui' : 'Criar conta'}</h2>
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
        {modo === 'cadastro' && (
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
        <Botao tipo="principal" type="submit" disabled={ocupado}>
          {modo === 'entrar' ? 'Entrar' : 'Criar e entrar'}
        </Botao>
        <button
          type="button"
          className="link-botao"
          onClick={() => setModo(modo === 'entrar' ? 'cadastro' : 'entrar')}
        >
          {modo === 'entrar' ? 'Ainda não tem conta? Criar uma' : 'Já tem conta? Entrar'}
        </button>
      </form>
    </main>
  )
}
