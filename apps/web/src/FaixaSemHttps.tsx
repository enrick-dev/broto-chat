import { useState } from 'react'
import { useEstado } from './store'

/** O comando que põe HTTPS no servidor (instalar.sh, README). */
export const COMANDO_HTTPS =
  'curl -fsSL https://raw.githubusercontent.com/enrick-dev/broto-chat/main/instalar.sh | sh -s -- --dominio seu.dominio.com'

/** #460: faixa fixa para o dono quando o servidor está em http fora da máquina. */
export function FaixaSemHttps() {
  const conta = useEstado((e) => e.conta)
  const painel = useEstado((e) => e.painel)
  const [copiado, setCopiado] = useState(false)
  const dono = (conta?.workspaces ?? []).find((w) => w.id === painel?.workspace.id)?.cargo === 'dono'
  if (!conta?.semHttps || !dono) return null
  return (
    <div className="faixa-https" role="alert">
      <div className="faixa-https-texto">
        <strong>Este servidor está sem HTTPS.</strong> Senhas passam abertas.
      </div>
      <div className="comando-maquina">
        <code>{COMANDO_HTTPS}</code>
        <button
          type="button"
          className="link-botao"
          onClick={() => {
            navigator.clipboard?.writeText(COMANDO_HTTPS).then(() => {
              setCopiado(true)
              setTimeout(() => setCopiado(false), 1400)
            })
          }}
        >
          {copiado ? 'Copiado' : 'Copiar'}
        </button>
      </div>
    </div>
  )
}
