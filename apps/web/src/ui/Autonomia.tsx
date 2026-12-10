import {
  type Acao,
  type Agente,
  CATEGORIAS,
  type CamadasAutonomia,
  type CategoriaAcao,
  type DecisaoAcao,
  decide,
  MODOS,
  type ModoAutonomia,
  modoDa,
  nomeModo,
  ordemModo,
  type PoliticaAutonomia,
  type PoliticaWorkspace,
  type Setor,
  type Workspace,
} from '@broto/tipos'
import { Icone } from './Icone'

/**
 * Peças da autonomia: escolher o modo, as regras por categoria, liberar por um tempo e ver o
 * efeito (o que o agente faz sozinho, o que pede, o que nunca faz). Workspace, setor e agente
 * usam as mesmas peças; só muda se a camada pode "herdar".
 */

/** Uma ação típica de cada categoria, para mostrar o efeito das regras. */
const EXEMPLO: Record<CategoriaAcao, Pick<Acao, 'risco' | 'nivel'> & { texto: string }> = {
  dinheiro: { risco: 'alto', nivel: 'escrever', texto: 'Fazer um reembolso' },
  mensagens: { risco: 'medio', nivel: 'escrever', texto: 'Mandar um e-mail a um cliente' },
  apagar: { risco: 'alto', nivel: 'escrever', texto: 'Apagar um registro num app' },
  segredos: { risco: 'medio', nivel: 'escrever', texto: 'Usar uma senha do cofre' },
  comandos: { risco: 'alto', nivel: 'escrever', texto: 'Rodar um comando' },
  computador: { risco: 'medio', nivel: 'escrever', texto: 'Preencher um formulário' },
  internet: { risco: 'baixo', nivel: 'ler', texto: 'Ler uma página' },
  apps: { risco: 'medio', nivel: 'escrever', texto: 'Criar um card num app' },
  agentes: { risco: 'baixo', nivel: 'escrever', texto: 'Pedir algo a outro agente' },
  arquivos: { risco: 'baixo', nivel: 'escrever', texto: 'Escrever um arquivo' },
  tarefas: { risco: 'baixo', nivel: 'escrever', texto: 'Criar uma tarefa' },
  conhecimento: { risco: 'baixo', nivel: 'escrever', texto: 'Registrar no cérebro' },
  gestao: { risco: 'alto', nivel: 'escrever', texto: 'Mudar as instruções de outro agente' },
}

export const camadasDoAgente = (a: Agente, ws: Workspace, setores: Setor[]): CamadasAutonomia => {
  const s = setores.find((x) => x.id === a.setorId)
  return {
    workspace: ws.ajustes.autonomia,
    setor: s ? { nome: s.nome, politica: s.autonomia } : null,
    agente: { nome: a.nome, politica: a.autonomia, sempreAprovado: a.sempreAprovado },
  }
}

export const decideCategoria = (c: CategoriaAcao, camadas: CamadasAutonomia) =>
  decide({ ferramenta: `exemplo:${c}`, categoria: c, ...EXEMPLO[c] }, camadas)

const ROTULO: Record<DecisaoAcao, string> = {
  permitir: 'faz sozinho',
  perguntar: 'pede ok',
  negar: 'nunca faz',
}
const ICONE: Record<DecisaoAcao, string> = { permitir: 'ok', perguntar: 'cadeado', negar: 'x' }

/** O efeito das camadas: uma linha por categoria. */
export function Efeito({ camadas, compacto }: { camadas: CamadasAutonomia; compacto?: boolean }) {
  const linhas = CATEGORIAS.map((c) => ({ c, v: decideCategoria(c.id, camadas) }))
  const conta = (d: DecisaoAcao) => linhas.filter((l) => l.v.decisao === d).length
  return (
    <div className={`efeito ${compacto ? 'compacto' : ''}`}>
      <p className="efeito-placar">
        <span className="ef-permitir">{conta('permitir')} sozinho</span>
        <span className="ef-perguntar">{conta('perguntar')} com ok</span>
        {conta('negar') > 0 && <span className="ef-negar">{conta('negar')} nunca</span>}
      </p>
      <ul>
        {linhas.map(({ c, v }) => (
          <li key={c.id} title={v.motivo}>
            <span className={`ef-${v.decisao}`}>
              <Icone nome={ICONE[v.decisao]} tamanho={12} />
            </span>
            <span className="efeito-nome">{compacto ? c.nome : EXEMPLO[c.id].texto}</span>
            <span className="espaco" />
            <span className={`efeito-decisao ef-${v.decisao}`}>{ROTULO[v.decisao]}</span>
            {!compacto && <span className="efeito-motivo">{v.motivo}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Os quatro modos como cartões; o que passa do teto fica travado. */
export function EscolheModo({
  valor,
  muda,
  herdado,
  teto,
  desativado,
}: {
  valor: ModoAutonomia | null
  muda: (m: ModoAutonomia | null) => void
  /** o modo que vem de cima (só para setor e agente) */
  herdado?: { modo: ModoAutonomia; de: string } | null
  teto?: ModoAutonomia
  desativado?: boolean
}) {
  return (
    <fieldset className="modos" aria-label="Modo de autonomia">
      {herdado !== undefined && (
        <button
          type="button"
          aria-pressed={valor === null}
          className={`modo ${valor === null ? 'sel' : ''}`}
          disabled={desativado}
          onClick={() => muda(null)}
        >
          <span className="modo-nome">Herdar</span>
          <span className="modo-sub">
            {herdado ? `${nomeModo(herdado.modo)}, ${herdado.de}` : 'do workspace'}
          </span>
        </button>
      )}
      {MODOS.map((m) => {
        const acima = teto !== undefined && ordemModo(m.id) > ordemModo(teto)
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={valor === m.id}
            className={`modo modo-${m.id} ${valor === m.id ? 'sel' : ''}`}
            disabled={desativado || acima}
            title={acima ? 'Acima do teto que o workspace permite' : m.descricao}
            onClick={() => muda(m.id)}
          >
            <span className="modo-barras" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <i key={i} className={i <= ordemModo(m.id) ? 'cheia' : ''} />
              ))}
            </span>
            <span className="modo-nome">{m.nome}</span>
            <span className="modo-sub">{acima ? 'acima do teto' : m.curto}</span>
          </button>
        )
      })}
    </fieldset>
  )
}

/** Regras por categoria: herdar (padrão), sozinho, pedir ok ou nunca. */
export function Regras({
  politica,
  muda,
  herdadas,
  desativado,
}: {
  politica: PoliticaAutonomia
  muda: (p: PoliticaAutonomia) => void
  /** regras das camadas de cima, para mostrar de onde vem o que já vale */
  herdadas?: { alvo: string; decisao: DecisaoAcao; de: string }[]
  desativado?: boolean
}) {
  const valor = (c: CategoriaAcao) => politica.regras.find((r) => r.alvo === `cat:${c}`)?.decisao ?? ''
  const poe = (c: CategoriaAcao, d: DecisaoAcao | '') =>
    muda({
      ...politica,
      regras: [
        ...politica.regras.filter((r) => r.alvo !== `cat:${c}`),
        ...(d ? [{ alvo: `cat:${c}` as const, decisao: d }] : []),
      ],
    })
  const ferramentas = politica.regras.filter((r) => r.alvo.startsWith('ferramenta:'))
  return (
    <div className="regras-auto">
      <ul>
        {CATEGORIAS.map((c) => {
          const v = valor(c.id)
          const cima = herdadas?.find((h) => h.alvo === `cat:${c.id}`)
          return (
            <li key={c.id}>
              <span className="regra-textos">
                <span className="regra-nome">
                  {c.nome}
                  {c.sensivel && <span className="regra-sensivel">sensível</span>}
                </span>
                <span className="regra-desc">
                  {c.descricao}
                  {cima && (
                    <span className={`regra-cima ef-${cima.decisao}`}>
                      {' '}
                      · {cima.de}: {ROTULO[cima.decisao]}
                    </span>
                  )}
                </span>
              </span>
              <fieldset
                className="segmentado regra-seg"
                aria-label={`Regra para ${c.nome}`}
                disabled={desativado}
              >
                {(
                  [
                    ['', 'Pelo modo'],
                    ['permitir', 'Sozinho'],
                    ['perguntar', 'Pede ok'],
                    ['negar', 'Nunca'],
                  ] as const
                ).map(([d, t]) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={v === d}
                    className={`${v === d ? 'sel' : ''} ${d ? `seg-${d}` : ''}`}
                    onClick={() => poe(c.id, d)}
                  >
                    {t}
                  </button>
                ))}
              </fieldset>
            </li>
          )
        })}
      </ul>
      {ferramentas.length > 0 && (
        <div className="regras-ferramentas">
          <p className="secao-titulo">FERRAMENTAS ESPECÍFICAS</p>
          {ferramentas.map((r) => (
            <span key={r.alvo} className={`pilula ef-${r.decisao}`}>
              <code>{r.alvo.slice('ferramenta:'.length)}</code> {ROTULO[r.decisao]}
              {!desativado && (
                <button
                  type="button"
                  className="botao-icone"
                  aria-label="Tirar regra"
                  onClick={() =>
                    muda({ ...politica, regras: politica.regras.filter((x) => x.alvo !== r.alvo) })
                  }
                >
                  <Icone nome="x" tamanho={12} />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

/** Liberar por um tempo: autônomo por 1 hora, até o fim do dia, ou voltar ao normal. */
export function Temporario({
  politica,
  muda,
  teto,
  desativado,
}: {
  politica: PoliticaAutonomia
  muda: (p: PoliticaAutonomia) => void
  teto?: ModoAutonomia
  desativado?: boolean
}) {
  const agora = Date.now()
  const ativo = politica.temporario && politica.temporario.ate > agora ? politica.temporario : null
  const fimDoDia = new Date()
  fimDoDia.setHours(23, 59, 0, 0)
  const modo: ModoAutonomia = teto && ordemModo(teto) < ordemModo('autonomo') ? teto : 'autonomo'
  const poe = (ate: number) => muda({ ...politica, temporario: { modo, ate } })
  return (
    <div className="temporario">
      {ativo ? (
        <>
          <span className="pilula ef-permitir">
            <Icone nome="relogio" tamanho={12} /> {nomeModo(ativo.modo)} até{' '}
            {new Date(ativo.ate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          </span>
          <button
            type="button"
            className="link-botao pequeno"
            disabled={desativado}
            onClick={() => muda({ ...politica, temporario: null })}
          >
            Voltar ao normal agora
          </button>
        </>
      ) : (
        <>
          <span className="discreto pequeno">Liberar por um tempo ({nomeModo(modo).toLowerCase()}):</span>
          <button
            type="button"
            className="pilula"
            disabled={desativado}
            onClick={() => poe(agora + 3_600_000)}
          >
            1 hora
          </button>
          <button
            type="button"
            className="pilula"
            disabled={desativado}
            onClick={() => poe(agora + 4 * 3_600_000)}
          >
            4 horas
          </button>
          <button
            type="button"
            className="pilula"
            disabled={desativado}
            onClick={() => poe(fimDoDia.getTime())}
          >
            Até o fim do dia
          </button>
        </>
      )}
    </div>
  )
}

/** O que vem de cima para um setor (o workspace) ou para um agente (setor, senão workspace). */
export function heranca(ws: PoliticaWorkspace, setor?: Setor | null) {
  const doSetor = setor ? modoDa(setor.autonomia) : null
  const modo = doSetor ?? modoDa(ws) ?? 'arriscado'
  const de = doSetor ? `do setor ${setor?.nome}` : 'do workspace'
  const regras = [
    ...ws.regras.map((r) => ({ ...r, de: 'Workspace' })),
    ...(setor?.autonomia.regras ?? []).map((r) => ({ ...r, de: `Setor ${setor?.nome}` })),
  ]
  return { modo, de, regras }
}
