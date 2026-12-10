import type { Maquina } from '@broto/tipos'
import { useState } from 'react'
import { quando } from '../../ui/base'
import { Icone } from '../../ui/Icone'

export const TIPOS: {
  tipo: Maquina['tipo']
  titulo: string
  texto: string
  icone: string
  emBreve?: boolean
}[] = [
  {
    tipo: 'servidor',
    titulo: 'Neste servidor',
    texto: 'Os agentes trabalham no mesmo computador ou VPS onde o broto.chat roda. Nada para instalar.',
    icone: 'computador',
  },
  {
    tipo: 'docker',
    titulo: 'Contêiner Docker',
    texto: 'Uma máquina isolada por contêiner, com tela e navegador. Precisa do Docker neste servidor.',
    icone: 'pilha',
  },
  {
    tipo: 'conectada',
    titulo: 'Conectar outra máquina',
    texto: 'Seu notebook, um servidor da empresa ou uma VPS: rode um comando lá e ela aparece aqui.',
    icone: 'tomada',
  },
  {
    tipo: 'nuvem',
    titulo: 'Na nuvem',
    texto: 'Uma VPS nova na sua conta da DigitalOcean ou da Hetzner, criada e ligada daqui.',
    icone: 'ia',
  },
]

export const NOME_TIPO: Record<Maquina['tipo'], string> = {
  servidor: 'neste servidor',
  docker: 'contêiner Docker',
  conectada: 'conectada',
  nuvem: 'nuvem',
}

/** Ponto e texto do estado de uma máquina. */
export function EstadoMaquina({ m }: { m: Maquina }) {
  const papel =
    m.estado === 'ligada'
      ? 'pronto'
      : m.estado === 'erro'
        ? 'erro'
        : m.estado === 'nova'
          ? 'atencao'
          : 'neutro'
  const texto =
    m.estado === 'ligada'
      ? 'ligada'
      : m.estado === 'nova'
        ? m.tipo === 'nuvem'
          ? 'criando a VPS (uns minutos)'
          : 'esperando ligar'
        : m.estado === 'erro'
          ? (m.erro ?? 'com erro')
          : `desligada${m.ultimoSinal ? ` ${quando(m.ultimoSinal)}` : ''}`
  return (
    <span className={`estado-maquina papel-texto-${papel}`}>
      <span className="ponto-selo" /> {texto}
    </span>
  )
}

/** O comando para ligar uma máquina, com copiar. */
export function Comando({ comando }: { comando: string }) {
  const [copiado, setCopiado] = useState(false)
  return (
    <div className="comando-maquina">
      <code>{comando}</code>
      <button
        type="button"
        className="botao-icone"
        aria-label="Copiar o comando"
        onClick={() =>
          navigator.clipboard?.writeText(comando).then(() => {
            setCopiado(true)
            setTimeout(() => setCopiado(false), 1400)
          })
        }
      >
        <Icone nome={copiado ? 'ok' : 'copiar'} tamanho={15} />
      </button>
    </div>
  )
}
