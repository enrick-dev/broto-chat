import { vai } from '../rota'
import { useEstado, usePode } from '../store'
import { Botao } from '../ui/base'
import { Icone } from '../ui/Icone'
import { DicaTitulo } from '../ui/Pagina'
import { Governanca } from './equipe/Governanca'
import { Lista } from './equipe/Lista'
import { Mapa } from './equipe/Mapa'
import { Organograma } from './equipe/Organograma'
import { Pedidos } from './equipe/Pedidos'
import { Setores } from './equipe/Setores'

const VISTAS: [string, string, string][] = [
  ['lista', 'Lista', 'menu'],
  ['organograma', 'Organograma', 'grade'],
  ['mapa', 'Mapa', 'hash'],
  ['pedidos', 'Pedidos', 'conversa'],
  ['setores', 'Setores', 'pilha'],
  ['governanca', 'Governança e uso', 'escudo'],
]

/**
 * A equipe: pessoas e agentes do workspace, em seis jeitos de ver. A lista para agir em vários
 * de uma vez; o organograma para a hierarquia; o mapa para onde cada um trabalha; os pedidos
 * para o que um agente pediu a outro; os setores
 * para quem cuida de cada área; a governança para quanto cada pessoa usa e os limites.
 */
export function Equipe({ vista, novoAgente }: { vista: string; novoAgente: () => void }) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const criaAgente = usePode('agentes.criar')
  if (!painel) return null
  const atual = VISTAS.some((v) => v[0] === vista) ? vista : 'lista'
  const n = (x: number, um: string, varios: string) => `${x} ${x === 1 ? um : varios}`
  return (
    <div className={`pagina pagina-equipe vista-${atual}`}>
      <header className="pagina-topo equipe-topo">
        <div>
          <h1>
            Equipe
            <DicaTitulo texto="Pessoas e agentes do time: quem cuida de quem, em que área e quanto cada um usa." />
          </h1>
          <p className="discreto">
            {n(painel.membros.length, 'pessoa', 'pessoas')} · {n(painel.agentes.length, 'agente', 'agentes')}
            {painel.setores.length ? ` · ${n(painel.setores.length, 'setor', 'setores')}` : ''}
            {painel.escopo !== 'tudo' && (
              <span className="escopo-aviso" title="Peça a quem cuida das pessoas para ver mais">
                {' '}
                · você vê {painel.escopo === 'setores' ? 'os seus setores' : 'só os seus agentes'}
              </span>
            )}
          </p>
        </div>
        {criaAgente && (
          <Botao tipo="principal" icone="mais" pequeno onClick={novoAgente}>
            Criar agente
          </Botao>
        )}
      </header>
      <nav className="vistas-equipe" aria-label="Visão da equipe">
        {VISTAS.map(([k, t, i]) => (
          <button
            key={k}
            type="button"
            className={atual === k ? 'sel' : ''}
            aria-current={atual === k ? 'page' : undefined}
            onClick={() => vai(`/w/${ws}/equipe/${k}`)}
          >
            <Icone nome={i} tamanho={14} />
            <span>{t}</span>
          </button>
        ))}
      </nav>
      {atual === 'lista' && <Lista novoAgente={novoAgente} />}
      {atual === 'organograma' && <Organograma />}
      {atual === 'mapa' && <Mapa />}
      {atual === 'pedidos' && <Pedidos />}
      {atual === 'setores' && <Setores />}
      {atual === 'governanca' && <Governanca />}
    </div>
  )
}
