# 0017. Caixa de entrada por agente, lease entre servidores e temporizadores

- Status: aceito
- Data: 2026-12-10

## Contexto

O motor criava uma execução para cada coisa que chegava. Duas mensagens seguidas viravam duas
execuções. Um webhook repetido rodava de novo. Com dois servidores, uma rotina podia disparar
duas vezes. E um reinício devolvia à fila tudo que estava rodando, mesmo o que outro servidor
ainda estava fazendo. Os artigos sobre agentes sempre ligados (ver
[pesquisa](../pesquisa/agentes-sempre-ligados.md)) separam quem recebe do que trabalha: uma
caixa durável, com deduplicação e lote, e um trabalhador por caixa.

## Decisão

**Caixa de entrada** (`eventos_entrada`). Mensagens, webhooks, rotinas e retornos de tarefa
viram eventos antes de virar execução.
- Chave opcional, única por workspace: a mesma entrega não entra duas vezes. Mensagem usa
  `mensagem:<id>:<agente>`. Webhook usa o id da entrega que o remetente manda
  (`Idempotency-Key`, `X-GitHub-Delivery`, `X-Event-Id`, `webhook-id`); repetido responde 200
  com `repetido: true`. Rotina usa `timer:<rotina>:<horário>`.
- Lote: mensagens esperam 800 ms (`juntaMs`). Eventos do mesmo agente e lugar (conversa, fio,
  tarefa, rotina) viram uma execução com um pedido só.
- Um trabalhador por caixa: agente com execução na fila ou rodando faz a caixa esperar. O que
  chega no meio vai para a próxima execução.
- Consumir é uma transação `IMMEDIATE`: dois processos no mesmo banco não pegam o mesmo lote.
- O evento fecha como feito ou falhou quando a execução termina (ou é parada).

**Lease.** Pegar trabalho é um `UPDATE … RETURNING` que grava o dono e o prazo (60 s). Cada
processo renova o lease do que roda a cada 20 s e devolve à fila o que venceu. Quem morre perde
o trabalho para outro sem duplicar o que segue vivo. A retomada usa o mesmo caminho de antes
("interrompida por um reinício").

**Temporizadores.** O relógio só põe eventos na caixa. O avanço da próxima vez é uma troca
condicional (`proxima_em` esperado): com dois servidores, um avança e o outro desiste.
"Rodar agora" e o teste de webhook viram um disparo avulso, sem mexer na agenda.

**O que segue direto.** Ações de uma pessoa na tela que devolvem a execução (refazer, começar
tarefa) e os pedidos entre agentes criam a execução na hora; os dois já têm trava própria.

## Consequências

- Mensagens em rajada custam uma execução, não várias, e o agente responde a tudo junto.
- Webhooks podem ser reenviados pelo remetente sem efeito repetido.
- Vários processos podem dividir o mesmo banco SQLite (mesma máquina, WAL). Vários servidores em
  máquinas diferentes pedem um banco compartilhado; o desenho do lease já é o mesmo.
- A caixa guarda o histórico do que acordou cada agente (`eventosEntrada`), base para uma tela
  de "por que ele rodou".
