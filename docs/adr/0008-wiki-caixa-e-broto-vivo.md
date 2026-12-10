# 0008. Wiki do time, caixa de entrada e o Broto com personalidade

- Status: aceito
- Data: 2026-12-09

## Contexto

A memória é por agente, então o que vale para o time todo (clientes, jeito de escrever, como
fazer deploy) ficava repetido em cada um ou em lugar nenhum. O que pedia a pessoa estava
espalhado: aprovações no Início, menções nos canais, falhas e entregas em telas diferentes. E o
Broto mostrava o estado do agente, mas não reagia a quem usa o produto.

## Decisão

- **Wiki** (`paginas`, migração 5): páginas em markdown por workspace, com endereço único
  (`slug`), autor e último editor (pessoa ou agente), fixadas no topo. `[[endereço]]` liga uma
  página a outra. Os agentes recebem no sistema só o índice (até 40 títulos) e leem o texto com
  `ler_wiki` (por endereço ou busca); `escrever_wiki` cria ou reescreve a página inteira. As duas
  ficam no grupo de acesso novo `wiki`, que vem com escrita liberada.
- **Caixa de entrada** (`caixas`, migração 6): montada na hora pela função pura `montaCaixa`
  (em `@broto/tipos`, a mesma no servidor e na demonstração) a partir de aprovações pendentes,
  tarefas em revisão, @menções nas conversas da pessoa, falhas, entregas e páginas que um agente
  mexeu nos últimos 14 dias. Por pessoa guarda só quando ela viu a caixa por último e as chaves
  arquivadas. O que pede ação não se arquiva: sai quando é resolvido.
- **Broto com personalidade** (`agentes.expressao`, migração 4): expressão de repouso escolhida
  entre dez do motor do mascote. As reações (aprovou, recusou, memória, entrega, tarefa feita)
  são só do front: o store reage aos avisos e chama `reage()` em todos os Brotos daquele agente.

## Consequências

A caixa não tem tabela de itens: nada para sincronizar nem limpar, ao custo de recalcular a cada
pedido (barato, com limites por consulta). Uma mensagem apagada some da caixa sozinha. A wiki
entra no sistema só como índice para não gastar contexto; um agente que precisa do texto faz uma
chamada a mais.
