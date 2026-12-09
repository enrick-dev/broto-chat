import { useEstado } from '../store'
import { Vazio } from '../ui/base'
import { CartaoAprovacao } from '../ui/pecas'

/** Fila de aprovações (atalho do celular). */
export function Aprovar() {
  const aprovacoes = useEstado((e) => e.painel?.aprovacoes) ?? []
  return (
    <div className="pagina">
      <header className="pagina-topo">
        <h1>Para aprovar</h1>
      </header>
      {aprovacoes.length === 0 ? (
        <Vazio titulo="Tudo em dia" texto="Nenhum agente esperando o seu ok." estado="parado" />
      ) : (
        <div className="pilha">
          {aprovacoes.map((a) => (
            <CartaoAprovacao key={a.id} aprovacao={a} />
          ))}
        </div>
      )}
    </div>
  )
}
