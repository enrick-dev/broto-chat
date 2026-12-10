import { linksDe, type PaginaWiki, type RegrasCerebro, secoesDe, tipoDe, tokensDe } from '@broto/tipos'
import { type MouseEvent, useState } from 'react'
import { api } from '../../api'
import { useEstado } from '../../store'
import { Botao, Etiqueta, quando } from '../../ui/base'
import { Icone } from '../../ui/Icone'
import { Texto } from '../../ui/Texto'
import { type Autor, Aviso, ChipTipo, fmt, tokens, type Vista, Voltar } from './comum'
import { Proposta } from './Editor'

export function Leitura({
  nota,
  notas,
  regras,
  autor,
  abre,
  edita,
}: {
  nota: PaginaWiki
  notas: PaginaWiki[]
  regras: RegrasCerebro
  autor: Autor
  abre: (p: PaginaWiki | Vista | null) => void
  edita: () => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [apagar, setApagar] = useState(false)
  const [erro, setErro] = useState('')
  const tipo = tipoDe(regras, nota.tipo)
  const editor = autor(nota.editorTipo, nota.editorId)
  const setor = painel?.setores.find((s) => s.id === nota.setorId)
  const saem = linksDe(nota.corpo)
  const mencionam = notas.filter((p) => p.id !== nota.id && linksDe(p.corpo).includes(nota.slug))
  const secoes = secoesDe(nota.corpo).filter((s) => s.titulo !== 'Abertura')
  const faltam = tipo.secoes.filter(
    (s) => !secoes.some((x) => x.titulo.toLowerCase() === s.titulo.toLowerCase()),
  )
  const diasDesde = Math.floor((Date.now() - nota.revisadaEm) / 86_400_000)
  const vencida = nota.estado === 'ativa' && tipo.revisarDias !== null && diasDesde > tipo.revisarDias
  const age = async (f: () => Promise<unknown>) => {
    setErro('')
    try {
      await f()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const clique = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a[data-wiki]')
    if (!a) return
    e.preventDefault()
    const alvo = notas.find((p) => p.slug === a.getAttribute('data-wiki'))
    if (alvo) abre(alvo)
  }
  return (
    <>
      <header className="wiki-topo">
        <Voltar abre={abre} />
        <div className="linha">
          <ChipTipo tipo={tipo} />
          {setor && <span className="pilula pequena">{setor.nome}</span>}
          {nota.estado === 'arquivada' && <Etiqueta papel="neutro">arquivada</Etiqueta>}
        </div>
        <div className="linha">
          <h2>{nota.titulo}</h2>
          <span className="espaco" />
          <button
            type="button"
            className={`botao-icone ${nota.fixada ? 'ativo' : ''}`}
            aria-pressed={nota.fixada}
            aria-label={nota.fixada ? 'Desafixar' : 'Fixar: os agentes sempre veem o resumo'}
            title={nota.fixada ? 'Desafixar' : 'Fixar: os agentes sempre veem o resumo'}
            onClick={() => age(() => api.mudaPagina(ws, nota.id, { fixada: !nota.fixada }))}
          >
            <Icone nome="fixar" tamanho={15} />
          </button>
          <Botao pequeno tipo="secundario" icone="lapis" onClick={edita}>
            Editar
          </Botao>
        </div>
        {nota.resumo ? (
          <p className="cerebro-resumo">{nota.resumo}</p>
        ) : (
          <p className="cerebro-resumo falta">Sem resumo: no índice dos agentes aparece só o endereço.</p>
        )}
        <p className="discreto pequeno cerebro-meta">
          <code>{nota.slug}</code>
          <span>
            editada por {editor?.nome ?? '?'} {quando(nota.atualizadoEm)}
          </span>
          <span title="Quanto custa um agente ler esta nota inteira">{tokens(tokensDe(nota.corpo))}</span>
          {nota.tags.map((t) => (
            <span key={t} className="cerebro-tag">
              #{t}
            </span>
          ))}
        </p>
      </header>

      {nota.estado === 'sugerida' && (
        <Aviso icone="ia" papel="ia">
          <span>
            <b>{autor(nota.autorTipo, nota.autorId)?.nome ?? 'Um agente'}</b> sugeriu esta nota. Ela só entra
            no cérebro quando alguém aceitar.
          </span>
          <Botao pequeno tipo="principal" onClick={() => age(() => api.revisaNota(ws, nota.id, 'aceitar'))}>
            Aceitar
          </Botao>
          <Botao
            pequeno
            tipo="fantasma"
            onClick={() =>
              age(async () => {
                await api.revisaNota(ws, nota.id, 'descartar')
                abre('_revisar')
              })
            }
          >
            Descartar
          </Botao>
        </Aviso>
      )}
      {nota.proposta && <Proposta nota={nota} autor={autor} age={age} />}
      {vencida && (
        <Aviso icone="relogio" papel="atencao">
          <span>
            Revisada há {diasDesde} dias ({tipo.nome.toLowerCase()} vence a cada {tipo.revisarDias}). Ainda
            vale?
          </span>
          <Botao pequeno tipo="secundario" onClick={() => age(() => api.confirmaNota(ws, nota.id))}>
            Ainda vale
          </Botao>
          <Botao pequeno tipo="fantasma" onClick={edita}>
            Atualizar
          </Botao>
        </Aviso>
      )}
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}

      {(secoes.length > 1 || faltam.length > 0) && (
        <p className="cerebro-secoes pequeno discreto">
          {secoes.map((s) => (
            <span key={s.titulo}>
              {s.titulo} <small>{fmt.format(tokensDe(s.texto))}</small>
            </span>
          ))}
          {faltam.length > 0 && (
            <span className="falta">faltam: {faltam.map((f) => f.titulo).join(', ')}</span>
          )}
        </p>
      )}

      {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: só delega o clique dos links [[...]] */}
      <div className="wiki-corpo" onClick={clique}>
        {nota.corpo.trim() ? (
          <Texto
            texto={nota.corpo.replace(/^\s*#\s+(.+)\n+/, (l, t: string) =>
              t.trim() === nota.titulo ? '' : l,
            )}
          />
        ) : (
          <p className="discreto">Nota em branco. Clique em Editar para escrever.</p>
        )}
      </div>

      {(saem.length > 0 || mencionam.length > 0) && (
        <footer className="wiki-mencoes cerebro-ligacoes">
          {saem.length > 0 && (
            <div>
              <p className="secao-titulo">LIGA PARA</p>
              <div className="filtros">
                {saem.map((s) => {
                  const alvo = notas.find((p) => p.slug === s)
                  return alvo ? (
                    <button key={s} type="button" className="pilula" onClick={() => abre(alvo)}>
                      {alvo.titulo}
                    </button>
                  ) : (
                    <span key={s} className="pilula quebrada" title="Nenhuma nota com este endereço">
                      {s}
                    </span>
                  )
                })}
              </div>
            </div>
          )}
          {mencionam.length > 0 && (
            <div>
              <p className="secao-titulo">CITADA EM</p>
              <div className="filtros">
                {mencionam.map((p) => (
                  <button key={p.id} type="button" className="pilula" onClick={() => abre(p)}>
                    {p.titulo}
                  </button>
                ))}
              </div>
            </div>
          )}
        </footer>
      )}
      <div className="linha wiki-rodape">
        {apagar ? (
          <>
            <span className="papel-texto-erro">Apagar "{nota.titulo}" para todo o time?</span>
            <Botao
              pequeno
              tipo="perigo"
              onClick={() =>
                age(async () => {
                  await api.apagaPagina(ws, nota.id)
                  abre(null)
                })
              }
            >
              Apagar
            </Botao>
            <Botao pequeno tipo="fantasma" onClick={() => setApagar(false)}>
              Cancelar
            </Botao>
          </>
        ) : (
          <>
            <button
              type="button"
              className="link-botao pequeno discreto"
              onClick={() =>
                age(() =>
                  api.mudaPagina(ws, nota.id, {
                    estado: nota.estado === 'arquivada' ? 'ativa' : 'arquivada',
                  }),
                )
              }
            >
              <Icone nome="pasta" tamanho={13} />{' '}
              {nota.estado === 'arquivada' ? 'Trazer de volta' : 'Arquivar'}
            </button>
            <button type="button" className="link-botao pequeno discreto" onClick={() => setApagar(true)}>
              <Icone nome="lixo" tamanho={13} /> Apagar
            </button>
          </>
        )}
      </div>
    </>
  )
}
