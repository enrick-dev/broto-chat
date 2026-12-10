# 0029. Várias contas Claude: distribuição automática, conta fixa por agente e limite

- Status: proposto
- Data: 2026-12-10
- Complementa o [0028](0028-varias-contas-de-ia-ordem-de-uso-e-failover.md) (issue #162; spec de design aprovada pela Duda)

> Numeração: a issue #162 pedia "0026", mas o 0026 já é da identidade visual (PR #64) e o 0028
> já trata de contas de IA. Este é o próximo livre. O que o 0028 já decidiu não é repetido aqui.

## Contexto

O 0028 definiu a conta de IA como registro, a credencial no cofre, a ordem e o failover. A #162
pede a tela de várias contas Claude em Configurações › Contas de IA, com adicionar sem limite
aparente, distribuição automática e a opção de fixar uma conta por agente. Faltava fechar: como
a credencial de uma conta Claude entra e fica guardada, como o broto escolhe a conta de cada
execução, como se fixa, e até quantas contas.

## Decisão

**Armazenamento (vale o 0028, com estes detalhes).** Conta com chave (API) guarda a chave
cifrada em `segredos` com o nome `conta-ia:<id>` (AES-256-GCM, `cifra.ts`); a linha da conta só
tem os 4 últimos caracteres, e só quando a chave tem 12 ou mais caracteres (chave curta não
mostra nada). Conta de login do Claude Code não tem chave: o servidor cria um diretório de
configuração por conta (`<dados>/contas-ia/<id>/`, modo 0700, arquivos 0600) e roda o `claude`
com `CLAUDE_CONFIG_DIR` apontando para ele. O login acontece no navegador da pessoa, fora do
modelo; o broto só vê se deu certo (selo "pronto" ou "erro de acesso"). "Reautenticar" repete o
login no mesmo diretório. Remover tem volta de 10 minutos; passado isso, apaga o segredo e o
diretório. A limpeza roda num temporizador do servidor, não só quando alguém abre a lista.

**Distribuição automática (padrão).** A cada execução, o motor pede ao servidor "a conta para
este agente" e recebe só o id. Ele percorre a ordem do workspace e usa a primeira conta elegível:
estado `ativa`, do provedor do agente, sem limite vigente. Dentro do mesmo provedor e família de
modelo, a conta com mais folga vai primeiro (menor uso na janela de 5 h, medido ou estimado, como
no 0028); empate desfaz pela ordem. Isso só reordena o que a pessoa já ligou: não troca de
provedor nem de família de modelo (0028). Quando a execução passa para outra conta, o traço e o
efeito registrado dizem de qual para qual e por quê, e a tela mostra o aviso discreto
"trocou para <apelido>".

**Conta fixa por agente (opcional).** Na ficha do agente, "Conta" tem "Automática" (padrão) ou
uma conta. Guardamos `conta_ia_id` no agente. Agente fixo só usa essa conta: se ela está no
limite ou inválida, a execução espera ou falha com mensagem clara, e **não** cai para outra
(fixar é pedir isso). Se a conta fixa for removida, o agente volta para "Automática" e a pessoa é
avisada; se a remoção for desfeita dentro dos 10 minutos, a fixação volta junto. Fixar exige
permissão sobre o agente e sobre as contas (`chaves.ia`), e o agente nunca escolhe nem muda a
própria conta.

**Limite de contas.** Para a pessoa não há limite no desenho da tela ("Adicionar conta" sempre
visível). No servidor há um teto técnico de 50 contas ativas por workspace, só para o failover, o
uso e as consultas ficarem previsíveis e para barrar abuso. Passou disso: 409 com "Você chegou ao
máximo de 50 contas. Remova alguma para adicionar outra." O teto mora em `packages/config`.
Subir o teto não exige ADR novo.

## Revisão de segurança (critério 4 da #162): segredos nunca passam pelo modelo

Revisado o desenho e o que já existe na main (#140: `apps/server/src/app.ts`, `packages/db`).
Regras que valem para a tela, o motor e o login:

1. A credencial só entra pelo campo digitado do cartão de segredo, direto para a API. Nunca por
   mensagem de chat, parâmetro de ferramenta, nota de memória ou resposta de agente.
2. O motor recebe o **id** da conta e resolve a credencial dentro do servidor, no momento da
   chamada. Chave e `CLAUDE_CONFIG_DIR` não entram em prompt, resultado de ferramenta, traço,
   log, evento SSE, resposta de API nem mensagem de erro.
3. O ambiente do comando do agente continua só com variáveis seguras (#42). O `CLAUDE_CONFIG_DIR`
   só vai para o processo do `claude` do provedor, nunca para comandos que o agente dispara.
4. Nenhuma rota devolve a credencial, nem para o dono. Nenhuma ferramenta (ponte MCP incluída)
   lista ou lê contas e valores; no máximo apelido e estado, quando a pessoa liberar.
5. Erros do provedor passam por um filtro que troca a chave (inteira e os 4 últimos) por `***`
   antes de gravar ou mostrar. O corpo das rotas de conta não é logado.
6. Contas de outro workspace são invisíveis (404, não 403). Gestão só com `chaves.ia`.
7. Só o login do Claude Code com diretório isolado: dois logins nunca compartilham diretório.

Achados no código atual, cada um vira issue para o dono (server/db é do @dev1):

- `DELETE /segredos/:nome` não confere o nome contra a lista (`SEGREDOS`) e apaga qualquer
  segredo do workspace, incluindo `conta-ia:<id>`, `maquina:<id>` e o do SSO. Deve aceitar só
  nomes conhecidos.
- A limpeza das contas removidas só roda no `GET /contas-ia`; a credencial pode ficar além dos
  10 minutos. Falta o temporizador.
- `ultimos4` com chave curta mostra demais (regra acima: só com 12 ou mais caracteres).
- `PATCH /contas-ia/:id` deixa pôr a conta `invalida` de volta em `ativa` sem testar a
  credencial. Reativar deve testar antes.
- Falta rota para trocar a credencial (Reautenticar) sem devolvê-la, e o teto de contas.

Testes obrigatórios no PR de cada parte: a chave de teste não aparece em log, traço, SSE, erro
nem resposta de API; nenhuma rota devolve o valor; conta de outro workspace dá 404; DELETE de
segredo com nome desconhecido dá 400; agente fixo não troca de conta ao bater o limite.

## Riscos e o que fica com a pessoa

- **Termos de cada provedor** (herdado do 0028): alternar entre contas pode ser restrito em
  planos de pessoa física. Não decidimos isso por ninguém; o failover entre contas do mesmo
  provedor vem desligado até o Enrick ler os termos. A distribuição por folga só vale com ele
  ligado; sem ele, vale a ordem e a primeira conta elegível.
- Perder o `BROTO_SECRET` deixa as chaves ilegíveis; os diretórios de login do Claude Code não
  dependem dele e entram no backup do disco, com permissão restrita.
- Diretório de login no disco: quem lê a pasta de dados lê a sessão. Mesmo modelo de ameaça do
  banco (ADR 0011); a pasta fica fora de `/api` e de qualquer arquivo servido.

## Consequências

Tela e motor seguem este ADR e o 0028. Front só depois do "design aprovado" (já dado). Os PRs
de credencial, login e distribuição passam por revisão de segurança do @dev6.
