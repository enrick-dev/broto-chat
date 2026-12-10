# 0006. Memória, habilidades, cérebro de reserva e gatilhos por webhook

- Status: aceito
- Data: 2026-12-09

## Contexto

Os agentes esqueciam tudo entre conversas, cada pedido repetido precisava ser explicado de novo,
uma chave vencida derrubava o agente e as rotinas só rodavam por horário. Gerenciador Local e Grok Bot
resolvem isso com memória por agente, habilidades salvas, modelos de reserva e gatilhos.

## Decisão

- **Memória** (`memorias`): frases curtas por agente, escritas por ele (ferramenta `memorizar`,
  grupo de acesso `memoria`) ou por uma pessoa. As ativas entram no sistema de cada execução
  (até 50). A pessoa edita e apaga na aba Memória ou no cartão "Guardei na memória".
- **Habilidades** (`habilidades`): passos salvos com nome único no workspace (`/nome`), para
  todos ou só para um agente. `/nome` no começo da mensagem troca o pedido pelos passos; os
  agentes as veem no sistema e as leem com `usar_habilidade`; `salvar_habilidade` deixa um
  agente guardar o que aprendeu. Três vêm em todo workspace novo.
- **Cérebro de reserva** (`agentes.reserva`): se montar o provedor ou a primeira chamada falhar,
  a execução troca uma vez para a reserva e registra o passo.
- **Agente principal** (`ajustes.principalId`): recebe no sistema um resumo das últimas 24 h do
  time (aprovações, execuções, entregas). A Lia é a principal de todo workspace novo. _(Nota: renomeada para Seiva em 10/12/2026, ver #41; o texto original fica como foi decidido.)_
- **Gatilho por webhook** (`rotinas.gatilho`, `rotinas.token`): `POST /api/gatilho/:token`, sem
  sessão, dispara a rotina com o corpo como dado. O segredo tem 24 bytes aleatórios.
- **Biblioteca**: entregas ganham `fixada`; uso diário por agente em `/uso/diario`; custo
  estimado no front pela tabela `PRECOS` (só modelos com preço publicado).

## Consequências

Migração 2 acrescenta colunas e duas tabelas, sem mexer nos dados antigos. O endereço do webhook
é o único caminho de API sem sessão: quem tiver o token dispara a rotina, então ele só aparece
para quem vê a rotina e pode ser trocado apagando e criando outra.
