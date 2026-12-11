import { useEffect, useState } from 'react'
import { api } from '../api'
import { pedeBilhete } from './EntrarNesteComputador'

type Info = Awaited<ReturnType<typeof api.infoServidor>>
type Estado = { tipo: 'carregando' } | { tipo: 'ok'; info: Info } | { tipo: 'fora' }

export function maquinaDe(noApp: boolean) {
  return noApp ? 'Este computador (app)' : 'Navegador'
}

export function PainelServidorVista({
  estado,
  endereco,
  noApp,
}: {
  estado: Estado
  endereco: string
  noApp: boolean
}) {
  const enderecoVisto = estado.tipo === 'ok' && estado.info.publico ? estado.info.publico : endereco
  const texto =
    estado.tipo === 'carregando' ? 'Verificando…' : estado.tipo === 'ok' ? 'Online' : 'Sem resposta'
  return (
    <dl className="painel-servidor" aria-label="Servidor e máquina">
      <dt>Servidor</dt>
      <dd>{estado.tipo === 'ok' ? `${estado.info.app} ${estado.info.versao}` : 'broto.chat'}</dd>
      <dt>Máquina</dt>
      <dd>{maquinaDe(noApp)}</dd>
      <dt>Estado</dt>
      <dd role="status" className={`estado${estado.tipo === 'ok' ? ' ok' : estado.tipo === 'fora' ? ' fora' : ''}`}>
        {texto}
      </dd>
      <dt>Endereço</dt>
      <dd className="endereco" title={enderecoVisto}>
        {enderecoVisto}
      </dd>
    </dl>
  )
}

/** Mostra, antes do login, com qual servidor e máquina a pessoa está falando (dados reais do /api/health). */
export function PainelServidor() {
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' })
  useEffect(() => {
    let vivo = true
    api
      .infoServidor()
      .then((info) => vivo && setEstado({ tipo: 'ok', info }))
      .catch(() => vivo && setEstado({ tipo: 'fora' }))
    return () => {
      vivo = false
    }
  }, [])
  return <PainelServidorVista estado={estado} endereco={location.host} noApp={!!pedeBilhete()} />
}
