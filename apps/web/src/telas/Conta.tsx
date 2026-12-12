import {
  type Cargo,
  type Convite,
  ESCOPOS,
  type Escopo,
  IDIOMAS,
  type Idioma,
  type Preferencias,
  type Sessao,
} from '@broto/tipos'
import { useEffect, useRef, useState } from 'react'
import { api, type Membro } from '../api'
import { vai } from '../rota'
import { fechaWorkspace, muda, mudaPrefs, recarrega, useEstado } from '../store'
import { Botao, Etiqueta, Interruptor, iniciais, quando, Segmentado } from '../ui/base'
import { Escolha, HoraEscolha } from '../ui/Escolha'
import { Icone } from '../ui/Icone'
import { Modal } from '../ui/Modal'
import {
  avisoTokens,
  esperaDoErro,
  mensagemDeErro,
  pedeCodigo,
  relogio,
  rotuloApagar,
  senhaTrocada,
} from './contaSeguranca'

/** Uma linha de ajuste: título e explicação à esquerda, o controle à direita. */
export function Linha({
  titulo,
  texto,
  children,
}: {
  titulo: string
  texto?: string
  children?: React.ReactNode
}) {
  return (
    <div className="linha-ajuste">
      <div className="item-textos">
        <span className="item-nome">{titulo}</span>
        {texto && <span className="item-sub">{texto}</span>}
      </div>
      {children}
    </div>
  )
}

/** A foto da pessoa, ou as iniciais. */
export function AvatarPessoa({
  nome,
  foto,
  tamanho = 36,
}: {
  nome: string
  foto?: string | null
  tamanho?: number
}) {
  return foto ? (
    <img className="avatar-pessoa foto" src={foto} alt="" width={tamanho} height={tamanho} />
  ) : (
    <span className="avatar-pessoa" style={{ width: tamanho, height: tamanho }}>
      {iniciais(nome)}
    </span>
  )
}

/** Diminui a foto para 160×160 em JPEG antes de enviar (cabe no limite e carrega rápido). */
async function fotoPequena(f: File) {
  const url = URL.createObjectURL(f)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const lado = 160
    const c = document.createElement('canvas')
    c.width = lado
    c.height = lado
    const ctx = c.getContext('2d')
    if (!ctx) throw new Error('sem canvas')
    const menor = Math.min(img.width, img.height)
    ctx.drawImage(img, (img.width - menor) / 2, (img.height - menor) / 2, menor, menor, 0, 0, lado, lado)
    return c.toDataURL('image/jpeg', 0.85)
  } finally {
    URL.revokeObjectURL(url)
  }
}

const atualizaPessoa = (p: Awaited<ReturnType<typeof api.mudaConta>>) =>
  muda((e) => ({ conta: e.conta ? { ...e.conta, pessoa: p } : e.conta }))

// ---- sua conta

export function ContaSecao() {
  const pessoa = useEstado((e) => e.conta?.pessoa)
  const [nome, setNome] = useState(pessoa?.nome ?? '')
  const [erro, setErro] = useState('')
  const [versaoSessoes, setVersaoSessoes] = useState(0)
  if (!pessoa) return null
  const salva = async (d: Parameters<typeof api.mudaConta>[0]) => {
    setErro('')
    try {
      atualizaPessoa(await api.mudaConta(d))
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  return (
    <>
      <header className="ajustes-topo">
        <h2>Sua conta</h2>
      </header>
      {erro && <p className="erro-texto">{erro}</p>}
      <section className="grupo-ajustes">
        <h3>Perfil</h3>
        <div className="lista-ajustes">
          <Linha titulo="Foto" texto="Aparece nas conversas e na auditoria.">
            <span className="linha">
              <AvatarPessoa nome={pessoa.nome} foto={pessoa.foto ?? null} tamanho={40} />
              <label className="botao botao-secundario botao-p arquivo-escolhe">
                Trocar
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f) salva({ foto: await fotoPequena(f) })
                  }}
                />
              </label>
              {pessoa.foto && (
                <Botao pequeno tipo="fantasma" onClick={() => salva({ foto: null })}>
                  Tirar
                </Botao>
              )}
            </span>
          </Linha>
          <Linha titulo="Nome">
            <form
              className="linha"
              onSubmit={(e) => {
                e.preventDefault()
                if (nome.trim()) salva({ nome: nome.trim() })
              }}
            >
              <input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                aria-label="Seu nome"
                maxLength={80}
              />
              {nome.trim() !== pessoa.nome && (
                <Botao pequeno type="submit">
                  Salvar
                </Botao>
              )}
            </form>
          </Linha>
          <Linha titulo="E-mail" texto="É como você entra.">
            <span className="discreto">{pessoa.email}</span>
          </Linha>
          <Linha titulo="Língua dos agentes" texto="Em que língua os agentes de que você cuida respondem.">
            <Escolha<Idioma>
              rotulo="Língua dos agentes"
              valor={pessoa.idioma ?? 'pt-BR'}
              opcoes={(Object.entries(IDIOMAS) as [Idioma, string][]).map(([k, v]) => ({
                valor: k,
                rotulo: v,
              }))}
              muda={(v) => salva({ idioma: v })}
            />
          </Linha>
        </div>
      </section>
      <Senha aoTrocar={() => setVersaoSessoes((v) => v + 1)} />
      <DoisFatores />
      <Sessoes key={versaoSessoes} />
    </>
  )
}

/** Campo do código de 6 números do app autenticador, o mesmo no ligar, desligar e trocar senha. */
function CampoCodigo({
  valor,
  muda,
  ref,
}: {
  valor: string
  muda: (v: string) => void
  ref?: React.Ref<HTMLInputElement>
}) {
  return (
    <input
      ref={ref}
      inputMode="numeric"
      autoComplete="one-time-code"
      value={valor}
      onChange={(e) => muda(e.target.value.replace(/\D/g, '').slice(0, 6))}
      placeholder="Código do app"
      aria-label="Código do app autenticador"
      className="campo-codigo"
    />
  )
}

/**
 * Contagem depois de um 429: quantos segundos faltam (1 tique por segundo) e o aviso,
 * só no fim, de que já dá para tentar de novo.
 */
function useEspera() {
  const [ate, setAte] = useState(0)
  const [resta, setResta] = useState(0)
  const [livre, setLivre] = useState(false)
  useEffect(() => {
    if (!ate) return
    const tique = () => {
      const s = Math.max(0, Math.ceil((ate - Date.now()) / 1000))
      setResta(s)
      if (s === 0) {
        setAte(0)
        setLivre(true)
      }
    }
    tique()
    const id = setInterval(tique, 1000)
    return () => clearInterval(id)
  }, [ate])
  const comeca = (x: unknown) => {
    const s = esperaDoErro(x)
    if (!s) return
    setLivre(false)
    setAte(Date.now() + s * 1000)
  }
  return { resta, livre, comeca }
}

/** Região que só o leitor de tela ouve: "Pode tentar de novo." quando a contagem acaba. */
const FimDaEspera = ({ livre }: { livre: boolean }) => (
  <span className="so-leitor" aria-live="polite">
    {livre ? 'Pode tentar de novo.' : ''}
  </span>
)

function Senha({ aoTrocar }: { aoTrocar: () => void }) {
  const doisFatores = useEstado((e) => Boolean(e.conta?.pessoa?.doisFatores))
  const [aberta, setAberta] = useState(false)
  const [atual, setAtual] = useState('')
  const [nova, setNova] = useState('')
  const [codigo, setCodigo] = useState('')
  const [tokens, setTokens] = useState(0)
  const [apagarTokens, setApagarTokens] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [msg, setMsg] = useState<{ papel: string; texto: string } | null>(null)
  const refCodigo = useRef<HTMLInputElement>(null)
  const espera = useEspera()
  // quantos tokens pessoais seguem valendo, para avisar antes de trocar
  useEffect(() => {
    if (!aberta) return
    api
      .sessoes()
      .then((l) => setTokens(l.filter((s) => s.tipo === 'token').length))
      .catch(() => setTokens(0))
  }, [aberta])
  const fecha = () => {
    setAberta(false)
    setAtual('')
    setNova('')
    setCodigo('')
    setApagarTokens(false)
  }
  const pronto = atual && nova.length >= 8 && (!doisFatores || codigo.length === 6)
  return (
    <section className="grupo-ajustes">
      <h3>Segurança</h3>
      <div className="lista-ajustes">
        <Linha titulo="Senha" texto="Trocar a senha fecha as suas outras sessões no navegador.">
          {!aberta && (
            <Botao
              pequeno
              tipo="secundario"
              onClick={() => {
                setMsg(null)
                setAberta(true)
              }}
            >
              Trocar
            </Botao>
          )}
        </Linha>
        {aberta && (
          <form
            className="linha-ajuste form-senha"
            onSubmit={async (e) => {
              e.preventDefault()
              setMsg(null)
              setEnviando(true)
              try {
                const r = await api.mudaSenha(atual, nova, {
                  ...(doisFatores ? { codigo } : {}),
                  ...(apagarTokens ? { apagarTokens: true } : {}),
                })
                setMsg({ papel: 'pronto', texto: senhaTrocada(r) })
                fecha()
                aoTrocar()
              } catch (x) {
                setMsg({ papel: 'erro', texto: mensagemDeErro(x) })
                espera.comeca(x)
                // código errado ou repetido: limpa e volta para o campo do código
                if (pedeCodigo(x)) {
                  setCodigo('')
                  refCodigo.current?.focus()
                }
              } finally {
                setEnviando(false)
              }
            }}
          >
            <input
              type="password"
              autoComplete="current-password"
              value={atual}
              onChange={(e) => setAtual(e.target.value)}
              placeholder="Senha atual"
              aria-label="Senha atual"
            />
            <input
              type="password"
              autoComplete="new-password"
              value={nova}
              onChange={(e) => setNova(e.target.value)}
              placeholder="Nova senha (8 ou mais)"
              aria-label="Nova senha"
              minLength={8}
            />
            {doisFatores && <CampoCodigo ref={refCodigo} valor={codigo} muda={setCodigo} />}
            {tokens > 0 && (
              <div className="aviso-tokens">
                <p className="aviso-tokens-texto">
                  <Icone nome="aviso" tamanho={14} />
                  {avisoTokens(tokens)}
                </p>
                {/* clicar no texto liga: o botão do interruptor é rotulável pelo <label> */}
                <label className="aviso-tokens-opcao">
                  <Interruptor rotulo={rotuloApagar(tokens)} ligado={apagarTokens} muda={setApagarTokens} />
                  <span aria-hidden="true">{rotuloApagar(tokens)}</span>
                </label>
              </div>
            )}
            <Botao pequeno tipo="principal" type="submit" disabled={!pronto || enviando || espera.resta > 0}>
              {espera.resta > 0 ? `Tente em ${relogio(espera.resta)}` : 'Salvar'}
            </Botao>
            <Botao pequeno tipo="fantasma" onClick={fecha}>
              Cancelar
            </Botao>
            <FimDaEspera livre={espera.livre} />
          </form>
        )}
      </div>
      {msg && (
        <p className={`papel-texto-${msg.papel} pequeno`} role={msg.papel === 'erro' ? 'alert' : 'status'}>
          {msg.texto}
        </p>
      )}
    </section>
  )
}

function DoisFatores() {
  const pessoa = useEstado((e) => e.conta?.pessoa)
  const [novo, setNovo] = useState<{ segredo: string; link: string } | null>(null)
  const [codigo, setCodigo] = useState('')
  const [senha, setSenha] = useState('')
  const [desligando, setDesligando] = useState(false)
  const [codigoOff, setCodigoOff] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const refCodigo = useRef<HTMLInputElement>(null)
  const espera = useEspera()
  if (!pessoa) return null
  const ligado = Boolean(pessoa.doisFatores)
  const fechaDesligar = () => {
    setDesligando(false)
    setSenha('')
    setCodigoOff('')
    setErro('')
  }
  return (
    <section className="grupo-ajustes">
      <div className="lista-ajustes">
        <Linha
          titulo="Verificação em duas etapas"
          texto={
            ligado
              ? 'Ligada: ao entrar, além da senha, você digita o código do app autenticador.'
              : 'Além da senha, um código do app autenticador (Google Authenticator, 1Password, Authy…).'
          }
        >
          {ligado
            ? !desligando && (
                <Botao pequeno tipo="fantasma" onClick={() => setDesligando(true)}>
                  Desligar
                </Botao>
              )
            : !novo && (
                <Botao
                  pequeno
                  tipo="secundario"
                  icone="escudo"
                  onClick={async () => {
                    setErro('')
                    setNovo(await api.iniciaDoisFatores())
                  }}
                >
                  Ligar
                </Botao>
              )}
        </Linha>
        {novo && !ligado && (
          <form
            className="linha-ajuste dois-fatores"
            onSubmit={async (e) => {
              e.preventDefault()
              setErro('')
              try {
                atualizaPessoa(await api.ligaDoisFatores(novo.segredo, codigo))
                setNovo(null)
                setCodigo('')
              } catch (x) {
                setErro(mensagemDeErro(x))
              }
            }}
          >
            <ol>
              <li>
                No app autenticador, adicione uma conta com esta chave:{' '}
                <code className="segredo-totp">{novo.segredo.replace(/(.{4})/g, '$1 ').trim()}</code>{' '}
                <a href={novo.link} className="link-botao pequeno">
                  abrir no app
                </a>
              </li>
              <li>Digite o código de 6 números que aparecer:</li>
            </ol>
            <span className="linha">
              <CampoCodigo valor={codigo} muda={setCodigo} />
              <Botao pequeno tipo="principal" type="submit" disabled={codigo.length !== 6}>
                Confirmar
              </Botao>
              <Botao pequeno tipo="fantasma" onClick={() => setNovo(null)}>
                Cancelar
              </Botao>
            </span>
          </form>
        )}
        {desligando && ligado && (
          <form
            className="linha-ajuste form-senha"
            onSubmit={async (e) => {
              e.preventDefault()
              setErro('')
              setEnviando(true)
              try {
                atualizaPessoa(await api.desligaDoisFatores(senha, codigoOff))
                fechaDesligar()
              } catch (x) {
                setErro(mensagemDeErro(x))
                espera.comeca(x)
                // código errado ou repetido: limpa e volta para o campo do código
                if (pedeCodigo(x)) {
                  setCodigoOff('')
                  refCodigo.current?.focus()
                }
              } finally {
                setEnviando(false)
              }
            }}
          >
            <input
              type="password"
              autoComplete="current-password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              placeholder="Sua senha, para confirmar"
              aria-label="Sua senha"
            />
            <CampoCodigo ref={refCodigo} valor={codigoOff} muda={setCodigoOff} />
            <Botao
              pequeno
              tipo="perigo"
              type="submit"
              disabled={!senha || codigoOff.length !== 6 || enviando || espera.resta > 0}
            >
              {espera.resta > 0 ? `Tente em ${relogio(espera.resta)}` : 'Desligar'}
            </Botao>
            <Botao pequeno tipo="fantasma" onClick={fechaDesligar}>
              Cancelar
            </Botao>
            <FimDaEspera livre={espera.livre} />
          </form>
        )}
      </div>
      {erro && (
        <p className="erro-texto pequeno" role="alert">
          {erro}
        </p>
      )}
    </section>
  )
}

function Sessoes() {
  const [lista, setLista] = useState<Sessao[] | null>(null)
  const [nomeToken, setNomeToken] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const [urlInsegura, setUrlInsegura] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const carrega = () =>
    api
      .sessoes()
      .then(setLista)
      .catch(() => setLista([]))
  // biome-ignore lint/correctness/useExhaustiveDependencies: carrega uma vez, ao abrir
  useEffect(() => {
    carrega()
  }, [])
  const navegadores = lista?.filter((s) => s.tipo === 'navegador') ?? []
  const tokens = lista?.filter((s) => s.tipo === 'token') ?? []
  const linha = (s: Sessao) => (
    <div key={s.id} className="linha-ajuste">
      <Icone nome={s.tipo === 'token' ? 'terminal' : 'computador'} tamanho={18} />
      <div className="item-textos">
        <span className="item-nome">
          {s.nome || (s.tipo === 'token' ? 'Token' : 'Navegador')}
          {s.atual && (
            <Etiqueta papel="pronto" icone="ok">
              esta
            </Etiqueta>
          )}
        </span>
        <span className="item-sub">
          {s.usadoEm ? `usado ${quando(s.usadoEm)}` : 'nunca usado'} · criado {quando(s.criadoEm)}
        </span>
      </div>
      {!s.atual && (
        <Botao
          pequeno
          tipo="fantasma"
          onClick={async () => {
            await api.fechaSessao(s.id)
            carrega()
          }}
        >
          {s.tipo === 'token' ? 'Apagar' : 'Sair dela'}
        </Botao>
      )}
    </div>
  )
  return (
    <>
      <section className="grupo-ajustes">
        <h3>Sessões abertas</h3>
        <div className="lista-ajustes">{navegadores.map(linha)}</div>
      </section>
      <section className="grupo-ajustes">
        <h3>Tokens para o CLI e scripts</h3>
        <p className="discreto pequeno">
          Use com <code>broto</code> ou em qualquer pedido: <code>Authorization: Bearer brt_…</code>. Cada
          token vale até você apagar.
        </p>
        <div className="lista-ajustes">
          {tokens.map(linha)}
          <form
            className="linha-ajuste"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!nomeToken.trim()) return
              const r = await api.criaToken(nomeToken.trim())
              setToken(r.token)
              setUrlInsegura(Boolean(r.urlInsegura))
              setNomeToken('')
              carrega()
            }}
          >
            <input
              value={nomeToken}
              onChange={(e) => setNomeToken(e.target.value)}
              placeholder="Nome do token (ex.: notebook)"
              aria-label="Nome do token"
              maxLength={80}
            />
            <Botao pequeno tipo="secundario" icone="mais" type="submit" disabled={!nomeToken.trim()}>
              Criar token
            </Botao>
          </form>
        </div>
        {token && (
          <output className="token-novo">
            <p>Copie agora: este token não aparece de novo.</p>
            {urlInsegura && (
              <div className="aviso-url">
                <strong>Este endereço não é seguro</strong>
                <span>
                  O token viaja sem criptografia por HTTP. Use HTTPS (funnel ou um domínio) antes de usar o
                  token fora desta rede.
                </span>
              </div>
            )}
            <code>{token}</code>
            <Botao
              pequeno
              tipo="secundario"
              icone={copiado ? 'ok' : 'copiar'}
              onClick={() => {
                navigator.clipboard?.writeText(token).then(() => {
                  setCopiado(true)
                  setTimeout(() => setCopiado(false), 1400)
                })
              }}
            >
              {copiado ? 'Copiado' : 'Copiar'}
            </Botao>
          </output>
        )}
      </section>
    </>
  )
}

// ---- notificações

const TIPOS_AVISO: [keyof Preferencias['notificacoes']['tipos'], string, string][] = [
  ['aprovacoes', 'Pedidos de aprovação', 'Um agente pede o seu ok.'],
  ['mencoes', 'Menções', 'Um agente escreve @seu nome.'],
  ['falhas', 'Problemas', 'Um trabalho não deu certo.'],
  ['entregas', 'Entregas', 'Um agente terminou um documento ou arquivo.'],
]

export function NotificacoesSecao() {
  const prefs = useEstado((e) => e.prefs)
  const [email, setEmail] = useState<boolean | null>(null)
  const ws = useEstado((e) => e.ws) as string
  const [permissao, setPermissao] = useState(
    typeof Notification === 'undefined' ? 'indisponivel' : Notification.permission,
  )
  useEffect(() => {
    api
      .pessoas(ws)
      .then((p) => setEmail(p.email))
      .catch(() => setEmail(false))
  }, [ws])
  if (!prefs) return null
  const n = prefs.notificacoes
  const mudaN = (f: (x: Preferencias['notificacoes']) => Preferencias['notificacoes']) =>
    mudaPrefs((p) => ({ ...p, notificacoes: f(p.notificacoes) }))
  return (
    <>
      <header className="ajustes-topo">
        <h2>Notificações</h2>
      </header>
      <section className="grupo-ajustes">
        <h3>Onde avisar</h3>
        <div className="lista-ajustes">
          <Linha
            titulo="No navegador"
            texto={
              permissao === 'denied'
                ? 'O navegador bloqueou os avisos deste site. Libere nas permissões do site.'
                : permissao === 'indisponivel'
                  ? 'Este navegador não mostra avisos.'
                  : 'Com o broto.chat aberto numa aba, mesmo em segundo plano.'
            }
          >
            <Interruptor
              rotulo="Avisos no navegador"
              ligado={n.navegador && permissao === 'granted'}
              muda={async (v) => {
                if (v && permissao !== 'granted' && typeof Notification !== 'undefined') {
                  const r = await Notification.requestPermission()
                  setPermissao(r)
                  if (r !== 'granted') return
                }
                mudaN((x) => ({ ...x, navegador: v }))
              }}
            />
          </Linha>
          <Linha
            titulo="Por e-mail"
            texto={
              email === false
                ? 'Este servidor ainda não tem e-mail configurado (SMTP_URL). Quem cuida dele liga.'
                : 'No e-mail da sua conta.'
            }
          >
            <Interruptor
              rotulo="Avisos por e-mail"
              ligado={n.email}
              muda={(v) => mudaN((x) => ({ ...x, email: v }))}
            />
          </Linha>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>O que avisar</h3>
        <div className="lista-ajustes">
          {TIPOS_AVISO.map(([k, t, d]) => (
            <Linha key={k} titulo={t} texto={d}>
              <Interruptor
                rotulo={t}
                ligado={n.tipos[k]}
                muda={(v) => mudaN((x) => ({ ...x, tipos: { ...x.tipos, [k]: v } }))}
              />
            </Linha>
          ))}
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>Silêncio</h3>
        <div className="lista-ajustes">
          <Linha titulo="Horário de silêncio" texto="Nada de aviso nesse horário (no fuso do workspace).">
            <Interruptor
              rotulo="Horário de silêncio"
              ligado={Boolean(n.silencio)}
              muda={(v) => mudaN((x) => ({ ...x, silencio: v ? { de: '22:00', ate: '08:00' } : null }))}
            />
          </Linha>
          {n.silencio && (
            <Linha titulo="De … até">
              <span className="linha">
                <HoraEscolha
                  rotulo="Começo do silêncio"
                  valor={n.silencio.de}
                  muda={(de) => mudaN((x) => ({ ...x, silencio: x.silencio ? { ...x.silencio, de } : null }))}
                />
                <span className="discreto">até</span>
                <HoraEscolha
                  rotulo="Fim do silêncio"
                  valor={n.silencio.ate}
                  muda={(ate) =>
                    mudaN((x) => ({ ...x, silencio: x.silencio ? { ...x.silencio, ate } : null }))
                  }
                />
              </span>
            </Linha>
          )}
        </div>
        <p className="discreto pequeno">
          Conversas silenciadas (no ⋯ de cada conversa) nunca avisam e não contam como não lidas.
        </p>
      </section>
    </>
  )
}

// ---- pessoas e convites

const CARGOS: Record<Cargo, string> = { dono: 'Dono', admin: 'Admin', membro: 'Membro' }

export function PessoasSecao() {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa)
  const [dados, setDados] = useState<{ membros: Membro[]; convites: Convite[]; email: boolean } | null>(null)
  const [email, setEmail] = useState('')
  const [cargo, setCargo] = useState<'membro' | 'admin'>('membro')
  const [link, setLink] = useState<{ link: string; enviado: boolean; email: string } | null>(null)
  const [erro, setErro] = useState('')
  const [tirar, setTirar] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [busca, setBusca] = useState('')
  const [visao, setVisao] = useState<Membro | null>(null)
  const carrega = () =>
    api
      .pessoas(ws)
      .then(setDados)
      .catch(() => {})
  // biome-ignore lint/correctness/useExhaustiveDependencies: carrega ao abrir
  useEffect(() => {
    carrega()
  }, [ws])
  if (!painel || !dados || !eu) return null
  const meuCargo = painel.cargo
  const pode = meuCargo !== 'membro'
  const convida = async (e: React.FormEvent) => {
    e.preventDefault()
    setErro('')
    try {
      const r = await api.convida(ws, email.trim(), cargo)
      setLink({ link: r.link, enviado: r.enviado, email: r.convite.email })
      setEmail('')
      carrega()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  return (
    <>
      <header className="ajustes-topo">
        <h2>Pessoas</h2>
      </header>
      {pode && (
        <section className="grupo-ajustes">
          <h3>Convidar</h3>
          <form className="linha convite-form" onSubmit={convida}>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@da-pessoa.com"
              aria-label="E-mail de quem convidar"
              required
            />
            <Escolha<'membro' | 'admin'>
              rotulo="Papel"
              valor={cargo}
              opcoes={[
                { valor: 'membro', rotulo: 'Membro', sub: 'Conversa e usa os agentes' },
                { valor: 'admin', rotulo: 'Admin', sub: 'Também muda ajustes, cofre e máquinas' },
              ]}
              muda={setCargo}
            />
            <Botao tipo="principal" pequeno icone="envelope" type="submit" disabled={!email.trim()}>
              Convidar
            </Botao>
          </form>
          {erro && <p className="erro-texto pequeno">{erro}</p>}
          {link && (
            <output className="token-novo">
              <p>
                {link.enviado
                  ? `Enviamos o convite para ${link.email}. O link também serve:`
                  : `Mande este link para ${link.email} (este servidor não envia e-mail):`}
              </p>
              <code>{link.link}</code>
              <Botao
                pequeno
                tipo="secundario"
                icone={copiado ? 'ok' : 'copiar'}
                onClick={() =>
                  navigator.clipboard?.writeText(link.link).then(() => {
                    setCopiado(true)
                    setTimeout(() => setCopiado(false), 1400)
                  })
                }
              >
                {copiado ? 'Copiado' : 'Copiar'}
              </Botao>
            </output>
          )}
          <p className="discreto pequeno">
            Membros conversam e usam os agentes. Admins também mudam ajustes, cofre e máquinas. Donos mudam
            papéis e apagam o workspace.
          </p>
        </section>
      )}
      <section className="grupo-ajustes">
        <h3>O que cada pessoa vê</h3>
        <p className="discreto pequeno">
          Em times grandes, cada um vê os setores de que faz parte. Donos, admins e quem tem “Ver todo o time”
          sempre veem tudo. Ver não é poder: o que cada um faz continua nos cargos.
        </p>
        <Segmentado
          rotulo="O que um membro vê por padrão"
          valor={painel.workspace.ajustes.visibilidade}
          muda={async (v) => {
            if (!painel.permissoes.includes('workspace.ajustes')) return
            setErro('')
            try {
              await api.ajusta(ws, { ajustes: { visibilidade: v } })
              await recarrega()
            } catch (x) {
              setErro((x as Error).message)
            }
          }}
          opcoes={ESCOPOS.map((e) => ({ valor: e.id, texto: e.nome }))}
        />
      </section>
      <section className="grupo-ajustes">
        <div className="linha">
          <h3>No time · {dados.membros.length}</h3>
          <span className="espaco" />
          {dados.membros.length > 6 && (
            <input
              type="search"
              className="busca-pessoas"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome ou e-mail"
              aria-label="Buscar pessoa"
            />
          )}
        </div>
        <div className="lista-ajustes">
          {dados.membros
            .filter(
              (m) =>
                !busca.trim() || `${m.nome} ${m.email}`.toLowerCase().includes(busca.trim().toLowerCase()),
            )
            .map((m) => {
              const souEu = m.id === eu.id
              return (
                <div key={m.id} className="linha-ajuste linha-pessoa">
                  <AvatarPessoa nome={m.nome} foto={souEu ? eu.foto : null} />
                  <div className="item-textos">
                    <span className="item-nome">
                      {m.nome} {souEu && <span className="discreto">(você)</span>}
                    </span>
                    <span className="item-sub">{m.email}</span>
                  </div>
                  <button
                    type="button"
                    className="visao-pessoa"
                    disabled={!painel.permissoes.includes('pessoas.gerenciar')}
                    title="O que esta pessoa vê"
                    onClick={() => setVisao(m)}
                  >
                    <Icone nome="olho" tamanho={13} />
                    {textoVisao(m, painel.workspace.ajustes.visibilidade, painel.setores)}
                  </button>
                  {meuCargo === 'dono' && !souEu ? (
                    <Escolha<Cargo>
                      rotulo={`Papel de ${m.nome}`}
                      tamanho="p"
                      valor={m.cargo}
                      opcoes={(Object.entries(CARGOS) as [Cargo, string][]).map(([k, v]) => ({
                        valor: k,
                        rotulo: v,
                      }))}
                      muda={async (v) => {
                        setErro('')
                        try {
                          await api.mudaCargo(ws, m.id, v)
                          carrega()
                        } catch (x) {
                          setErro((x as Error).message)
                        }
                      }}
                    />
                  ) : (
                    <Etiqueta papel={m.cargo === 'dono' ? 'ia' : 'neutro'}>{CARGOS[m.cargo]}</Etiqueta>
                  )}
                  {(souEu || (pode && m.cargo !== 'dono') || meuCargo === 'dono') && (
                    <button
                      type="button"
                      className={`botao-icone ${tirar === m.id ? 'perigo' : ''}`}
                      aria-label={
                        tirar === m.id ? 'Confirmar' : souEu ? 'Sair do time' : `Tirar ${m.nome} do time`
                      }
                      title={
                        tirar === m.id
                          ? 'Clique de novo para confirmar'
                          : souEu
                            ? 'Sair do time'
                            : 'Tirar do time'
                      }
                      onClick={async () => {
                        if (tirar !== m.id) {
                          setTirar(m.id)
                          setTimeout(() => setTirar((x) => (x === m.id ? null : x)), 3000)
                          return
                        }
                        setErro('')
                        try {
                          await api.tiraDoTime(ws, m.id)
                          if (souEu) {
                            fechaWorkspace()
                            vai('/', true)
                          } else carrega()
                        } catch (x) {
                          setErro((x as Error).message)
                        }
                      }}
                    >
                      <Icone nome={souEu ? 'sair' : 'x'} tamanho={15} />
                    </button>
                  )}
                </div>
              )
            })}
        </div>
      </section>
      {visao && (
        <VisaoPessoa
          membro={visao}
          fecha={() => {
            setVisao(null)
            carrega()
          }}
        />
      )}
      {pode && dados.convites.length > 0 && (
        <section className="grupo-ajustes">
          <h3>Convites abertos</h3>
          <div className="lista-ajustes">
            {dados.convites.map((c) => (
              <div key={c.id} className="linha-ajuste">
                <Icone nome="envelope" tamanho={18} />
                <div className="item-textos">
                  <span className="item-nome">{c.email}</span>
                  <span className="item-sub">
                    {CARGOS[c.cargo]} · convidado {quando(c.criadoEm)}
                  </span>
                </div>
                <Botao
                  pequeno
                  tipo="fantasma"
                  onClick={() =>
                    navigator.clipboard?.writeText(`${location.origin}/convite/${c.token}`).catch(() => {})
                  }
                >
                  Copiar link
                </Botao>
                <Botao
                  pequeno
                  tipo="fantasma"
                  onClick={async () => {
                    await api.cancelaConvite(ws, c.id)
                    carrega()
                  }}
                >
                  Cancelar
                </Botao>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

// ---- workspace: outro time, exportar, apagar

export function WorkspaceSecao() {
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  const [novo, setNovo] = useState(() => {
    try {
      return new URLSearchParams(location.search).get('novo') === '1'
    } catch {
      return false
    }
  })
  const [nome, setNome] = useState('')
  const [confirma, setConfirma] = useState('')
  const [apagando, setApagando] = useState(false)
  const [erro, setErro] = useState('')
  if (!painel || !conta) return null
  const ws = painel.workspace
  const dono = painel.cargo === 'dono'
  return (
    <>
      <header className="ajustes-topo">
        <h2>Workspace</h2>
      </header>
      {erro && <p className="erro-texto">{erro}</p>}
      <section className="grupo-ajustes">
        <h3>Seus workspaces</h3>
        <div className="lista-ajustes">
          {(conta.workspaces ?? []).map((w) => (
            <div key={w.id} className="linha-ajuste">
              <Icone nome="grade" tamanho={18} />
              <div className="item-textos">
                <span className="item-nome">{w.nome}</span>
                <span className="item-sub">{CARGOS[w.cargo]}</span>
              </div>
              {w.id === ws.id ? (
                <Etiqueta papel="pronto" icone="ok">
                  aberto
                </Etiqueta>
              ) : (
                <Botao pequeno tipo="secundario" onClick={() => vai(`/w/${w.id}`)}>
                  Abrir
                </Botao>
              )}
            </div>
          ))}
          {novo ? (
            <form
              className="linha-ajuste"
              onSubmit={async (e) => {
                e.preventDefault()
                setErro('')
                try {
                  const w = await api.criaWorkspace(nome.trim())
                  const c = await api.conta()
                  muda(() => ({ conta: c }))
                  vai(`/w/${w.id}`)
                } catch (x) {
                  setErro((x as Error).message)
                }
              }}
            >
              <input
                autoFocus
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Nome do novo time"
                aria-label="Nome do novo workspace"
                maxLength={80}
              />
              <Botao pequeno tipo="principal" type="submit" disabled={!nome.trim()}>
                Criar
              </Botao>
              <Botao pequeno tipo="fantasma" onClick={() => setNovo(false)}>
                Cancelar
              </Botao>
            </form>
          ) : (
            <button type="button" className="linha-ajuste linha-acao" onClick={() => setNovo(true)}>
              <Icone nome="mais" tamanho={18} /> Novo workspace
            </button>
          )}
        </div>
      </section>
      {painel.cargo !== 'membro' && (
        <section className="grupo-ajustes">
          <h3>Backup</h3>
          <div className="lista-ajustes">
            <Linha
              titulo="Exportar tudo"
              texto="Um arquivo JSON com agentes, conversas, tarefas, rotinas, wiki e auditoria. O cofre sai sem os valores."
            >
              <a className="botao botao-secundario botao-p" href={api.urlExportar(ws.id)} download>
                <Icone nome="download" tamanho={14} /> Baixar
              </a>
            </Linha>
          </div>
        </section>
      )}
      {dono && (
        <section className="grupo-ajustes zona-perigo">
          <h3>Zona de perigo</h3>
          <div className="lista-ajustes">
            <Linha
              titulo={`Apagar ${ws.nome}`}
              texto="Apaga agentes, conversas, arquivos e o cofre deste workspace. Não dá para desfazer."
            >
              {!apagando && (
                <Botao pequeno tipo="perigo" onClick={() => setApagando(true)}>
                  Apagar
                </Botao>
              )}
            </Linha>
            {apagando && (
              <form
                className="linha-ajuste form-senha"
                onSubmit={async (e) => {
                  e.preventDefault()
                  setErro('')
                  try {
                    await api.apagaWorkspace(ws.id, confirma)
                    fechaWorkspace()
                    const c = await api.conta()
                    muda(() => ({ conta: c }))
                    vai('/', true)
                  } catch (x) {
                    setErro((x as Error).message)
                  }
                }}
              >
                <input
                  value={confirma}
                  onChange={(e) => setConfirma(e.target.value)}
                  placeholder={`Digite ${ws.nome} para confirmar`}
                  aria-label="Nome do workspace para confirmar"
                />
                <Botao pequeno tipo="perigo" type="submit" disabled={confirma.trim() !== ws.nome}>
                  Apagar para sempre
                </Botao>
                <Botao pequeno tipo="fantasma" onClick={() => setApagando(false)}>
                  Cancelar
                </Botao>
              </form>
            )}
          </div>
        </section>
      )}
    </>
  )
}

const nomeEscopo = (e: Escopo) => ESCOPOS.find((x) => x.id === e)?.nome ?? e

function textoVisao(m: Membro, padrao: Escopo, setores: { id: string; nome: string }[]) {
  if (m.cargo !== 'membro') return 'Todo o time'
  const e = m.escopo ?? padrao
  const nomes = m.setores.map((id) => setores.find((s) => s.id === id)?.nome).filter(Boolean)
  if (e === 'setores') return nomes.length ? nomes.join(', ') : 'Os seus setores (nenhum ainda)'
  return `${nomeEscopo(e)}${m.escopo ? '' : ' (padrão)'}`
}

/** O que uma pessoa vê: escopo e setores de que faz parte. */
function VisaoPessoa({ membro: m, fecha }: { membro: Membro; fecha: () => void }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [escopo, setEscopo] = useState<Escopo | 'padrao'>(m.escopo ?? 'padrao')
  const [setores, setSetores] = useState<string[]>(m.setores)
  const [erro, setErro] = useState('')
  if (!painel) return null
  const salva = async () => {
    setErro('')
    try {
      await api.mudaVisao(ws, m.id, { escopo: escopo === 'padrao' ? null : escopo, setores })
      fecha()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const padrao = painel.workspace.ajustes.visibilidade
  return (
    <Modal
      titulo={`O que ${m.nome.split(' ')[0]} vê`}
      texto={m.cargo !== 'membro' ? 'Como admin ou dono, vê todo o time de qualquer jeito.' : undefined}
      fecha={fecha}
      largura="medio"
      rodape={
        <>
          <Botao tipo="fantasma" onClick={fecha}>
            Cancelar
          </Botao>
          <Botao tipo="principal" onClick={salva}>
            Salvar
          </Botao>
        </>
      }
    >
      <Escolha<Escopo | 'padrao'>
        rotulo="Escopo"
        cheia
        valor={escopo}
        muda={setEscopo}
        opcoes={[
          { valor: 'padrao', rotulo: `Padrão do workspace (${nomeEscopo(padrao).toLowerCase()})` },
          ...ESCOPOS.map((e) => ({ valor: e.id, rotulo: e.nome, sub: e.descricao })),
        ]}
      />
      <p className="secao-titulo">SETORES DE QUE FAZ PARTE</p>
      {painel.setores.length === 0 ? (
        <p className="discreto pequeno">Nenhum setor criado ainda.</p>
      ) : (
        <div className="filtros">
          {painel.setores.map((s) => {
            const tem = setores.includes(s.id)
            return (
              <button
                key={s.id}
                type="button"
                className={`pilula ${tem ? 'sel' : ''}`}
                aria-pressed={tem}
                onClick={() => setSetores(tem ? setores.filter((x) => x !== s.id) : [...setores, s.id])}
              >
                {tem && <Icone nome="ok" tamanho={12} />} {s.nome}
              </button>
            )
          })}
        </div>
      )}
      {erro && <p className="erro-texto">{erro}</p>}
    </Modal>
  )
}
