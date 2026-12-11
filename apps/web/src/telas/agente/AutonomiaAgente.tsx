import { type Agente as Ag, nomeModo } from '@broto/tipos'
import { useEstado } from '../../store'
import { camadasDoAgente, Efeito, EscolheModo, heranca, Regras, Temporario } from '../../ui/Autonomia'
import { Salvar, useSalva } from './comum'

/** Autonomia do agente: o modo (ou herdar), liberar por um tempo, regras próprias e o efeito. */
export function AutonomiaAgente({ agente }: { agente: Ag }) {
  const painel = useEstado((e) => e.painel)
  const { salva, estado } = useSalva(agente)
  if (!painel) return null
  const ws = painel.workspace
  const setor = painel.setores.find((s) => s.id === agente.setorId) ?? null
  const cima = heranca(ws.ajustes.autonomia, setor)
  const pode = painel.permissoes.includes('autonomia.gerenciar')
  const pol = agente.autonomia
  const muda = (p: typeof pol) => salva({ autonomia: p })
  return (
    <section className="cartao coluna-larga">
      <div className="cartao-topo">
        <h2>Autonomia</h2>
        <Salvar {...estado} />
      </div>
      <p className="discreto pequeno">
        {pode
          ? `Quanto ${agente.nome} faz sozinho. O teto do workspace é ${nomeModo(ws.ajustes.autonomia.teto).toLowerCase()}.`
          : 'Só quem pode mudar a autonomia ajusta isto. Você vê como está.'}
      </p>
      <EscolheModo
        valor={pol.modo}
        herdado={{ modo: cima.modo, de: cima.de }}
        teto={ws.ajustes.autonomia.teto}
        desativado={!pode}
        muda={(m) => muda({ ...pol, modo: m })}
      />
      <Temporario politica={pol} teto={ws.ajustes.autonomia.teto} desativado={!pode} muda={muda} />
      <details className="detalhe-regras">
        <summary>
          Regras só de {agente.nome}
          {pol.regras.length > 0 && <span className="discreto"> · {pol.regras.length}</span>}
        </summary>
        <Regras politica={pol} herdadas={cima.regras} desativado={!pode} muda={muda} />
      </details>
      <p className="secao-titulo">EFEITO HOJE</p>
      <Efeito camadas={camadasDoAgente(agente, ws, painel.setores)} />
    </section>
  )
}
