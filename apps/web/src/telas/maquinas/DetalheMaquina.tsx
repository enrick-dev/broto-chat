import type { Evento, Maquina, OrdemRegistrada, RespostaSaude } from '@broto/tipos'
import { useEffect, useState } from 'react'
import { api } from '../../api'
import { useEstado } from '../../store'
import { Broto } from '../../ui/Broto'
import { Botao, quando } from '../../ui/base'
import { Icone } from '../../ui/Icone'

/** Barra de uso (carga, memória, disco) com o número ao lado. */
function Medidor({ rotulo, parte, texto }: { rotulo: string; parte: number; texto: string }) {
  const p = Math.max(0, Math.min(100, parte * 100))
  return (
    <div className="medidor">
      <span className="medidor-rotulo">{rotulo}</span>
      <span className={`barra-uso ${p >= 85 ? 'quase' : ''}`} aria-hidden="true">
        <span style={{ width: `${p}%` }} />
      </span>
      <span className="discreto pequeno medidor-texto">{texto}</span>
    </div>
  )
}

const duracaoLonga = (s: number) =>
  s >= 86_400
    ? `${Math.floor(s / 86_400)} d`
    : s >= 3600
      ? `${Math.floor(s / 3600)} h`
      : `${Math.floor(s / 60)} min`

/** Uma máquina aberta: saúde agora, o que os agentes fizeram nela, reiniciar e remover. */
export function DetalheMaquina({ maquina: m, pode }: { maquina: Maquina; pode: boolean }) {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [saude, setSaude] = useState<RespostaSaude | null>(null)
  const [registro, setRegistro] = useState<{ eventos: Evento[]; ordens: OrdemRegistrada[] } | null>(null)
  const [msg, setMsg] = useState('')
  const [remover, setRemover] = useState(false)
  const ligada = m.estado === 'ligada'
  useEffect(() => {
    let vivo = true
    const carrega = () => {
      if (ligada)
        api
          .saudeMaquina(ws, m.id)
          .then((x) => vivo && setSaude(x))
          .catch(() => {})
      api
        .registroMaquina(ws, m.id)
        .then((x) => vivo && setRegistro(x))
        .catch(() => {})
    }
    carrega()
    const t = setInterval(carrega, 5000)
    return () => {
      vivo = false
      clearInterval(t)
    }
  }, [ws, m.id, ligada])
  const nomeAgente = (id: string | null) => agentes.find((a) => a.id === id)
  return (
    <div className="maquina-detalhe">
      {ligada ? (
        saude ? (
          <div className="medidores">
            <Medidor rotulo="Processador" parte={saude.carga} texto={`${Math.round(saude.carga * 100)}%`} />
            <Medidor
              rotulo="Memória"
              parte={saude.memoriaUsadaMb / saude.memoriaMb}
              texto={`${(saude.memoriaUsadaMb / 1024).toFixed(1)} de ${(saude.memoriaMb / 1024).toFixed(0)} GB`}
            />
            {saude.disco && (
              <Medidor
                rotulo="Disco"
                parte={saude.disco.usadoGb / saude.disco.totalGb}
                texto={`${saude.disco.usadoGb.toFixed(0)} de ${saude.disco.totalGb.toFixed(0)} GB`}
              />
            )}
            <p className="discreto pequeno">
              Ligada há {duracaoLonga(saude.ligadaHa)} · {saude.telas}{' '}
              {saude.telas === 1 ? 'tela aberta' : 'telas abertas'}
            </p>
          </div>
        ) : (
          <p className="discreto pequeno">Lendo a saúde…</p>
        )
      ) : (
        <p className="discreto pequeno">Desligada: a saúde aparece quando ela ligar.</p>
      )}
      <p className="campo-rotulo">O que os agentes fizeram nela</p>
      {!registro ? (
        <p className="discreto pequeno">Carregando…</p>
      ) : registro.ordens.length === 0 ? (
        <p className="discreto pequeno">Nada desde que o servidor ligou.</p>
      ) : (
        <ul className="historico-rotina registro-maquina">
          {registro.ordens.slice(0, 25).map((o) => {
            const a = nomeAgente(o.agenteId)
            return (
              <li key={`${o.em}-${o.resumo}`}>
                {a ? (
                  <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={20} />
                ) : (
                  <Icone nome="computador" tamanho={14} />
                )}
                <span className="item-textos">
                  <span className="item-nome">{o.resumo}</span>
                  <span className={`item-sub ${o.ok ? '' : 'papel-texto-erro'}`}>
                    {a?.nome ?? 'Sistema'} · {quando(o.em)} ·{' '}
                    {o.ms < 1000 ? `${o.ms} ms` : `${(o.ms / 1000).toFixed(1)} s`}
                    {o.ok ? '' : ` · ${o.erro ?? 'falhou'}`}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {registro && registro.eventos.length > 0 && (
        <>
          <p className="campo-rotulo">Registro</p>
          <ul className="historico-rotina">
            {registro.eventos.slice(0, 10).map((e) => (
              <li key={e.id}>
                <Icone
                  nome={
                    e.tipo === 'maquina.desligou'
                      ? 'falhou'
                      : e.tipo === 'maquina.ligou'
                        ? 'feito'
                        : 'historico'
                  }
                  tamanho={14}
                />
                <span className="item-textos">
                  <span className="item-nome">{e.resumo}</span>
                  <span className="item-sub">{quando(e.criadoEm)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {msg && <p className="papel-texto-pronto pequeno">{msg}</p>}
      {pode && (
        <div className="linha">
          {ligada && (
            <Botao
              pequeno
              tipo="secundario"
              icone="reiniciar"
              onClick={async () => {
                setMsg('')
                await api.reiniciaMaquina(ws, m.id).catch(() => {})
                setMsg('Reiniciando: telas e navegadores fecham e a máquina volta em alguns segundos.')
              }}
            >
              Reiniciar
            </Botao>
          )}
          <span className="espaco" />
          <Botao
            pequeno
            tipo={remover ? 'perigo' : 'fantasma'}
            icone="lixo"
            onClick={() => {
              if (!remover) {
                setRemover(true)
                setTimeout(() => setRemover(false), 3000)
                return
              }
              api.apagaMaquina(ws, m.id)
            }}
          >
            {remover ? 'Clique de novo: os agentes ficam sem tela' : 'Remover'}
          </Botao>
        </div>
      )}
    </div>
  )
}
