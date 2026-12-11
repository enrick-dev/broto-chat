import { type CargoTime, GRUPOS_PERMISSOES, type Permissao } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../api'
import { recarrega, useEstado } from '../../store'
import { avisa, avisaErro } from '../../ui/Avisos'
import { Broto } from '../../ui/Broto'
import { Botao, Interruptor } from '../../ui/base'
import { AvatarPessoa, MarcaSetor } from '../../ui/Gente'
import { Icone } from '../../ui/Icone'
import { Confirma, Modal } from '../../ui/Modal'
import { TopoSecao } from '../../ui/Pagina'
import { EscolheCor } from './Lista'

type Sel = 'todos' | 'dono' | 'admin' | string

/**
 * Cargos: o que cada pessoa pode no workspace. "Todos" é a base de qualquer membro; donos e
 * admins podem tudo; os cargos do time (Vendas, Líder de área…) somam permissões. Ninguém dá o
 * que não tem. Cargos valem para pessoas: cada agente tem o próprio acesso.
 */
export function CargosSecao() {
  const painel = useEstado((e) => e.painel)
  const [sel, setSel] = useState<Sel>('todos')
  const [novo, setNovo] = useState(false)
  if (!painel) return null
  const gerencia = painel.permissoes.includes('cargos.gerenciar')
  const membros = painel.membros
  const n = (f: (m: (typeof membros)[number]) => boolean) => membros.filter(f).length
  const itens: { id: Sel; nome: string; sub: string; cor: string }[] = [
    {
      id: 'todos',
      nome: 'Todos',
      sub: `${painel.membros.length} pessoas · a base de todo mundo`,
      cor: 'vert',
    },
    { id: 'dono', nome: 'Dono', sub: `${n((m) => m.cargo === 'dono')} · pode tudo`, cor: 'ouro' },
    {
      id: 'admin',
      nome: 'Admin',
      sub: `${n((m) => m.cargo === 'admin')} · pode tudo menos apagar o workspace`,
      cor: 'bleu',
    },
    ...painel.cargosTime.map((c) => ({
      id: c.id,
      nome: c.nome,
      sub: `${n((m) => m.cargos.includes(c.id))} · ${c.permissoes.length} ${c.permissoes.length === 1 ? 'permissão' : 'permissões'}`,
      cor: c.cor,
    })),
  ]
  const atual = itens.find((i) => i.id === sel) ?? itens[0]
  return (
    <>
      <TopoSecao titulo="Cargos" texto="Cada cargo soma permissões, canais e agentes.">
        {gerencia && (
          <Botao icone="mais" pequeno onClick={() => setNovo(true)}>
            Novo cargo
          </Botao>
        )}
      </TopoSecao>
      <p className="nota-cargos discreto pequeno">
        <Icone nome="bot" tamanho={13} /> Cargos valem para pessoas. Cada agente tem as próprias permissões,
        em Acesso.
      </p>
      <div className="cargos">
        <nav className="cargos-lista" aria-label="Cargos">
          {itens.map((i) => (
            <button
              key={i.id}
              type="button"
              className={`cargos-item ${atual?.id === i.id ? 'sel' : ''}`}
              aria-current={atual?.id === i.id ? 'true' : undefined}
              onClick={() => setSel(i.id)}
            >
              <MarcaSetor setor={{ cor: i.cor }} />
              <span>
                <strong>{i.nome}</strong>
                <span className="discreto pequeno">{i.sub}</span>
              </span>
            </button>
          ))}
        </nav>
        {atual && <DetalheCargo key={atual.id} id={atual.id} voltar={() => setSel('todos')} />}
      </div>
      {novo && (
        <NovoCargo
          fecha={() => setNovo(false)}
          criado={(c) => {
            setNovo(false)
            setSel(c.id)
          }}
        />
      )}
    </>
  )
}

function DetalheCargo({ id, voltar }: { id: Sel; voltar: () => void }) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const [aba, setAba] = useState<'permissoes' | 'pessoas' | 'agentes'>('permissoes')
  const [edita, setEdita] = useState(false)
  const [apaga, setApaga] = useState(false)
  if (!painel) return null
  const gerencia = painel.permissoes.includes('cargos.gerenciar')
  const meus = new Set(painel.permissoes)
  const proprio = painel.cargosTime.find((c) => c.id === id)
  const base = painel.workspace.ajustes.permissoesTodos
  const fixo = id === 'dono' || id === 'admin'
  const tem = (p: Permissao) =>
    fixo ? true : id === 'todos' ? base.includes(p) : (proprio?.permissoes.includes(p) ?? false)
  const nome = proprio?.nome ?? (id === 'todos' ? 'Todos' : id === 'dono' ? 'Dono' : 'Admin')

  const alterna = async (p: Permissao, liga: boolean) => {
    try {
      if (id === 'todos') {
        const antes = base
        const nova = liga ? [...base, p] : base.filter((x) => x !== p)
        await api.ajusta(ws, { ajustes: { permissoesTodos: nova } })
        await recarrega()
        avisa(liga ? 'Todo o time ganhou essa permissão.' : 'Todo o time perdeu essa permissão.', {
          desfazer: async () => {
            await api.ajusta(ws, { ajustes: { permissoesTodos: antes } })
            await recarrega()
          },
        })
      } else if (proprio) {
        const antes = proprio.permissoes
        await api.mudaCargoTime(ws, proprio.id, {
          permissoes: liga ? [...antes, p] : antes.filter((x) => x !== p),
        })
        avisa(`${proprio.nome} ${liga ? 'ganhou' : 'perdeu'} uma permissão.`, {
          desfazer: () => api.mudaCargoTime(ws, proprio.id, { permissoes: antes }).then(() => {}),
        })
      }
    } catch (e) {
      avisaErro(e)
    }
  }

  const pessoas = painel.membros.filter((m) =>
    id === 'todos' ? true : id === 'dono' || id === 'admin' ? m.cargo === id : m.cargos.includes(id),
  )

  return (
    <section className="cargo-detalhe">
      <header className="cargo-detalhe-topo">
        <MarcaSetor
          setor={{ cor: proprio?.cor ?? (id === 'dono' ? 'ouro' : id === 'admin' ? 'bleu' : 'vert') }}
          tamanho={14}
        />
        <div>
          <h2>{nome}</h2>
          <p className="discreto pequeno">
            {id === 'todos'
              ? 'O que qualquer pessoa do time pode. Os outros cargos somam a isto.'
              : id === 'dono'
                ? 'Pode tudo, inclusive apagar o workspace e passar a posse.'
                : id === 'admin'
                  ? 'Pode tudo, menos apagar o workspace e mudar quem é dono.'
                  : proprio?.descricao || 'Soma estas permissões ao que todo o time já pode.'}
          </p>
        </div>
        {proprio && gerencia && (
          <>
            <button type="button" className="botao botao-fantasma botao-p" onClick={() => setEdita(true)}>
              <Icone nome="lapis" tamanho={14} /> Editar
            </button>
            <button
              type="button"
              className="botao botao-fantasma botao-p perigo"
              onClick={() => setApaga(true)}
            >
              <Icone nome="lixo" tamanho={14} /> Excluir
            </button>
          </>
        )}
      </header>
      <nav className="abas-lista" aria-label={`Seções de ${nome}`}>
        {(
          [
            ['permissoes', 'Permissões'],
            ['pessoas', `Pessoas · ${pessoas.length}`],
            ['agentes', 'Agentes'],
          ] as const
        ).map(([k, t]) => (
          <button key={k} type="button" className={aba === k ? 'sel' : ''} onClick={() => setAba(k)}>
            {t}
          </button>
        ))}
      </nav>

      {aba === 'permissoes' &&
        GRUPOS_PERMISSOES.map((g) => (
          <div key={g.titulo} className="grupo-permissoes">
            <p className="grupo-permissoes-titulo">{g.titulo}</p>
            {g.itens.map((p) => {
              const daBase = id !== 'todos' && !fixo && base.includes(p.id)
              const ligado = tem(p.id) || daBase
              const naoPosso = !meus.has(p.id)
              const travado = fixo || !gerencia || daBase || (naoPosso && !ligado)
              return (
                <div key={p.id} className={`linha-permissao ${travado ? 'travada' : ''}`}>
                  <span className="linha-permissao-textos">
                    <strong>{p.titulo}</strong>
                    <span className="discreto pequeno">{p.descricao}</span>
                  </span>
                  {daBase && <span className="etiqueta papel-neutro">vem de Todos</span>}
                  {naoPosso && !fixo && !daBase && (
                    <span className="etiqueta papel-atencao" data-dica="Ninguém dá o que não tem.">
                      só quem tem
                    </span>
                  )}
                  <Interruptor rotulo={p.titulo} ligado={ligado} muda={(v) => !travado && alterna(p.id, v)} />
                </div>
              )
            })}
          </div>
        ))}

      {aba === 'pessoas' && <PessoasDoCargo id={id} />}
      {aba === 'agentes' && <AgentesDoCargo id={id} />}

      {edita && proprio && <EditaCargo cargo={proprio} fecha={() => setEdita(false)} />}
      {apaga && proprio && (
        <Confirma
          titulo={`Excluir o cargo ${proprio.nome}?`}
          texto={`${pessoas.length} ${pessoas.length === 1 ? 'pessoa perde' : 'pessoas perdem'} o que este cargo dava. Elas continuam no time.`}
          acao="Excluir cargo"
          fecha={() => setApaga(false)}
          confirma={async () => {
            try {
              await api.apagaCargoTime(ws, proprio.id)
              avisa(`Cargo ${proprio.nome} excluído.`)
              voltar()
            } catch (e) {
              avisaErro(e)
            }
          }}
        />
      )}
    </section>
  )
}

function PessoasDoCargo({ id }: { id: Sel }) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  if (!painel) return null
  const proprio = painel.cargosTime.find((c) => c.id === id)
  const gerencia = painel.permissoes.includes('pessoas.gerenciar')
  if (!proprio) {
    const lista = painel.membros.filter((m) => (id === 'todos' ? true : m.cargo === id))
    return (
      <div className="lista-marcavel">
        {lista.map((m) => (
          <div key={m.id} className="linha-marcavel">
            <AvatarPessoa nome={m.nome} tamanho={24} voce={m.id === eu} />
            <span className="linha-marcavel-textos">
              <strong>{m.id === eu ? `${m.nome} (você)` : m.nome}</strong>
              <span className="discreto pequeno">{m.email}</span>
            </span>
          </div>
        ))}
        {id !== 'todos' && (
          <p className="discreto pequeno">Quem é dono muda o papel das pessoas em Pessoas.</p>
        )}
      </div>
    )
  }
  const alterna = async (pessoa: string, liga: boolean) => {
    const m = painel.membros.find((x) => x.id === pessoa)
    if (!m) return
    const antes = m.cargos
    try {
      await api.mudaCargosDe(
        ws,
        m.id,
        liga ? [...m.cargos, proprio.id] : m.cargos.filter((x) => x !== proprio.id),
      )
      avisa(liga ? `${m.nome} agora é ${proprio.nome}.` : `${m.nome} não é mais ${proprio.nome}.`, {
        desfazer: () => api.mudaCargosDe(ws, m.id, antes).then(() => {}),
      })
    } catch (e) {
      avisaErro(e)
    }
  }
  return (
    <div className="lista-marcavel">
      {painel.membros.map((m) => (
        <label key={m.id} className={`linha-marcavel ${!gerencia ? 'desativada' : ''}`}>
          <input
            type="checkbox"
            className="caixinha"
            disabled={!gerencia}
            checked={m.cargos.includes(proprio.id)}
            onChange={(e) => alterna(m.id, e.target.checked)}
          />
          <AvatarPessoa nome={m.nome} tamanho={24} voce={m.id === eu} />
          <span className="linha-marcavel-textos">
            <strong>{m.id === eu ? `${m.nome} (você)` : m.nome}</strong>
            <span className="discreto pequeno">
              {m.cargo === 'membro' ? m.email : `${m.cargo === 'dono' ? 'Dono' : 'Admin'}: já pode tudo`}
            </span>
          </span>
        </label>
      ))}
    </div>
  )
}

/** Os agentes com quem quem tem este cargo pode falar (nos agentes fechados a poucos). */
function AgentesDoCargo({ id }: { id: Sel }) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  if (!painel) return null
  const chave = id === 'todos' ? 'membro' : id
  const fixo = id === 'dono' || id === 'admin'
  const alterna = async (agenteId: string, liga: boolean) => {
    const a = painel.agentes.find((x) => x.id === agenteId)
    if (!a) return
    const antes = a.quemFala
    const cargos = liga ? [...a.quemFala.cargos, chave] : a.quemFala.cargos.filter((x) => x !== chave)
    try {
      await api.mudaAgente(ws, a.id, { quemFala: { ...a.quemFala, todos: false, cargos } })
      avisa(`Quem pode falar com ${a.nome} mudou.`, {
        desfazer: () => api.mudaAgente(ws, a.id, { quemFala: antes }).then(() => {}),
      })
    } catch (e) {
      avisaErro(e)
    }
  }
  return (
    <div className="lista-marcavel">
      <p className="discreto pequeno">
        {fixo
          ? 'Donos e admins falam com todos os agentes.'
          : 'Agentes abertos falam com todo o time. Nos fechados, marque os que este cargo pode chamar.'}
      </p>
      {painel.agentes.map((a) => {
        const aberto = a.quemFala.todos
        const pode = fixo || aberto || a.quemFala.cargos.includes(chave)
        return (
          <div key={a.id} className="linha-marcavel">
            <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={24} />
            <span className="linha-marcavel-textos">
              <strong>{a.nome}</strong>
              <span className="discreto pequeno">
                {aberto ? 'Todo o time fala com ele' : a.funcao || 'Fechado a poucos'}
              </span>
            </span>
            <Interruptor
              rotulo={`${a.nome} para ${id}`}
              ligado={pode}
              muda={(v) => !fixo && !aberto && alterna(a.id, v)}
            />
          </div>
        )
      })}
    </div>
  )
}

function NovoCargo({ fecha, criado }: { fecha: () => void; criado: (c: CargoTime) => void }) {
  const ws = useEstado((e) => e.ws) as string
  const [nome, setNome] = useState('')
  const [descricao, setDescricao] = useState('')
  const [cor, setCor] = useState('bleu')
  const [erro, setErro] = useState('')
  const cria = async () => {
    try {
      const c = await api.criaCargoTime(ws, { nome: nome.trim(), descricao, cor })
      avisa(`Cargo ${c.nome} criado. Escolha o que ele dá.`)
      criado(c)
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  return (
    <Modal
      titulo="Novo cargo"
      texto="Um grupo de pessoas com permissões a mais (Vendas, Financeiro, Líder de área…)."
      fecha={fecha}
      rodape={
        <>
          {erro && <span className="erro-texto pequeno">{erro}</span>}
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            Cancelar
          </button>
          <button type="button" className="botao botao-principal" disabled={!nome.trim()} onClick={cria}>
            Criar cargo
          </button>
        </>
      }
    >
      <form
        className="form-setor"
        onSubmit={(e) => {
          e.preventDefault()
          if (nome.trim()) cria()
        }}
      >
        <label className="campo">
          <span className="campo-rotulo">Nome</span>
          <input
            value={nome}
            maxLength={40}
            placeholder="Ex.: Financeiro"
            onChange={(e) => setNome(e.target.value)}
            required
          />
        </label>
        <label className="campo">
          <span className="campo-rotulo">Para que serve</span>
          <input
            value={descricao}
            maxLength={200}
            placeholder="Opcional"
            onChange={(e) => setDescricao(e.target.value)}
          />
        </label>
        <div className="campo">
          <span className="campo-rotulo">Cor</span>
          <EscolheCor cor={cor} muda={setCor} />
        </div>
      </form>
    </Modal>
  )
}

function EditaCargo({ cargo, fecha }: { cargo: CargoTime; fecha: () => void }) {
  const ws = useEstado((e) => e.ws) as string
  const [nome, setNome] = useState(cargo.nome)
  const [descricao, setDescricao] = useState(cargo.descricao)
  const [cor, setCor] = useState(cargo.cor)
  const [erro, setErro] = useState('')
  const salva = async () => {
    try {
      await api.mudaCargoTime(ws, cargo.id, { nome: nome.trim(), descricao, cor })
      fecha()
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  return (
    <Modal
      titulo={`Editar ${cargo.nome}`}
      fecha={fecha}
      rodape={
        <>
          {erro && <span className="erro-texto pequeno">{erro}</span>}
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            Cancelar
          </button>
          <button type="button" className="botao botao-principal" disabled={!nome.trim()} onClick={salva}>
            Salvar
          </button>
        </>
      }
    >
      <form
        className="form-setor"
        onSubmit={(e) => {
          e.preventDefault()
          salva()
        }}
      >
        <label className="campo">
          <span className="campo-rotulo">Nome</span>
          <input value={nome} maxLength={40} onChange={(e) => setNome(e.target.value)} required />
        </label>
        <label className="campo">
          <span className="campo-rotulo">Para que serve</span>
          <input value={descricao} maxLength={200} onChange={(e) => setDescricao(e.target.value)} />
        </label>
        <div className="campo">
          <span className="campo-rotulo">Cor</span>
          <EscolheCor cor={cor} muda={setCor} />
        </div>
      </form>
    </Modal>
  )
}
