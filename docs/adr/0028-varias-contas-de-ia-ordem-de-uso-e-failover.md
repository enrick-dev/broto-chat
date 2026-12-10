# 0028. Várias contas de IA: ordem de uso, failover e credenciais

- Status: proposto
- Data: 2026-12-10

## Contexto

Hoje o servidor tem uma chave por provedor (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OLLAMA_URL`),
guardada cifrada (ADR 0011) e lida por `SEGREDOS` em `apps/server/src/app.ts`. Cada agente aponta
para um provedor e um modelo. A pessoa quer ter quantas contas quiser (por exemplo, várias contas
Claude), escolher qual vai primeiro e deixar o broto trocar de conta quando uma bater o limite.
Referência de experiência apenas; o desenho e o código são nossos (issue #136).

## Decisão

**Conta de IA é um registro próprio.** Campos: id, workspace, provedor, apelido (renomeável),
e-mail ou rótulo, plano (informado pela pessoa, nunca presumido), estado (ativa, limite
atingido até tal hora, inválida, desativada) e posição na ordem. Adicionar, renomear, desativar e
remover são ações do admin do workspace e entram no traço (ADR 0021). Remover desfaz-se por um
período curto, como no resto do produto: a credencial só é apagada de vez depois dele.

**A credencial fica no cofre, a conta guarda só a referência.** O valor é cifrado com AES-256-GCM
(`cifra.ts`), como as demais chaves. A linha da conta guarda o id do segredo, nunca o valor. O
valor entra só pelo cartão de segredo do ADR 0011 (campo digitado, nunca em mensagem). Contas do
Claude Code (login do computador) guardam um diretório de configuração isolado por conta, com
permissão 0700, em vez de uma chave.

**O segredo nunca passa pelo modelo.** O motor resolve a credencial no momento da chamada ao
provedor, dentro do servidor. Ela não entra em prompt, resultado de ferramenta, traço, log,
evento SSE, resposta de API nem mensagem de erro. Erros do provedor passam por um filtro que
troca a chave por `***` antes de gravar ou mostrar. A API devolve da conta só os 4 últimos
caracteres, e nenhuma rota devolve o valor inteiro, nem para o dono. Os agentes (inclusive a
Seiva) não têm ferramenta que leia ou liste valores; no máximo veem apelido e estado.

**Ordem de uso é uma lista por workspace, com ajuste por agente.** Cada agente usa a ordem do
workspace, a menos que tenha uma própria (agentes de setores diferentes podem usar contas
diferentes). A conta do topo vai primeiro. Um agente fixado em uma conta só usa essa.

**Failover ao bater o limite.** Quando o provedor responde limite de uso ou de taxa (429, ou a
mensagem equivalente do Claude Code), a conta passa a "limite atingido" até o horário informado
pelo provedor (ou por uma espera padrão com recuo exponencial, teto de 5 h) e a chamada é refeita
na próxima conta elegível da ordem, no máximo uma vez por conta. Regras:

- só se troca de conta em erro de limite; credencial inválida (401, 403) marca a conta como
  inválida, avisa a pessoa e também segue para a próxima; erro do modelo ou do conteúdo não
  troca de conta;
- failover só entre contas do mesmo provedor e da mesma família de modelo, ou entre provedores
  que a pessoa marcou como equivalentes. Trocar de provedor sozinho mudaria custo e o destino
  dos dados, então por padrão não acontece;
- cada troca vira efeito registrado (ADR 0021), com conta de origem, conta de destino e motivo,
  e aparece no traço. Nunca acontece em silêncio;
- se todas estão no limite, a execução falha com mensagem clara e a caixa do agente tenta de
  novo quando a primeira conta voltar (ADR 0017);
- o teto de gasto e a autonomia (ADR 0014) valem somados em todas as contas.

**Coleta de uso.** Por conta, guardamos tokens e custo estimado por chamada, o uso da semana e
da janela de 5 h, e quais agentes usaram a conta. Os percentuais vêm dos cabeçalhos de limite do
provedor quando existem; quando não, mostramos só o que medimos, rotulado como estimativa. Não
guardamos conteúdo de conversa na tabela de uso.

**Permissões.** Ver contas e uso: admin e quem o admin liberar. Ver não revela credencial.
Gestão de contas é escopo de workspace (ADR 0016); um setor não enxerga as contas de outro.

## Riscos e o que fica com a pessoa

- **Termos de cada provedor.** Usar várias contas, e alternar entre elas ao bater o limite, pode
  ser restrito pelos termos de cada provedor, principalmente em planos de pessoa física. Não
  decidimos isso por ninguém: o Enrick lê os termos de cada provedor antes de ligar o failover
  entre contas do mesmo provedor. Até lá, o failover vem desligado por padrão e a tela avisa.
- Vazamento de credencial: mitigado pela cifra, pela ausência de rota de leitura e pelo filtro
  de erros. Testes obrigatórios: chave ausente de logs, traço, SSE e erros; nenhuma rota devolve
  o valor; contas de outro workspace ou setor são invisíveis.
- Concorrência: duas execuções podem marcar a mesma conta ao mesmo tempo. A mudança de estado é
  uma atualização atômica no SQLite.
- Perder o `BROTO_SECRET` deixa as credenciais ilegíveis. Já vale para o cofre; fica documentado.

## Consequências

Troca o modelo "uma chave por provedor" por contas. Migração: a chave de ambiente existente
vira a conta "padrão" no primeiro start, sem a pessoa fazer nada. Os PRs das tasks de
credenciais (#140 e #141) passam por revisão de segurança do @dev6; a tela só começa depois do
"design aprovado" da Duda.
