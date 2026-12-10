# 0015. Pedidos entre agentes com ciclo de vida, resiliência e memória de conversa

- Status: aceito
- Data: 2026-12-10

## Contexto

`chamar_agente` criava uma execução para o outro agente e esquecia. Quem pediu não recebia a
resposta e não sabia se o outro tinha falhado. Nada impedia um agente de pedir a quem já
esperava por ele. Uma queda de rede ou um limite de uso derrubava o trabalho na hora. Depois de
reiniciar o servidor, a ferramenta que estava no meio aparecia como "recusada pela pessoa". A
memória de uma conversa eram as últimas 15 mensagens, cortadas.

Olhamos o protocolo A2A (uma tarefa com estados: enviada, trabalhando, precisa de informação,
concluída, falhou, cancelada) e a execução durável do LangGraph (pausar e retomar do mesmo
ponto). Também olhamos as falhas de sistemas multiagente catalogadas no MAST: informação que um
agente não passa ao outro, conversa que reinicia, ninguém para de esperar.

## Decisão

**A delegação é um registro próprio**, com quem pediu, quem atende, a chamada que espera a
resposta, o pedido, o contexto, o prazo, a profundidade e a cadeia de quem já está esperando.
Os estados são enviada, trabalhando, precisa_info (o outro espera um ok), concluída, falhou,
expirou e cancelada.

**Quem pede espera e continua.** Por padrão a execução de quem pede fica esperando e volta para
a fila quando todas as respostas chegam. A resposta entra como resultado da ferramenta: o texto
completo do outro, ou o motivo da falha e o que fazer com ela. "esperar=false" é para avisos.

**Contexto obrigatório no pedido.** A ferramenta pede o que o outro precisa saber, e o pedido
diz que alguém espera a resposta completa.

**Travas.**
- Ciclo: não dá para pedir a quem já espera por você.
- Profundidade máxima de 4.
- No máximo 6 pedidos abertos por execução.
- Pedido igual ao mesmo agente é aproveitado.
- Prazo de 30 minutos por padrão, até 24 h. Ao vencer, o outro para e quem pediu segue sabendo.
- Parar quem pediu cancela, em cascata, quem trabalhava para ele.

**Resiliência da execução.**
- Erros temporários (429, 5xx, tempo esgotado, rede) esperam e tentam de novo, até 3 vezes, com
  espera crescente. A pessoa não vê erro.
- Depois de reiniciar, a chamada que estava no meio volta como "interrompida: confira se já
  teve efeito antes de repetir", e não como recusa.
- O cérebro de reserva (ADR anterior) continua valendo.

**Memória de conversa.**
- O turno do agente leva um resumo do que veio antes e as mensagens recentes até um orçamento
  (cerca de 3.000 tokens, no mínimo 6 mensagens).
- Quando a conversa passa de 40 mensagens fora do resumo, as mais antigas são dobradas nele
  depois da resposta, fora do caminho. O resumo guarda decisões, pedidos abertos, prazos e
  valores.
- Sem IA (demo) ou se o modelo falhar, o resumo é feito sem modelo, privilegiando as linhas com
  decisão, prazo ou valor.
- A ferramenta `buscar_na_conversa` acha o que foi dito antes, sem carregar o histórico
  inteiro.

**Visível.** O pedido aparece como cartão ao vivo na conversa, com estado, prazo e botão de
cancelar. A Equipe ganha a visão Pedidos, com os pedidos em andamento, a taxa de resposta, o
tempo médio, os que falharam ou venceram e quem mais recebe pedidos.

## Consequências

- Um agente coordena outros e entrega um resultado só, sem depender de a pessoa juntar as
  partes.
- O custo de uma conversa longa fica estável; o resumo gasta uma chamada barata de vez em quando.
- O motor ainda roda num processo só. Uma fila durável entre máquinas fica para quando houver
  mais de um servidor.
