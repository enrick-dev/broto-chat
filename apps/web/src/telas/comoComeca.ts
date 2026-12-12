import type { Acesso } from '@broto/tipos'

/** O que cada grupo de acesso quer dizer, em frase curta, para o bloco "Como começa". */
const FRASES: Record<string, { ler?: string; escrever: string }> = {
  arquivos: { ler: 'Lê arquivos da pasta dele', escrever: 'Lê e escreve na pasta dele' },
  comandos: { ler: 'Lê no terminal', escrever: 'Usa o terminal na pasta dele' },
  web: { ler: 'Abre páginas da internet', escrever: 'Abre páginas e chama APIs' },
  tarefas: { ler: 'Vê as tarefas', escrever: 'Cria tarefas e marca retornos' },
  memoria: { ler: 'Lê a memória', escrever: 'Lembra preferências entre conversas' },
  computador: { ler: 'Vê a tela da máquina dele', escrever: 'Usa a tela e o navegador da máquina dele' },
  cofre: {
    ler: 'Vê os nomes das chaves do cofre, nunca os valores',
    escrever: 'Usa as chaves do cofre, sem ver os valores',
  },
  wiki: { ler: 'Lê a wiki do time', escrever: 'Lê e escreve na wiki do time' },
  conversas: { ler: 'Lê as conversas', escrever: 'Escreve em canais e chama colegas' },
  gestao: { ler: 'Vê o time e os ajustes', escrever: 'Cria e muda agentes e rotinas' },
}

export interface GrupoAcesso {
  id: string
  nome: string
  padrao: Acesso
}

export interface ComoComeca {
  jaPode: string[]
  aindaNao: string[]
}

/**
 * Os acessos com que um agente novo começa: o padrão de cada grupo, o que o ponto de partida
 * escolhido muda e, num agente importado, o que vem do arquivo. As listas saem daí, sem lista fixa.
 */
export function comoComeca(grupos: GrupoAcesso[], ajustes?: Record<string, Acesso> | undefined): ComoComeca {
  const jaPode: string[] = []
  const aindaNao: string[] = ['Seus apps e contas']
  for (const g of grupos) {
    const acesso = ajustes?.[g.id] ?? g.padrao
    const f = FRASES[g.id]
    if (acesso !== 'nenhum' && f) {
      jaPode.push(acesso === 'escrever' ? f.escrever : (f.ler ?? f.escrever))
    } else if (g.id === 'comandos') {
      aindaNao.push('Terminal')
    }
    if (g.id === 'cofre' && acesso !== 'escrever') aindaNao.push('Usar as chaves do cofre')
  }
  return { jaPode, aindaNao }
}
