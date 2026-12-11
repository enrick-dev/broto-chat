import type { ContaIa } from '@broto/tipos'
import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { ouveAvisos, useEstado } from '../store'
import { avisa } from '../ui/Avisos'
import { Botao, Etiqueta, quando } from '../ui/base'
import { Esqueleto, Falha } from '../ui/Estados'
import { Menu } from '../ui/Menu'
import { ModelosLocais } from './ModelosLocais'

const NOME_PROVEDOR: Record<string, string> = {
  anthropic: 'Claude (por API)',
  'claude-code': 'Claude Code',
  openai: 'OpenAI',
  ollama: 'Ollama',
}

/** Mostra só o começo do e-mail: `en•••@gmail.com`. */
export function mascaraEmail(email: string | null | undefined): string {
  if (!email) return ''
  const [nome = '', dominio] = email.split('@')
  if (!dominio) return ''
  return `${nome.slice(0, 2)}•••@${dominio}`
}

/** Texto do estado, para leitores de tela. */
function textoEstado(conta: ContaIa): string {
  if (conta.estado === 'limite')
    return `sem limite agora${conta.limiteAte ? `, volta ${quando(conta.limiteAte)}` : ''}`
  if (conta.estado === 'invalida') return 'acesso recusado'
  if (conta.estado === 'desativada') return 'pausada'
  return 'pronta'
}

/** O selo do estado da conta: cor por papel, sempre com texto (nunca só cor). */
export function SeloConta({ conta }: { conta: ContaIa }) {
  if (conta.estado === 'limite')
    return (
      <Etiqueta papel="atencao" icone="aviso">
        Sem limite agora{conta.limiteAte ? `, volta ${quando(conta.limiteAte)}` : ''}
      </Etiqueta>
    )
  if (conta.estado === 'invalida')
    return (
      <Etiqueta papel="erro" icone="aviso">
        Acesso recusado
      </Etiqueta>
    )
  if (conta.estado === 'desativada') return <Etiqueta papel="neutro">Pausada</Etiqueta>
  return <Etiqueta papel="pronto">Pronto</Etiqueta>
}

/** Um cartão de conta: nome, selo, o que a pessoa reconhece (e-mail, plano, fim do acesso) e o menu. */
export function CartaoConta({
  conta,
  posicao,
  aoRenomear,
  aoAlternar,
  aoRemover,
}: {
  conta: ContaIa
  posicao: number
  aoRenomear: (nome: string) => Promise<void>
  aoAlternar: () => void
  aoRemover: () => void
}) {
  const [editando, setEditando] = useState(false)
  const [nome, setNome] = useState(conta.apelido)
  const [erro, setErro] = useState('')
  const salva = async () => {
    const novo = nome.trim()
    if (!novo || novo === conta.apelido) return setEditando(false)
    try {
      await aoRenomear(novo)
      setEditando(false)
      setErro('')
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  const detalhes = [
    NOME_PROVEDOR[conta.provedor] ?? conta.provedor,
    mascaraEmail(conta.email),
    conta.plano,
  ].filter(Boolean)
  return (
    <li
      className={`conta-ia ${conta.estado === 'ativa' ? '' : 'conta-ia-parada'}`}
      aria-label={`${conta.apelido}, ${textoEstado(conta)}`}
    >
      <span className="conta-ia-ordem" aria-hidden="true">
        {posicao}
      </span>
      <div className="item-textos">
        {editando ? (
          <form
            className="conta-ia-edita"
            onSubmit={(e) => {
              e.preventDefault()
              void salva()
            }}
          >
            <input
              aria-label={`Novo nome da conta ${conta.apelido}`}
              value={nome}
              maxLength={80}
              autoFocus
              onChange={(e) => setNome(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setEditando(false)}
            />
            <Botao tipo="principal" pequeno type="submit">
              Salvar
            </Botao>
            <Botao pequeno onClick={() => setEditando(false)}>
              Cancelar
            </Botao>
          </form>
        ) : (
          <span className="item-nome">{conta.apelido}</span>
        )}
        <span className="item-sub">{detalhes.join(' · ')}</span>
        {erro && (
          <span className="erro-texto pequeno" role="alert">
            {erro}
          </span>
        )}
      </div>
      <span className="conta-ia-selo" aria-live="polite">
        <SeloConta conta={conta} />
      </span>
      <Menu
        rotulo={`Ações da conta ${conta.apelido}`}
        itens={[
          {
            rotulo: 'Renomear',
            icone: 'lapis',
            faz: () => {
              setNome(conta.apelido)
              setEditando(true)
            },
          },
          {
            rotulo: conta.estado === 'desativada' ? 'Voltar a usar' : 'Pausar',
            icone: conta.estado === 'desativada' ? 'play' : 'pausa',
            faz: aoAlternar,
          },
          { rotulo: 'Remover', icone: 'lixo', perigo: true, separa: true, faz: aoRemover },
        ]}
      />
    </li>
  )
}

/**
 * Contas de IA: a lista das contas do workspace, na ordem de uso. Aqui: ver, renomear, pausar e
 * remover (com Desfazer por alguns minutos). Adicionar e o rodízio vêm com o ADR 0026.
 */
export function ContasIaSecao() {
  const ws = useEstado((e) => e.ws) as string
  const [contas, setContas] = useState<ContaIa[] | null>(null)
  const [falhou, setFalhou] = useState(false)
  const carrega = useCallback(() => {
    setFalhou(false)
    api
      .contasIa(ws)
      .then(setContas)
      .catch(() => setFalhou(true))
  }, [ws])
  useEffect(() => {
    carrega()
    return ouveAvisos((a) => {
      if (a.tipo === 'contas_ia') carrega()
    })
  }, [carrega])

  const tenta = async (f: () => Promise<unknown>) => {
    try {
      await f()
      carrega()
    } catch (e) {
      avisa((e as Error).message, { erro: true })
    }
  }
  const remove = (c: ContaIa) =>
    tenta(async () => {
      await api.removeContaIa(ws, c.id)
      avisa(`Conta ${c.apelido} removida`, {
        desfazer: () => tenta(() => api.restauraContaIa(ws, c.id)),
      })
    })

  const visiveis = (contas ?? []).filter((c) => !c.removidaEm)
  return (
    <>
      <header className="ajustes-topo">
        <h2>Contas de IA</h2>
        <p className="discreto">As contas que os agentes usam. O acesso fica no cofre.</p>
      </header>
      <section className="grupo-ajustes">
        {falhou ? (
          <Falha nivel="h3" titulo="Não deu para carregar as contas" aoTentar={carrega} />
        ) : !contas ? (
          <Esqueleto rotulo="Carregando as contas" linhas={3} alturaMinima={140} />
        ) : visiveis.length === 0 ? (
          <div className="vazio-contas">
            <h3>Nenhuma conta ainda</h3>
            <p className="discreto">Quando você adicionar uma conta, ela aparece aqui.</p>
          </div>
        ) : (
          <ul className="contas-ia" aria-label="Contas de IA">
            {visiveis.map((c, i) => (
              <CartaoConta
                key={c.id}
                conta={c}
                posicao={i + 1}
                aoRenomear={async (apelido) => {
                  await api.mudaContaIa(ws, c.id, { apelido })
                  carrega()
                }}
                aoAlternar={() =>
                  tenta(() =>
                    api.mudaContaIa(ws, c.id, { estado: c.estado === 'desativada' ? 'ativa' : 'desativada' }),
                  )
                }
                aoRemover={() => remove(c)}
              />
            ))}
          </ul>
        )}
      </section>
      <ModelosLocais />
    </>
  )
}
