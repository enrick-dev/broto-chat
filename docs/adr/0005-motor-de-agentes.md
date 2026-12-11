# 0005. Motor de agentes: execuções, ferramentas, aprovações e rotinas

- Status: aceito
- Data: 2026-12-09

## Contexto

O produto é um gerenciador de agentes (referências: chat de equipe, Gerenciador Local, Construct). Precisamos
de um motor que rode na máquina de quem usa, troque de modelo sem reescrever nada, peça licença
antes de ações perigosas e trabalhe sozinho em horários marcados.

## Decisão

- **Pacote próprio `packages/motor`**, sem HTTP nem React: recebe o `Banco` e publica avisos.
- **Histórico neutro de provedor** (`usuario`, `assistente`, `ferramenta`), traduzido por cada
  adaptador: `anthropic`, `openai` (vale para qualquer API compatível, inclusive o **Ollama** em
  `/v1`), `claude-code` (o CLI local) e `demo` (determinístico, sem rede, para o primeiro uso e
  para os testes).
- **Ferramentas em grupos** (arquivos, comandos, web, tarefas, conversas), cada grupo com nível
  `nenhum`, `ler` ou `escrever` por agente. Arquivos só dentro da pasta do agente.
- **Aprovação por risco:** cada ferramenta declara risco; a regra do workspace (`arriscado`,
  `escrita`, `nada`) decide se para. A execução fica `aguardando`, com o histórico salvo, e
  retoma do ponto em que parou depois da decisão. "Aprovar sempre" grava a ferramenta no agente.
- **Fila:** uma execução por agente de cada vez, até 4 agentes em paralelo; execuções presas
  numa queda voltam para a fila na subida.
- **Rotinas:** cron de 5 campos no fuso do workspace, mais retornos de uma vez só
  (`agendar_retorno`). O agendador olha a cada `AGENDADOR_MS`.
- **Entregas** são arquivos que o agente marca com `entregar`; aparecem como cartão na conversa e
  na lista de entregas.

## Consequências

Trocar de modelo é mudar um campo do agente. O modo demonstração deixa o produto inteiro
navegável sem chave nenhuma. O `docker-compose.yml` passa a subir só o app com um volume de dados;
o adaptador Postgres do ADR 0004 continua futuro.

## Limites de `rodar_comando` (#226)

Todo comando roda num grupo de processos próprio, com limite de tempo e de saída (teto na máquina e
na config). Ao estourar um limite ou ao cancelar, o grupo inteiro leva SIGKILL. Limites conhecidos:

- Se o servidor morrer no meio de um comando, o grupo de processos fica órfão e segue rodando até
  terminar. Não há recolhimento na subida seguinte.
- No Windows só o processo pai leva kill; os filhos podem sobreviver.
- No corte por saída (256 KB), um segredo partido no limite pode escapar da máscara e vazar só um
  prefixo. Risco baixo, aceito.
