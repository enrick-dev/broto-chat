import type { AjustesSso } from '@broto/tipos'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { recarrega, useEstado } from '../store'
import { Botao, Interruptor } from '../ui/base'
import { Escolha } from '../ui/Escolha'
import { Icone } from '../ui/Icone'
import { Linha } from './Conta'

/**
 * Entrar com o login da empresa (OIDC): Google Workspace, Microsoft Entra, Okta, Keycloak. Quem
 * é de um domínio da empresa entra pelo provedor; grupos do provedor viram cargos e setores.
 */
export function SsoSecao() {
  const painel = useEstado((e) => e.painel)
  const [info, setInfo] = useState<{ segredoGuardado: boolean; volta: string; entrar: string } | null>(null)
  const [rascunho, setRascunho] = useState<AjustesSso | null>(null)
  const [segredo, setSegredo] = useState('')
  const [dominio, setDominio] = useState('')
  const [teste, setTeste] = useState<{ ok: boolean; texto: string } | null>(null)
  const [erro, setErro] = useState('')
  const [salvo, setSalvo] = useState(false)
  const pode = painel?.permissoes.includes('workspace.ajustes') ?? false
  const ws = painel?.workspace.id ?? ''

  useEffect(() => {
    if (!pode || !ws) return
    api
      .sso(ws)
      .then(setInfo)
      .catch(() => {})
  }, [pode, ws])
  useEffect(() => {
    if (painel) setRascunho(painel.workspace.ajustes.sso)
  }, [painel])

  if (!painel || !rascunho) return null
  if (!pode)
    return (
      <section className="grupo-ajustes">
        <h3>Login da empresa</h3>
        <p className="discreto">
          {rascunho.ativo
            ? `Ligado para ${rascunho.dominios.join(', ')}.`
            : 'Desligado. Só quem cuida dos ajustes do workspace liga.'}
        </p>
      </section>
    )
  const s = rascunho
  const poe = (d: Partial<AjustesSso>) => {
    setSalvo(false)
    setRascunho({ ...s, ...d })
  }
  const pronto = Boolean(s.emissor && s.clienteId && s.dominios.length)
  const salva = async () => {
    setErro('')
    try {
      if (segredo) {
        const r = await api.ssoSegredo(ws, segredo)
        setInfo((i) => (i ? { ...i, segredoGuardado: r.segredoGuardado } : i))
        setSegredo('')
      }
      await api.ajusta(ws, { ajustes: { sso: s } })
      await recarrega()
      setSalvo(true)
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const testa = async () => {
    setTeste(null)
    try {
      const r = await api.ssoTesta(ws, s.emissor)
      setTeste(
        r.ok
          ? { ok: true, texto: `Emissor encontrado: ${r.emissor}` }
          : { ok: false, texto: r.erro ?? 'Falhou' },
      )
    } catch (x) {
      setTeste({ ok: false, texto: (x as Error).message })
    }
  }
  const poeDominio = () => {
    const d = dominio.trim().toLowerCase().replace(/^@/, '')
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) || s.dominios.includes(d)) return
    poe({ dominios: [...s.dominios, d] })
    setDominio('')
  }

  return (
    <>
      <section className="grupo-ajustes">
        <div className="linha">
          <h3>Login da empresa (SSO)</h3>
          <span className="espaco" />
          <Interruptor
            rotulo="SSO ligado"
            ligado={s.ativo}
            muda={(v) =>
              v && !pronto
                ? setErro('Preencha emissor, cliente e um domínio antes de ligar.')
                : poe({ ativo: v })
            }
          />
        </div>
        <p className="discreto pequeno">
          Funciona com qualquer provedor OIDC: Google Workspace, Microsoft Entra ID, Okta, Keycloak, Auth0.
        </p>
        <div className="lista-ajustes">
          <Linha
            titulo="Emissor (issuer)"
            texto="O endereço do provedor. O broto.chat lê a configuração dele sozinho."
          >
            <div className="linha sso-campo">
              <input
                value={s.emissor}
                onChange={(e) => poe({ emissor: e.target.value.trim() })}
                placeholder="https://login.microsoftonline.com/<tenant>/v2.0"
                aria-label="Emissor"
              />
              <Botao pequeno tipo="secundario" disabled={!s.emissor} onClick={testa}>
                Testar
              </Botao>
            </div>
            {teste && (
              <p className={`pequeno ${teste.ok ? 'papel-texto-pronto' : 'erro-texto'}`}>
                <Icone nome={teste.ok ? 'ok' : 'aviso'} tamanho={12} /> {teste.texto}
              </p>
            )}
          </Linha>
          <Linha titulo="ID do cliente" texto="O client ID do app que você criou no provedor.">
            <input
              value={s.clienteId}
              onChange={(e) => poe({ clienteId: e.target.value.trim() })}
              aria-label="ID do cliente"
            />
          </Linha>
          <Linha
            titulo="Segredo do cliente"
            texto={
              info?.segredoGuardado
                ? 'Guardado cifrado. Digite outro para trocar.'
                : 'Fica cifrado; ninguém vê depois.'
            }
          >
            <input
              type="password"
              autoComplete="off"
              value={segredo}
              onChange={(e) => {
                setSalvo(false)
                setSegredo(e.target.value)
              }}
              placeholder={info?.segredoGuardado ? '••••••••' : 'client secret'}
              aria-label="Segredo do cliente"
            />
          </Linha>
          {info && (
            <Linha titulo="Endereço de retorno" texto="Cadastre no provedor como redirect URI.">
              <code className="sso-url">{info.volta}</code>
            </Linha>
          )}
          <Linha titulo="Domínios da empresa" texto="Quem tem e-mail nesses domínios entra pelo provedor.">
            <div className="sso-dominios">
              {s.dominios.map((d) => (
                <span key={d} className="pilula">
                  @{d}
                  <button
                    type="button"
                    className="botao-icone"
                    aria-label={`Tirar ${d}`}
                    onClick={() => poe({ dominios: s.dominios.filter((x) => x !== d) })}
                  >
                    <Icone nome="x" tamanho={11} />
                  </button>
                </span>
              ))}
              <input
                value={dominio}
                onChange={(e) => setDominio(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    poeDominio()
                  }
                }}
                onBlur={poeDominio}
                placeholder="empresa.com.br"
                aria-label="Novo domínio"
              />
            </div>
          </Linha>
        </div>
      </section>

      <section className="grupo-ajustes">
        <h3>Quem entra</h3>
        <div className="lista-ajustes">
          <Linha
            titulo="Só pelo SSO"
            texto="Para esses domínios, a senha deixa de valer. Use depois de testar."
          >
            <Interruptor rotulo="Exigir SSO" ligado={s.exigir} muda={(v) => poe({ exigir: v })} />
          </Linha>
          <Linha
            titulo="Entrada automática"
            texto="Quem é da empresa e entra pela primeira vez vira membro sem convite."
          >
            <Interruptor
              rotulo="Entrada automática"
              ligado={s.provisionar}
              muda={(v) => poe({ provisionar: v })}
            />
          </Linha>
          <Linha titulo="Papel de quem chega" texto="Depois dá para mudar pessoa por pessoa.">
            <Escolha<'admin' | 'membro'>
              rotulo="Papel de quem chega"
              valor={s.cargoPadrao}
              muda={(v) => poe({ cargoPadrao: v })}
              opcoes={[
                { valor: 'membro', rotulo: 'Membro' },
                { valor: 'admin', rotulo: 'Admin' },
              ]}
            />
          </Linha>
        </div>
      </section>

      <section className="grupo-ajustes">
        <h3>Grupos do provedor</h3>
        <p className="discreto pequeno">
          Quem está num grupo (claim <code>groups</code> ou <code>roles</code>) ganha o cargo e entra no setor
          a cada login.
        </p>
        <ul className="sso-grupos">
          {s.grupos.map((g, i) => (
            <li key={`${g.grupo}-${i}`}>
              <input
                value={g.grupo}
                onChange={(e) =>
                  poe({ grupos: s.grupos.map((x, j) => (j === i ? { ...x, grupo: e.target.value } : x)) })
                }
                placeholder="nome ou id do grupo"
                aria-label="Grupo do provedor"
              />
              <Escolha
                rotulo="Cargo do time"
                tamanho="p"
                valor={g.cargoTimeId ?? ''}
                muda={(v) =>
                  poe({ grupos: s.grupos.map((x, j) => (j === i ? { ...x, cargoTimeId: v || null } : x)) })
                }
                opcoes={[
                  { valor: '', rotulo: 'Sem cargo' },
                  ...painel.cargosTime.map((c) => ({ valor: c.id, rotulo: c.nome })),
                ]}
              />
              <Escolha
                rotulo="Setor"
                tamanho="p"
                valor={g.setorId ?? ''}
                muda={(v) =>
                  poe({ grupos: s.grupos.map((x, j) => (j === i ? { ...x, setorId: v || null } : x)) })
                }
                opcoes={[
                  { valor: '', rotulo: 'Sem setor' },
                  ...painel.setores.map((x) => ({ valor: x.id, rotulo: x.nome })),
                ]}
              />
              <button
                type="button"
                className="botao-icone"
                aria-label="Tirar grupo"
                onClick={() => poe({ grupos: s.grupos.filter((_, j) => j !== i) })}
              >
                <Icone nome="x" tamanho={13} />
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="link-botao pequeno sso-mais"
          onClick={() => poe({ grupos: [...s.grupos, { grupo: '', cargoTimeId: null, setorId: null }] })}
        >
          <Icone nome="mais" tamanho={12} /> Ligar um grupo
        </button>
      </section>

      <div className="linha sso-rodape">
        {erro && <span className="erro-texto">{erro}</span>}
        {salvo && <span className="papel-texto-pronto pequeno">Salvo.</span>}
        <span className="espaco" />
        <Botao tipo="principal" onClick={salva} disabled={s.grupos.some((g) => !g.grupo.trim())}>
          Salvar
        </Botao>
      </div>
    </>
  )
}
