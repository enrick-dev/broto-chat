import { statfsSync } from 'node:fs'
import { enderecoLocal } from '@broto/config'
import type { Banco } from '@broto/db'
import type { EstadoSaude, LinhaSaude, Maquina, SaudeServidor } from '@broto/tipos'

const DIA = 86_400_000
const GB = 1024 ** 3

export interface EstadoVersao {
  atual: string
  anterior: string | null
  /** a versão instalada agora é mais antiga que a anterior */
  voltou: boolean
  desde: number
}

export interface UltimaCopia {
  em: number
  destino: string
}

const partes = (v: string) =>
  v
    .split('-')[0]
    ?.split('.')
    .map((x) => Number.parseInt(x, 10) || 0) ?? []

/** -1, 0 ou 1: compara versões x.y.z. */
export const comparaVersao = (a: string, b: string): number => {
  const [pa, pb] = [partes(a), partes(b)]
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return d < 0 ? -1 : 1
  }
  return 0
}

/**
 * Anota a versão que subiu agora. Quando muda, guarda a anterior e se foi um retorno
 * (versão mais antiga que a de antes). Chamar no início do servidor.
 */
export function registraVersao(db: Banco, versao: string, agora = Date.now()): EstadoVersao {
  const antes = db.estadoServidor<EstadoVersao>('versao')
  if (antes && antes.valor.atual === versao) return antes.valor
  const novo: EstadoVersao = {
    atual: versao,
    anterior: antes?.valor.atual ?? null,
    voltou: antes ? comparaVersao(versao, antes.valor.atual) < 0 : false,
    desde: agora,
  }
  db.defineEstadoServidor('versao', novo, agora)
  return novo
}

export function registraCopia(db: Banco, destino: string, agora = Date.now()) {
  db.defineEstadoServidor('copia', { em: agora, destino } satisfies UltimaCopia, agora)
}

/** Espaço livre e total da pasta de dados, em bytes; null quando o sistema não diz. */
export function lerDisco(pasta: string): { livre: number; total: number } | null {
  try {
    const s = statfsSync(pasta)
    return { livre: s.bavail * s.bsize, total: s.blocks * s.bsize }
  } catch {
    return null
  }
}

const gb = (b: number) => `${(b / GB).toFixed(1).replace('.', ',')} GB`
const pior = (l: LinhaSaude[]): EstadoSaude =>
  l.some((x) => x.estado === 'problema')
    ? 'problema'
    : l.some((x) => x.estado === 'atencao')
      ? 'atencao'
      : 'ok'

export interface EntradaSaude {
  versao: string
  canal: string
  publicUrl: string
  versaoRegistrada: EstadoVersao | null
  copia: UltimaCopia | null
  disco: { livre: number; total: number } | null
  maquinas: Pick<Maquina, 'id' | 'nome' | 'estado' | 'sistema' | 'erro' | 'ultimoSinal'>[]
  agora: number
}

/** Monta as linhas da tela Servidor: cada uma com estado e a ação sugerida. */
export function montaSaude(e: EntradaSaude): SaudeServidor {
  const linhas: LinhaSaude[] = []

  linhas.push({
    id: 'versao',
    titulo: 'Versão',
    detalhe: `${e.versao}, canal ${e.canal === 'beta' ? 'beta' : 'estável'}`,
    estado: 'ok',
    acao: null,
  })

  const v = e.versaoRegistrada
  if (!v) {
    linhas.push({
      id: 'atualizacao',
      titulo: 'Última atualização',
      detalhe: 'Sem registro ainda',
      estado: 'ok',
      acao: null,
    })
  } else if (v.voltou) {
    linhas.push({
      id: 'atualizacao',
      titulo: 'Última atualização',
      detalhe: `Voltou para a ${v.atual}: a ${v.anterior} não subiu`,
      estado: 'problema',
      acao: { id: 'atualizar', rotulo: 'Atualizar' },
    })
  } else {
    linhas.push({
      id: 'atualizacao',
      titulo: 'Última atualização',
      detalhe: v.anterior ? `De ${v.anterior} para ${v.atual}` : `Instalado na ${v.atual}`,
      estado: 'ok',
      acao: null,
    })
  }

  const idade = e.copia ? e.agora - e.copia.em : null
  linhas.push(
    !e.copia || idade === null
      ? {
          id: 'copia',
          titulo: 'Última cópia',
          detalhe: 'Nenhuma cópia feita ainda',
          estado: 'atencao',
          acao: { id: 'copiar', rotulo: 'Fazer cópia agora' },
        }
      : {
          id: 'copia',
          titulo: 'Última cópia',
          detalhe: `${e.copia.destino}, há ${Math.max(0, Math.floor(idade / DIA))} dia(s)`,
          estado: idade > 7 * DIA ? 'problema' : idade > 3 * DIA ? 'atencao' : 'ok',
          acao: idade > 3 * DIA ? { id: 'copiar', rotulo: 'Fazer cópia agora' } : null,
        },
  )

  const seguro = e.publicUrl.startsWith('https://')
  const local = enderecoLocal(e.publicUrl)
  linhas.push({
    id: 'https',
    titulo: 'HTTPS',
    detalhe: seguro
      ? 'Ligado'
      : local
        ? 'Só neste computador, sem HTTPS'
        : 'Sem HTTPS. Senhas passam abertas',
    estado: seguro || local ? 'ok' : 'problema',
    acao: seguro || local ? null : { id: 'https', rotulo: 'Ligar HTTPS' },
  })

  if (e.disco) {
    const fracao = e.disco.total > 0 ? e.disco.livre / e.disco.total : 1
    const estado: EstadoSaude =
      fracao < 0.05 || e.disco.livre < 0.5 * GB ? 'problema' : fracao < 0.15 ? 'atencao' : 'ok'
    linhas.push({
      id: 'disco',
      titulo: 'Espaço em disco',
      detalhe: `${gb(e.disco.livre)} livres de ${gb(e.disco.total)}`,
      estado,
      acao: estado === 'ok' ? null : { id: 'liberar-disco', rotulo: 'Liberar espaço' },
    })
  } else {
    linhas.push({
      id: 'disco',
      titulo: 'Espaço em disco',
      detalhe: 'Não deu para medir',
      estado: 'atencao',
      acao: null,
    })
  }

  for (const m of e.maquinas) {
    const mv = m.sistema?.versao
    const defasada = !!mv && comparaVersao(mv, e.versao) !== 0
    const estado: EstadoSaude =
      m.estado === 'erro' ? 'problema' : m.estado !== 'ligada' || defasada ? 'atencao' : 'ok'
    linhas.push({
      id: `maquina:${m.id}`,
      titulo: m.nome,
      detalhe:
        m.estado === 'erro'
          ? `Com erro${m.erro ? `: ${m.erro}` : ''}`
          : m.estado !== 'ligada'
            ? 'Desligada'
            : `Ligada${mv ? `, versão ${mv}` : ''}${defasada ? ' (diferente do servidor)' : ''}`,
      estado,
      acao:
        estado === 'ok'
          ? null
          : { id: defasada ? 'atualizar' : 'ver-maquina', rotulo: defasada ? 'Atualizar' : 'Ver máquina' },
    })
  }

  return { geradoEm: e.agora, estado: pior(linhas), linhas }
}
