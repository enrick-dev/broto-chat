import { useState } from 'react'
import type { Conta } from './api'
import { useEstado } from './store'

/** O comando que põe HTTPS no servidor (instalar.sh, README). */
export const COMANDO_HTTPS =
  'curl -fsSL https://raw.githubusercontent.com/enrick-dev/broto-chat/main/instalar.sh | sh -s -- --dominio seu.dominio.com'

/** Só o dono, e só quando o servidor avisa (http fora da máquina). */
export const mostraFaixaSemHttps = (conta: Conta | null | undefined, workspaceId: string | undefined) =>
  Boolean(conta?.semHttps) && (conta?.workspaces ?? []).find((w) => w.id === workspaceId)?.cargo === 'dono'

export function CorpoFaixaSemHttps({ copiado, copia }: { copiado: boolean; copia: () => void }) {
  return (
    <div className="faixa-https" role="status">
      <div className="faixa-https-texto">
        <strong>Este servidor está sem HTTPS.</strong> Senhas e conversas passam abertas na rede.
      </div>
      <div className="comando-maquina">
        <code>{COMANDO_HTTPS}</code>
        <button type="button" className="link-botao" onClick={copia}>
          {copiado ? 'Copiado' : 'Copiar'}
        </button>
      </div>
    </div>
  )
}

/** #460: faixa fixa para o dono quando o servidor está em http fora da máquina. */
export function FaixaSemHttps() {
  const conta = useEstado((e) => e.conta)
  const ws = useEstado((e) => e.painel?.workspace.id)
  const [copiado, setCopiado] = useState(false)
  if (!mostraFaixaSemHttps(conta, ws)) return null
  return (
    <CorpoFaixaSemHttps
      copiado={copiado}
      copia={() => {
        navigator.clipboard?.writeText(COMANDO_HTTPS).then(() => {
          setCopiado(true)
          setTimeout(() => setCopiado(false), 1400)
        })
      }}
    />
  )
}
