import type { AlcanceApp, EstadoComputador, PonteApp } from '@broto/tipos'
import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useEstado, usePode } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, Etiqueta, Interruptor, quando, Segmentado } from '../ui/base'
import { Icone } from '../ui/Icone'
import { Linha } from './Conta'

/** A ponte do app de computador, quando a página roda dentro dele. */
export const ponteDoApp = () => (window as unknown as { brotoApp?: PonteApp }).brotoApp?.computador

type Aba = 'geral' | 'pastas' | 'servidor' | 'atividade' | 'app'

/**
 * Este computador (só no app de Mac, Windows e Linux): as permissões do sistema para os agentes
 * usarem a tela, quem usa o computador, o servidor daqui (alcance de fora, cópias), a atividade
 * do app e os ajustes dele. Tudo pela ponte do app; a página não mexe no sistema sozinha.
 */
export function ComputadorSecao() {
  const pc = ponteDoApp()
  const [e, setE] = useState<EstadoComputador | null>(null)
  const [aba, setAba] = useState<Aba>('geral')
  const [erro, setErro] = useState('')
  const recarrega = useCallback(() => {
    pc?.estado()
      .then(setE)
      .catch((x) => setErro((x as Error).message))
  }, [pc])
  useEffect(() => {
    if (!pc) return
    recarrega()
    const tira = pc.ouve(recarrega)
    // as permissões mudam fora do app (nos ajustes do sistema): confere de tempos em tempos
    const t = setInterval(recarrega, 5000)
    return () => {
      tira()
      clearInterval(t)
    }
  }, [pc, recarrega])
  if (!pc)
    return <p className="discreto">Esta seção existe no app do broto.chat para Mac, Windows e Linux.</p>
  if (!e) return <p className="discreto">{erro || 'Carregando…'}</p>
  const abas: { valor: Aba; texto: string }[] = [
    { valor: 'geral', texto: 'Visão geral' },
    { valor: 'pastas', texto: 'Pastas e ferramentas' },
    ...(e.modo === 'local' ? [{ valor: 'servidor' as const, texto: 'Servidor aqui' }] : []),
    { valor: 'atividade', texto: 'Atividade' },
    { valor: 'app', texto: 'O app' },
  ]
  return (
    <>
      <header className="ajustes-topo computador-topo">
        <span className="computador-icone">
          <Icone nome="computador" tamanho={30} />
          <Broto cor="ouro" tamanho={18} estado={e.emUso.length ? 'trabalhando' : 'parado'} />
        </span>
        <div>
          <h2>{e.nome}</h2>
          <p className="discreto pequeno">
            {e.pendencias > 0 && (
              <span className="atencao-texto">
                {e.pendencias === 1 ? '1 coisa precisa de você' : `${e.pendencias} coisas precisam de você`} ·{' '}
              </span>
            )}
            {e.modo === 'local'
              ? 'O broto.chat roda aqui'
              : `Conectado a ${e.endereco.replace(/^https?:\/\//, '')}`}{' '}
            · versão {e.versao}
          </p>
        </div>
      </header>
      <Segmentado rotulo="Partes" valor={aba} opcoes={abas} muda={setAba} />
      {aba === 'geral' && <Geral e={e} pc={pc} />}
      {aba === 'pastas' && <Pastas e={e} pc={pc} />}
      {aba === 'servidor' && <Servidor e={e} pc={pc} />}
      {aba === 'atividade' && <Atividade e={e} />}
      {aba === 'app' && <OApp e={e} pc={pc} />}
    </>
  )
}

type Ponte = NonNullable<ReturnType<typeof ponteDoApp>>

const PAPEL: Record<string, { papel: 'pronto' | 'erro' | 'atencao'; texto: string }> = {
  sim: { papel: 'pronto', texto: 'permitido' },
  nao: { papel: 'erro', texto: 'falta' },
  talvez: { papel: 'atencao', texto: 'confira' },
}

function Geral({ e, pc }: { e: EstadoComputador; pc: Ponte }) {
  const mac = e.plataforma === 'darwin'
  return (
    <>
      {e.permissoes.length > 0 && (
        <section className="grupo-ajustes">
          <h3>{mac ? 'Permissões do macOS' : 'Para os agentes usarem a tela'}</h3>
          <div className="lista-ajustes">
            {e.permissoes.map((p) => (
              <Linha
                key={p.id}
                titulo={p.nome}
                texto={p.dica && p.estado !== 'sim' ? `${p.para}. ${p.dica}` : p.para}
              >
                <span className="linha">
                  <Etiqueta papel={PAPEL[p.estado]?.papel ?? 'neutro'}>
                    {p.estado === 'sim' && !mac ? 'pronto' : PAPEL[p.estado]?.texto}
                  </Etiqueta>
                  {mac && p.estado !== 'sim' && (
                    <Botao
                      pequeno
                      tipo={p.estado === 'nao' ? 'principal' : 'secundario'}
                      onClick={() => pc.pedePermissao(p.id)}
                    >
                      {p.id === 'notificacoes' ? 'Testar' : 'Permitir'}
                    </Botao>
                  )}
                </span>
              </Linha>
            ))}
          </div>
          {mac && (
            <p className="discreto pequeno">
              O macOS pergunta uma vez. Se você negou antes, o botão abre os Ajustes do Sistema: ligue o
              broto.chat na lista e volte aqui.
            </p>
          )}
        </section>
      )}
      <QuemUsa e={e} pc={pc} />
      <section className="grupo-ajustes">
        <h3>Sempre pronto</h3>
        <div className="lista-ajustes">
          {e.modo === 'local' && (
            <Linha
              titulo="Alcançar de qualquer lugar"
              texto={
                e.alcance.tipo === 'local'
                  ? 'Só neste computador. O celular e o time não abrem.'
                  : `Em ${e.servidor?.publico ?? ''}`
              }
            >
              <Etiqueta papel={e.alcance.tipo === 'local' ? 'neutro' : 'pronto'}>
                {
                  { local: 'só aqui', tailscale: 'Tailscale', funnel: 'internet', endereco: 'endereço seu' }[
                    e.alcance.tipo
                  ]
                }
              </Etiqueta>
            </Linha>
          )}
          <Linha
            titulo={mac ? 'Abrir ao ligar o Mac' : 'Abrir ao ligar o computador'}
            texto="Começa escondido, só no menu."
          >
            <Interruptor
              rotulo="Abrir ao ligar"
              ligado={e.abreAoLigar}
              muda={(v) => pc.muda({ abreAoLigar: v })}
            />
          </Linha>
          {mac && (
            <Linha
              titulo="Entrar sozinho depois de reiniciar"
              texto="Sem login automático, nada roda até alguém entrar no Mac. Só os ajustes do macOS ligam isto."
            >
              <Botao pequeno onClick={() => pc.abreAjustesDoSistema('login')}>
                Abrir os ajustes
              </Botao>
            </Linha>
          )}
          {e.modo === 'local' && (
            <Linha
              titulo="Cópia toda noite"
              texto={e.copias.ultima ? `A última foi ${quando(e.copias.ultima)}.` : 'Nenhuma cópia ainda.'}
            >
              <Interruptor
                rotulo="Cópia toda noite"
                ligado={e.copias.ligadas}
                muda={(v) => pc.muda({ copias: { ligadas: v } })}
              />
            </Linha>
          )}
          <Linha
            titulo="Atualizar sozinho de madrugada"
            texto="Volta sozinho para a versão de antes se a nova não abrir."
          >
            <Interruptor
              rotulo="Atualizar sozinho"
              ligado={e.atualizacao.automatica}
              muda={(v) => pc.muda({ atualizacao: { automatica: v } })}
            />
          </Linha>
          <Linha
            titulo="Não dormir enquanto os agentes trabalham"
            texto={
              e.acordado
                ? 'Acordado agora: tem agente trabalhando.'
                : 'O computador dorme normalmente quando ninguém trabalha.'
            }
          >
            <Interruptor rotulo="Não dormir" ligado={e.naoDormir} muda={(v) => pc.muda({ naoDormir: v })} />
          </Linha>
          {mac && e.notch?.disponivel && (
            <Linha
              titulo="Broto no notch"
              texto={
                e.notch.temNotch
                  ? 'O time e os pedidos de ok no topo da tela. Fica parado para poupar bateria.'
                  : 'Este Mac não tem notch: o Broto fica numa pílula no topo da tela.'
              }
            >
              <Interruptor
                rotulo="Broto no notch"
                ligado={e.notch.ligado}
                muda={(v) => pc.muda({ notch: v })}
              />
            </Linha>
          )}
        </div>
      </section>
    </>
  )
}

/** Os workspaces cujos agentes usam este computador (tela, mouse, teclado e comandos). */
function QuemUsa({ e, pc }: { e: EstadoComputador; pc: Ponte }) {
  const painel = useEstado((s) => s.painel)
  const podeMaquinas = usePode('maquinas.gerenciar')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  if (!painel) return null
  const ws = painel.workspace
  const daqui = e.maquinas.find((m) => m.workspaceId === ws.id)
  const outros = e.maquinas.filter((m) => m.workspaceId !== ws.id)
  const nomeAgente = (id: string) => painel.agentes.find((a) => a.id === id)?.nome ?? 'Um agente'
  const libera = async () => {
    setErro('')
    setOcupado(true)
    try {
      const r = await api.criaMaquina(ws.id, { nome: e.nome, tipo: 'conectada' })
      if (!r.token) throw new Error('o servidor não deu o token da máquina')
      const x = await pc.ligaMaquina({
        workspaceId: ws.id,
        workspaceNome: ws.nome,
        maquinaId: r.maquina.id,
        token: r.token,
        ligada: true,
      })
      if (!x.ok) throw new Error(x.erro)
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  return (
    <section className="grupo-ajustes">
      <h3>Quem usa este computador</h3>
      <div className="lista-ajustes">
        <Linha
          titulo={ws.nome}
          texto={
            daqui
              ? `Os agentes veem a tela e mexem no mouse e no teclado daqui${daqui.ligada && !daqui.conectada ? ' (conectando…)' : ''}. Ponha um agente nesta máquina em Ajustes › Máquinas.`
              : 'Os agentes deste workspace ainda não usam este computador.'
          }
        >
          {daqui ? (
            <span className="linha">
              <Interruptor
                rotulo={`Agentes de ${ws.nome} neste computador`}
                ligado={daqui.ligada}
                muda={(v) => pc.ligaMaquina({ ...daqui, ligada: v })}
              />
            </span>
          ) : (
            <Botao pequeno tipo="principal" disabled={!podeMaquinas || ocupado} onClick={libera}>
              {ocupado ? 'Liberando…' : 'Liberar para os agentes'}
            </Botao>
          )}
        </Linha>
        {outros.map((m) => (
          <Linha key={m.workspaceId} titulo={m.workspaceNome} texto="Outro workspace deste servidor.">
            <span className="linha">
              <Interruptor
                rotulo={`Agentes de ${m.workspaceNome}`}
                ligado={m.ligada}
                muda={(v) => pc.ligaMaquina({ ...m, ligada: v })}
              />
              <Botao pequeno tipo="fantasma" onClick={() => pc.esqueceMaquina(m.workspaceId)}>
                Esquecer
              </Botao>
            </span>
          </Linha>
        ))}
      </div>
      {!daqui && !podeMaquinas && (
        <p className="discreto pequeno">
          Liberar pede a permissão de gerenciar máquinas. Peça a quem cuida do time.
        </p>
      )}
      {erro && <p className="erro-texto pequeno">{erro}</p>}
      {e.emUso.length > 0 && (
        <div className="em-uso">
          <Broto cor="ouro" tamanho={22} estado="trabalhando" />
          <span>
            {e.emUso
              .map((u) => `${u.workspaceId === ws.id ? nomeAgente(u.agente) : 'Um agente'}: ${u.acao}`)
              .join(' · ')}
          </span>
          <Botao pequeno tipo="perigo" icone="parar" onClick={() => pc.paraTodas()}>
            Parar todos
          </Botao>
        </div>
      )}
    </section>
  )
}

function Pastas({ e, pc }: { e: EstadoComputador; pc: Ponte }) {
  const pastas: [string, string | null][] = [
    ['Dados do broto.chat', e.pastas.dados],
    ['Pastas dos agentes neste computador', e.pastas.agentes],
    ['Cópias', e.modo === 'local' ? e.pastas.copias : null],
    ['Registros', e.pastas.registros],
  ]
  return (
    <>
      <section className="grupo-ajustes">
        <h3>Pastas</h3>
        <div className="lista-ajustes">
          {pastas
            .filter((p): p is [string, string] => Boolean(p[1]))
            .map(([nome, caminho]) => (
              <Linha key={nome} titulo={nome} texto={caminho}>
                <Botao pequeno icone="pasta" onClick={() => pc.abre(caminho)}>
                  Abrir
                </Botao>
              </Linha>
            ))}
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>Ferramentas que os agentes acham aqui</h3>
        <div className="lista-ajustes ferramentas-pc">
          {e.ferramentas.map((f) => (
            <Linha key={f.nome} titulo={f.nome} texto={f.caminho ?? 'não instalado'}>
              <Etiqueta papel={f.caminho ? 'pronto' : 'neutro'}>{f.caminho ? 'tem' : '—'}</Etiqueta>
            </Linha>
          ))}
        </div>
        <p className="discreto pequeno">
          Os agentes usam o mesmo PATH do seu terminal: o que você instala lá, eles acham aqui.
        </p>
      </section>
    </>
  )
}

function Servidor({ e, pc }: { e: EstadoComputador; pc: Ponte }) {
  const [tipo, setTipo] = useState<AlcanceApp['tipo']>(e.alcance.tipo)
  const [endereco, setEndereco] = useState(e.alcance.tipo === 'endereco' ? e.alcance.endereco : '')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [hora, setHora] = useState(e.copias.hora)
  const muda =
    tipo !== e.alcance.tipo ||
    (tipo === 'endereco' && endereco !== (e.alcance.tipo === 'endereco' ? e.alcance.endereco : ''))
  const aplica = async () => {
    setErro('')
    setOcupado(true)
    const r = await pc.alcance(tipo === 'endereco' ? { tipo, endereco } : { tipo })
    setOcupado(false)
    if (!r.ok) setErro(r.erro ?? 'não deu')
  }
  const s = e.servidor
  return (
    <>
      <section className="grupo-ajustes">
        <h3>O servidor</h3>
        <div className="lista-ajustes">
          <Linha
            titulo={s?.rodando ? 'Ligado' : 'Desligado'}
            texto={`Em ${e.endereco}${s?.porta ? ` (porta ${s.porta})` : ''}`}
          >
            <span className="linha">
              <Etiqueta papel={s?.rodando ? 'pronto' : 'erro'}>{s?.rodando ? 'rodando' : 'parado'}</Etiqueta>
              <Botao pequeno icone="reiniciar" onClick={() => pc.reinicia()}>
                Reiniciar
              </Botao>
            </span>
          </Linha>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>Alcançar de qualquer lugar</h3>
        <div className="lista-ajustes alcance">
          <label className="opcao-alcance">
            <input type="radio" name="alcance" checked={tipo === 'local'} onChange={() => setTipo('local')} />
            <span>
              <strong>Só neste computador</strong>
              <small>O celular e o time não abrem.</small>
            </span>
          </label>
          <label className="opcao-alcance">
            <input
              type="radio"
              name="alcance"
              checked={tipo === 'tailscale'}
              onChange={() => setTipo('tailscale')}
            />
            <span>
              <strong>Pelo Tailscale</strong>
              <small>
                Grátis. Uma rede privada entre os seus aparelhos e os do time, sem abrir portas.
                {e.tailscale.ligado && e.tailscale.nome ? ` Este computador é ${e.tailscale.nome}.` : ''}
              </small>
              {!e.tailscale.instalado && tipo === 'tailscale' && (
                <>
                  <ol className="passos-tailscale">
                    <li>Instale o Tailscale neste Mac e entre na sua conta.</li>
                    <li>Instale o Tailscale no celular e entre na mesma conta.</li>
                    <li>Volte aqui e escolha esta opção de novo.</li>
                  </ol>
                  <a
                    className="botao botao-secundario botao-p"
                    href={e.tailscale.download}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Icone nome="download" tamanho={14} /> Baixar o Tailscale
                  </a>
                </>
              )}
              {e.tailscale.instalado && !e.tailscale.ligado && tipo === 'tailscale' && (
                <small className="atencao-texto">Abra o Tailscale e entre na sua conta antes.</small>
              )}
            </span>
          </label>
          <label className="opcao-alcance">
            <input
              type="radio"
              name="alcance"
              checked={tipo === 'funnel'}
              onChange={() => setTipo('funnel')}
            />
            <span>
              <strong>Pela internet (Tailscale Funnel)</strong>
              <small>
                O mesmo endereço do Tailscale, aberto para qualquer um chegar à tela de login. Serve para o
                Claude na nuvem se conectar e para webhooks.
              </small>
            </span>
          </label>
          <label className="opcao-alcance">
            <input
              type="radio"
              name="alcance"
              checked={tipo === 'endereco'}
              onChange={() => setTipo('endereco')}
            />
            <span>
              <strong>Por um endereço meu</strong>
              <small>
                Um túnel neste computador (Cloudflare Tunnel, ngrok…) que leva até a porta {s?.porta}.
              </small>
              {tipo === 'endereco' && (
                <input
                  className="entrada"
                  placeholder="https://broto.minhaempresa.com"
                  value={endereco}
                  onChange={(x) => setEndereco(x.target.value)}
                />
              )}
            </span>
          </label>
          {muda && (
            <div className="linha-ajuste fim">
              <Botao pequeno tipo="fantasma" onClick={() => setTipo(e.alcance.tipo)}>
                Cancelar
              </Botao>
              <Botao
                pequeno
                tipo="principal"
                disabled={ocupado || (tipo === 'endereco' && !endereco)}
                onClick={aplica}
              >
                {ocupado ? 'Ligando…' : 'Aplicar'}
              </Botao>
            </div>
          )}
        </div>
        {erro && <p className="erro-texto pequeno">{erro}</p>}
        <p className="discreto pequeno">
          Para entrar de outro aparelho, cada pessoa usa o e-mail e a senha dela.
        </p>
      </section>
      <section className="grupo-ajustes">
        <h3>Cópias</h3>
        <div className="lista-ajustes">
          <Linha
            titulo="Toda noite"
            texto={e.copias.ultima ? `A última foi ${quando(e.copias.ultima)}.` : 'Nenhuma cópia ainda.'}
          >
            <span className="linha">
              <select
                className="hora-copia"
                aria-label="Hora da cópia"
                value={hora}
                onChange={(x) => {
                  const h = Number(x.target.value)
                  setHora(h)
                  pc.muda({ copias: { hora: h } })
                }}
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    às {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
              <Interruptor
                rotulo="Cópia toda noite"
                ligado={e.copias.ligadas}
                muda={(v) => pc.muda({ copias: { ligadas: v } })}
              />
            </span>
          </Linha>
          <Linha titulo="Uma cópia também em" texto={e.copias.outraPasta ?? 'Só neste computador.'}>
            <Botao pequeno onClick={() => pc.escolheOutraPasta()}>
              Escolher
            </Botao>
          </Linha>
          <Linha titulo="Agora" texto="Uma cópia na hora, com os agentes trabalhando ou não.">
            <Botao pequeno icone="download" onClick={() => pc.copiaAgora()}>
              Copiar agora
            </Botao>
          </Linha>
          {e.copias.lista.slice(0, 7).map((c) => (
            <Linha
              key={c.caminho}
              titulo={new Date(c.em).toLocaleString('pt-BR')}
              texto={`${(c.bytes / 1024 / 1024).toFixed(1)} MB`}
            >
              <Botao pequeno tipo="fantasma" icone="desfazer" onClick={() => pc.restaura(c.caminho)}>
                Restaurar
              </Botao>
            </Linha>
          ))}
        </div>
      </section>
    </>
  )
}

const ICONE_ATIVIDADE: Record<string, string> = {
  app: 'computador',
  uso: 'agente',
  servidor: 'terminal',
  copia: 'download',
  atualizacao: 'reiniciar',
  erro: 'aviso',
}

function Atividade({ e }: { e: EstadoComputador }) {
  const painel = useEstado((s) => s.painel)
  const nome = (id?: string) => (id ? (painel?.agentes.find((a) => a.id === id)?.nome ?? 'Um agente') : '')
  if (!e.atividade.length)
    return <p className="discreto">Nada ainda. O que o app e os agentes fizerem aqui aparece nesta lista.</p>
  return (
    <ul className="atividade-pc">
      {e.atividade.map((a) => (
        <li key={`${a.em}-${a.texto}`} className={a.tipo === 'erro' ? 'erro' : ''}>
          <Icone nome={ICONE_ATIVIDADE[a.tipo] ?? 'historico'} tamanho={14} />
          <span>
            {a.agente && <strong>{nome(a.agente)} </strong>}
            {a.texto}
          </span>
          <time className="discreto pequeno">{quando(a.em)}</time>
        </li>
      ))}
    </ul>
  )
}

function OApp({ e, pc }: { e: EstadoComputador; pc: Ponte }) {
  const [msg, setMsg] = useState('')
  const procura = async () => {
    setMsg('Procurando…')
    const r = await pc.procuraAtualizacao()
    setMsg(
      r.erro
        ? `Não deu para procurar: ${r.erro}`
        : r.versao
          ? `A versão ${r.versao} está pronta.`
          : 'Você já está na versão mais nova.',
    )
  }
  const atualiza = async () => {
    setMsg('Baixando…')
    const r = await pc.atualizaAgora()
    if (!r.ok) setMsg(r.erro ?? 'não deu')
  }
  return (
    <>
      <section className="grupo-ajustes">
        <h3>Versão</h3>
        <div className="lista-ajustes">
          <Linha
            titulo={`broto.chat ${e.versao}`}
            texto={
              e.atualizacao.disponivel
                ? `A versão ${e.atualizacao.disponivel} está pronta.`
                : e.atualizacao.ultimaVerificacao
                  ? `Procurou ${quando(e.atualizacao.ultimaVerificacao)}.`
                  : 'Ainda não procurou.'
            }
          >
            <span className="linha">
              {e.atualizacao.disponivel ? (
                <Botao pequeno tipo="principal" onClick={atualiza}>
                  Atualizar agora
                </Botao>
              ) : (
                <Botao pequeno onClick={procura}>
                  Procurar atualização
                </Botao>
              )}
            </span>
          </Linha>
          <Linha titulo="Atualizar sozinho de madrugada" texto="Só quando nenhum agente está trabalhando.">
            <Interruptor
              rotulo="Atualizar sozinho"
              ligado={e.atualizacao.automatica}
              muda={(v) => pc.muda({ atualizacao: { automatica: v } })}
            />
          </Linha>
        </div>
        {msg && <p className="discreto pequeno">{msg}</p>}
      </section>
      <section className="grupo-ajustes">
        <h3>Onde o broto.chat roda</h3>
        <div className="lista-ajustes">
          <Linha
            titulo={
              e.modo === 'local'
                ? 'Neste computador'
                : e.modo === 'nuvem'
                  ? 'Na nuvem do broto.chat'
                  : 'Num servidor'
            }
            texto={
              e.modo === 'local'
                ? 'Trocar não apaga nada: os dados ficam aqui para quando você voltar.'
                : e.endereco
            }
          >
            <Botao pequeno onClick={() => pc.trocaModo()}>
              Trocar
            </Botao>
          </Linha>
        </div>
      </section>
    </>
  )
}
