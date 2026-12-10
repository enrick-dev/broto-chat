import { useEffect, useState } from 'react'
import { api } from '../api'
import { Botao } from '../ui/base'
import { Icone } from '../ui/Icone'
import { ponteDoApp } from './Computador'
import { Linha } from './Conta'

/** Só este computador ou a rede local: o Claude na nuvem não chega. */
const soAqui = (url: string) =>
  /^https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url)

/**
 * Conectar ao Claude: um token pessoal e o endereço do conector MCP do broto.chat. Com ele, o
 * Claude (no claude.ai, no Claude Code ou no app do Claude) entra como você: conversa com os seus
 * agentes, lê as conversas e decide aprovações e propostas. Vale só o que você pode na tela.
 */
export function ClaudeSecao() {
  const [publico, setPublico] = useState(location.origin)
  const [endereco, setEndereco] = useState('')
  const [copiado, setCopiado] = useState('')
  const [erro, setErro] = useState('')
  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((j: { publico?: string }) => j.publico && setPublico(j.publico.replace(/\/$/, '')))
      .catch(() => {})
  }, [])
  const gera = async () => {
    setErro('')
    try {
      const { token } = await api.criaToken(`Claude ${new Date().toLocaleDateString('pt-BR')}`)
      setEndereco(`${publico}/api/mcp/pessoa/${token}`)
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  const copia = (t: string, qual: string) => {
    navigator.clipboard?.writeText(t)
    setCopiado(qual)
    setTimeout(() => setCopiado(''), 1500)
  }
  const local = soAqui(publico)
  const comando = `claude mcp add --transport http broto ${endereco}`
  return (
    <>
      <header className="ajustes-topo">
        <h2>Conectar ao Claude</h2>
        <p className="discreto">
          O Claude entra no broto.chat como você: conversa com os seus agentes, lê as conversas e decide
          aprovações e propostas. Ele só pode o que você pode.
        </p>
      </header>
      <section className="grupo-ajustes">
        <div className="lista-ajustes">
          {!endereco ? (
            <Linha
              titulo="Endereço do conector"
              texto="Um endereço só seu, com uma chave dentro. Trate como uma senha."
            >
              <Botao tipo="principal" pequeno onClick={gera}>
                Gerar o endereço
              </Botao>
            </Linha>
          ) : (
            <div className="linha-ajuste coluna">
              <span className="item-nome">Endereço do conector</span>
              <div className="comando-copia">
                <code>{endereco}</code>
                <Botao pequeno icone="copiar" onClick={() => copia(endereco, 'endereco')}>
                  {copiado === 'endereco' ? 'Copiado' : 'Copiar'}
                </Botao>
              </div>
              <span className="item-sub">Aparece uma vez só. Se perder, gere outro.</span>
            </div>
          )}
        </div>
        {erro && <p className="erro-texto pequeno">{erro}</p>}
      </section>
      {local && (
        <p className="aviso-claude">
          <Icone nome="aviso" tamanho={14} /> Este endereço ({publico}) só abre aqui. O claude.ai roda na
          nuvem e não chega nele.{' '}
          {ponteDoApp()
            ? 'Em Este computador › Servidor aqui, escolha "Pela internet (Tailscale Funnel)" e gere o endereço de novo.'
            : 'Ponha o broto.chat num endereço com https (Tailscale Funnel ou um domínio) e gere de novo.'}{' '}
          Pelo Claude Code neste mesmo computador, funciona como está.
        </p>
      )}
      <section className="grupo-ajustes">
        <h3>Onde colar</h3>
        <ol className="passos-claude">
          <li>
            <strong>claude.ai ou o app do Claude:</strong> Configurações › Conectores › Adicionar conector
            personalizado. Dê o nome broto.chat e cole o endereço.
          </li>
          <li>
            <strong>Claude Code, no terminal:</strong>
            {endereco ? (
              <div className="comando-copia">
                <code>{comando}</code>
                <Botao pequeno icone="copiar" onClick={() => copia(comando, 'comando')}>
                  {copiado === 'comando' ? 'Copiado' : 'Copiar'}
                </Botao>
              </div>
            ) : (
              <span className="discreto"> o comando aparece depois de gerar o endereço.</span>
            )}
          </li>
          <li>
            Peça ao Claude algo como <em>"veja como está o meu time no broto.chat e teste a Seiva"</em>.
          </li>
        </ol>
        <p className="discreto pequeno">
          Para cortar o acesso, apague o token "Claude" em Sua conta › Tokens para o CLI e scripts. As
          conversas que ele mandar aparecem como suas.
        </p>
      </section>
    </>
  )
}
