# 0021. Registro de efeitos, avaliador, curadoria da memória e traço das execuções

- Status: aceito
- Data: 2026-12-10

## Contexto

O ADR 0018 deixou quatro pontas da pesquisa sobre agentes sempre ligados (ver
[pesquisa](../pesquisa/agentes-sempre-ligados.md)):
- uma retomada depois de queda não sabia se uma ação já tinha tido efeito;
- quem fazia uma tarefa longa também se avaliava;
- a memória só era curada na escrita;
- não dava para ver por que um agente rodou.

## Decisão

**Registro de efeitos** (`efeitos`). Toda ferramenta que escreve é anotada antes de rodar
(execução + chamada) e fechada depois, com o resultado. Na retomada:
- feito: o resultado guardado volta ao modelo e nada se repete;
- falhou: o erro guardado volta;
- começou e não fechou: a ação fica "incerta" e o agente é avisado de que pode ter tido efeito;
- não começou, ou só lia: roda agora.

Antes, toda chamada interrompida virava "confira antes de repetir", até uma leitura. Ficou de fora
uma fila de saída com reenvio automático: repetir um e-mail sem saber se ele saiu é pior do que
perguntar.

**Avaliador separado.** Quando o plano de uma tarefa (2 itens ou mais) fica todo feito, uma
chamada à parte avalia antes da revisão humana. É o modelo do agente, sem ferramentas e sem a
conversa da sessão, com instrução cética. Ele vê o plano, como cada item foi conferido, o diário
e a última resposta.
- REFAZER com números: os itens voltam a abertos e o agente continua, dentro do limite de voltas.
- APROVADO, ou resposta fora do formato: a tarefa vai para revisão.
- A avaliação fica nos comentários da tarefa. Na demonstração, sem modelo, aprova.

**Curadoria da memória ("sonhar").** Uma vez por dia, para quem tem 25 lembranças ou mais
(e no botão "Organizar"):
- sem modelo, junta as que se repetem e fica a mais completa;
- com modelo, junta as que se completam e tira as que uma mais nova substitui.

O modelo só vê o que o agente aprendeu sozinho: o que uma pessoa escreveu nunca vai para ele
nem sai por causa dele. A resposta é lida com cuidado: número fora da lista, item em duas
operações ou junção de um item só são ignorados. Cada curadoria vai para a auditoria.

**Traço.** "Detalhes" em cada execução (na página do agente e no painel ao lado da conversa)
mostra:
- por que rodou: os eventos da caixa, ou o agente que pediu;
- o que fez: os passos;
- o que mudou fora: os efeitos, com os incertos destacados;
- a quem pediu ajuda, os tokens e as novas tentativas.

## Consequências

- Uma queda no meio de um trabalho não repete um e-mail já enviado nem uma tarefa já criada.
- Tarefas longas chegam à pessoa já conferidas uma vez por um olhar de fora.
- A memória não cresce sem limite, e o índice do ADR 0018 continua curto.
- O custo extra é uma chamada por tarefa concluída e uma por dia por agente com memória grande.
