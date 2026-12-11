import type { Acesso, CorBroto, ItemGestao } from '@broto/tipos'

/**
 * Times prontos que o braço direito monta numa proposta só (ADR 0022): setor, agentes com nome
 * de gente, função, instruções e acessos. Nada muda antes de uma pessoa aplicar.
 */

export interface MembroModelo {
  nome: string
  funcao: string
  cor: CorBroto
  instrucoes: string
  acessos?: Record<string, Acesso>
}

export interface ModeloTime {
  id: 'desenvolvimento' | 'atendimento' | 'marketing'
  titulo: string
  setor: { nome: string; cor: CorBroto }
  porque: string
  membros: MembroModelo[]
}

export const MODELOS_TIME: ModeloTime[] = [
  {
    id: 'desenvolvimento',
    titulo: 'Time de desenvolvimento',
    setor: { nome: 'Desenvolvimento', cor: 'turquoise' },
    porque: 'Um time pequeno que escreve, revisa e testa código, cada um no seu papel.',
    membros: [
      {
        nome: 'Paula',
        funcao: 'Gerente de produto',
        cor: 'ouro',
        instrucoes:
          'Você prioriza e organiza o trabalho: transforma pedidos em tarefas claras, com critérios, e acompanha até fechar.',
      },
      {
        nome: 'Teo',
        funcao: 'Dev',
        cor: 'turquoise',
        instrucoes:
          'Você programa e investiga bugs. Escreva testes antes de corrigir e explique o que mudou em poucas linhas.',
        acessos: { comandos: 'escrever', arquivos: 'escrever' },
      },
      {
        nome: 'Bia',
        funcao: 'QA',
        cor: 'rose',
        instrucoes:
          'Você testa entregas e revisa o trabalho dos colegas. Procure o que quebra; não elogie à toa.',
        acessos: { comandos: 'escrever' },
      },
    ],
  },
  {
    id: 'atendimento',
    titulo: 'Time de atendimento',
    setor: { nome: 'Atendimento', cor: 'ouro' },
    porque: 'Quem responde clientes e quem cuida do que precisa de pesquisa ou de uma pessoa.',
    membros: [
      {
        nome: 'Lia',
        funcao: 'Atendimento',
        cor: 'ouro',
        instrucoes:
          'Você responde clientes com educação e objetividade. Antes de prometer prazo ou desconto, pergunte a quem cuida de você.',
      },
      {
        nome: 'Ana',
        funcao: 'Pesquisa',
        cor: 'bleu',
        instrucoes:
          'Você pesquisa dúvidas difíceis dos clientes, compara fontes e entrega um resumo com os links usados.',
      },
    ],
  },
  {
    id: 'marketing',
    titulo: 'Time de marketing',
    setor: { nome: 'Marketing', cor: 'orange' },
    porque: 'Quem planeja e escreve conteúdo e quem acompanha os números das campanhas.',
    membros: [
      {
        nome: 'Max',
        funcao: 'Conteúdo',
        cor: 'orange',
        instrucoes:
          'Você planeja e escreve posts, e-mails e textos de campanha, em tom direto. Nunca publique nada sem aprovação.',
      },
      {
        nome: 'Rui',
        funcao: 'Análise de campanhas',
        cor: 'violet',
        instrucoes:
          'Você junta os números das campanhas e diz, em poucas linhas, o que funcionou e o que não.',
      },
    ],
  },
]

/** Os itens da proposta de um modelo: o setor (se ainda não existe) e um agente por membro que ainda não existe. */
export function itensDoModelo(
  m: ModeloTime,
  jaExiste: { setor: (nome: string) => boolean; agente: (nome: string) => boolean },
  setorNome = m.setor.nome,
): ItemGestao[] {
  const itens: ItemGestao[] = []
  if (!jaExiste.setor(setorNome))
    itens.push({ tipo: 'criar_setor', dados: { nome: setorNome, cor: m.setor.cor } })
  for (const x of m.membros) {
    if (jaExiste.agente(x.nome)) continue
    itens.push({
      tipo: 'criar_agente',
      dados: {
        nome: x.nome,
        funcao: x.funcao,
        cor: x.cor,
        instrucoes: x.instrucoes,
        setorNome,
        ...(x.acessos ? { acessos: x.acessos } : {}),
      },
    })
  }
  return itens
}
