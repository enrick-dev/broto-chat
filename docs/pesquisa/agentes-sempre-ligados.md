# Agentes sempre ligados: as premissas e onde o broto.chat está

Leitura de artigos da Anthropic sobre agentes que trabalham sozinhos, comparada com o que o
broto.chat faz. Os artigos falam do Claude, mas as ideias valem para qualquer provedor: o broto
aplica tudo no motor, igual para Anthropic, OpenAI, Ollama e Claude Code.

Fontes:

- [Building always-on agents](https://claude.com/resources/articles/building-always-on-agents)
- [Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)
- [How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system)
- [Agent harness design: 3 patterns](https://claude.com/resources/articles/harnessing-claudes-intelligence)
- [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills)
- [Claude Code auto mode](https://www.anthropic.com/engineering/claude-code-auto-mode)

## O ciclo

Um agente sempre ligado repete um ciclo: chega um evento, abre uma sessão, roda o laço de
ferramentas, grava o estado e, se for o caso, manda algo para fora. O que muda entre um agente
de chat e um sempre ligado é o que fica em volta do laço: de onde vem o trabalho, como o tempo
passa, o que ele lembra, o que pode fazer sem perguntar e o que sai.

## Premissas e situação

| Premissa | Antes | Agora | ADR |
|---|---|---|---|
| Uma caixa de entrada durável por agente, com deduplicação pela origem | Cada mensagem virava uma execução na hora; webhook repetido rodava de novo | `eventos_entrada` com chave única por workspace; webhook usa o id da entrega (Idempotency-Key, X-GitHub-Delivery, webhook-id) | 0017 |
| Um trabalhador ativo por caixa; o que chega no meio vai para a próxima rodada | Duas mensagens seguidas abriam duas execuções em fila | Agente ocupado faz a caixa esperar; o que chega no meio entra na próxima execução | 0017 |
| Eventos em lote | Não havia | Mensagens esperam 800 ms e viram um pedido só ("Chegaram 3 mensagens…") | 0017 |
| Quem recebe o evento só confirma e sai | A rota criava a execução | A rota grava o evento e responde; o motor consome | 0017 |
| Temporizadores à parte, que só põem eventos na caixa | O relógio criava a execução direto | O relógio põe um evento com chave `timer:<rotina>:<horário>`; o avanço da agenda é troca condicional | 0017 |
| Vários servidores sem rodar duas vezes | Um servidor só: no reinício, tudo que rodava voltava à fila | Lease por execução, renovado a cada 20 s; quem morre perde o lease e outro retoma | 0017 |
| Instruções sempre carregadas e um índice do que se sabe, com leitura sob demanda | Até 50 memórias inteiras no sistema | Memória pequena vai inteira; grande vira as mais recentes e `buscar_memoria` acha o resto; o cérebro já era índice | 0018 |
| Curadoria da memória | Não havia | Na escrita: a mesma lembrança não duplica, a versão mais completa fica | 0018 |
| Prefixo estável e cache de prompt | Hora e novidades do time no sistema: cada execução quebrava o cache | Sistema estável; hora, novidades e conversa vão no primeiro turno; Anthropic com três pontos de cache | 0018 |
| Rodar sem mandar nada | Toda rotina postava | Rotina sem novidade responde `[[silencio]]` e não posta | 0018 |
| Classificador que barra o arriscado e deixa o agente achar outro caminho | Só pedir ok ou liberar tudo | Modo automático: verificador por regras (grátis) ou pelo modelo do agente; barrado volta ao agente; 3 seguidos ou 20 numa execução viram pedido de ok | 0018 |
| O verificador não vê o que as ferramentas devolveram | — | Ele vê só o pedido e a ação: instrução escondida numa página não libera nada | 0018 |
| Trabalho longo em sessões: plano, diário de progresso, um item por vez, item feito só depois de conferido | Tarefa terminava numa execução e ia para revisão | Plano e diário salvos na tarefa; `marcar_item` exige dizer como conferiu; com item aberto o agente volta sozinho até 8 vezes | 0018 |
| Delegar com objetivo, formato da resposta, limites e esforço proporcional | Pedido e contexto | Campos `formato` e `limites`; a ferramenta explica quando delegar, a quantos e que resultado longo vira arquivo | 0018 |
| Habilidades por revelação progressiva, no formato aberto | Índice no sistema e passos sob demanda (já era assim) | Importa e exporta SKILL.md | 0018 |
| Credenciais fora do alcance do modelo | Cofre com digitação pela máquina, já existia | Sem mudança | 0010, 0011 |
| Ações adiadas (perguntar sem travar) | Pedido de ok pausa a execução e retoma depois | Sem mudança | 0005, 0014 |

## O que veio depois (ADR 0021)

- **Sonhar:** a curadoria da memória por modelo roda uma vez por dia, só no que o agente
  aprendeu sozinho.
- **Avaliador separado:** confere uma tarefa longa antes de ela ir para uma pessoa e pode
  devolver itens para refazer.
- **Traço:** cada execução mostra por que rodou, o que fez e o que mudou fora.
- **Saída sem repetir:** um registro de efeitos faz a retomada não repetir o que já foi feito.
  A fila de saída com reenvio automático ficou de fora de propósito: repetir uma mensagem sem
  saber se ela saiu é pior do que perguntar.
