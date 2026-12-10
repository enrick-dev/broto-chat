import type { Agente } from '@broto/tipos'

/** Primeiros pedidos sugeridos pela função do agente, como o "fluxo sugerido" do Grok Bot. */
export function sugestoesPara(a: Agente): string[] {
  const f = `${a.funcao} ${a.nome}`.toLowerCase()
  if (/dev|c[oó]dig|program/.test(f))
    return [
      'Rode os testes do projeto',
      'Liste os arquivos da sua pasta',
      'Escreva um plano técnico para a próxima tarefa',
    ]
  if (/pesquis/.test(f))
    return [
      'Pesquise os concorrentes e compare preços',
      'Escreva um resumo das fontes que você usou',
      'Lembre que eu prefiro links oficiais',
    ]
  if (/finan|custo/.test(f))
    return [
      'Escreva um relatório de custos da semana',
      'Crie uma tarefa para revisar as assinaturas',
      'Me lembre amanhã de pagar os fornecedores',
    ]
  if (/venda|comercial/.test(f))
    return [
      'Escreva uma proposta para um cliente novo',
      'Crie uma tarefa para ligar aos contatos parados',
      'Me lembre depois de cobrar o retorno',
    ]
  if (/qa|teste/.test(f))
    return [
      'Rode os testes e me diga o que falhou',
      'Crie uma tarefa para testar o celular',
      'Escreva um roteiro de testes da tela nova',
    ]
  if (/atendi|suporte/.test(f))
    return [
      'Escreva um modelo de resposta para reclamação',
      'Lembre que respondemos em até 2 horas',
      'Crie uma tarefa para revisar as perguntas frequentes',
    ]
  return ['O que há de novo?', 'Escreva um plano da semana', 'Me lembre amanhã de revisar as tarefas']
}
