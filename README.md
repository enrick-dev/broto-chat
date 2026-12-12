# broto.chat

[![ci](https://github.com/enrick-dev/broto-chat/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/enrick-dev/broto-chat/actions/workflows/ci.yml)
[![codeql](https://github.com/enrick-dev/broto-chat/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/enrick-dev/broto-chat/actions/workflows/codeql.yml)

Onde seus agentes brotam. Um gerenciador de agentes de IA que roda na sua máquina, com o **Broto**
como companheiro que mostra, sem texto, o que cada agente está fazendo.

- **Agentes como colegas:** conversa direta com cada um, canais com várias pessoas e agentes,
  @menção para chamar, threads.
- **Trabalho de verdade:** cada agente tem um computador próprio, com tela, mouse, teclado e
  navegador: lê e escreve arquivos, roda comandos, navega em sites, cria tarefas, chama outros
  agentes e entrega documentos. Você assiste a tela dele ao vivo e assume quando quiser.
- **Cofre:** logins e chaves que os agentes usam sem ver; a senha é digitada na tela e a chave
  chega ao terminal mascarada.
- **Você no controle:** ações arriscadas param e pedem aprovação; o acesso é por grupo de
  ferramenta; toda ação fica na auditoria.
- **Sozinho na hora certa:** rotinas com cron e retornos marcados ("me lembre às 18h").
- **Qualquer cérebro:** Anthropic, OpenAI ou compatível, Ollama (sem nuvem), Claude Code local,
  ou o modo demonstração, que funciona sem chave nenhuma. Cada agente pode ter um cérebro de
  reserva, que entra quando o principal falha.
- **Memória e habilidades:** cada agente guarda o que você pede para lembrar (e você edita ou
  apaga); habilidades são passos salvos que qualquer um chama com `/nome` ou usa numa rotina.
- **Wiki do time:** páginas que pessoas e agentes leem e escrevem; os agentes consultam antes de
  perguntar e documentam quando você pede.
- **Caixa de entrada:** aprovações, revisões, @menções, entregas e falhas num lugar só, com
  aprovar ali mesmo.
- **Broto vivo:** cada agente tem cor e personalidade; os Brotos reagem ao que acontece e a você.
- **Agente principal:** responde no Início e resume o que o time fez ("o que há de novo?").
- **Gatilhos:** rotinas rodam num horário ou quando alguém chama o endereço delas (webhook).
- **Apps:** GitHub, Slack, Notion, Linear, Jira e Confluence, Asana, Sentry e qualquer servidor
  MCP (na internet ou no seu computador). As ferramentas do app viram ferramentas dos agentes que
  você escolher; o que muda algo no app pede o seu ok. Em Configurações › Apps ou na Loja.
- **Biblioteca, Loja e custo:** arquivos entregues com fixados no topo, agentes e habilidades
  prontos, e uso com custo estimado por agente e por dia.

## Por que confiar

- **Testado em todo pull request:** o CI roda os testes, o typecheck e o lint, audita as
  dependências, confere licenças e fronteiras entre pacotes, varre segredos e testa as migrações
  do banco nos dois sentidos. O CodeQL analisa o código toda semana.
- **Decisões abertas:** cada escolha de arquitetura tem um ADR público, com contexto e o porquê,
  em [docs/adr](docs/adr/README.md). Nenhum é apagado; quando muda, outro o substitui.
- **Lançamentos conferíveis:** cada versão sai de uma tag `v*`, com `SHA256SUMS` (o app e o
  instalador recusam o que não bate) e a lista de dependências (SBOM). Só a última versão recebe
  correções. Como conferir: [docs/verificar-lancamento.md](docs/verificar-lancamento.md).
- **Segredos fora do modelo:** senhas e chaves ficam cifradas no cofre e nunca passam pela
  conversa nem pelo modelo ([ADR 0011](docs/adr/0011-segredo-na-conversa-navegador-nuvem-e-cli.md)).
- **Tudo deixa rastro:** o que é arriscado para e pede o seu ok, e toda ação que escreve fica
  registrada ([ADR 0014](docs/adr/0014-autonomia-em-camadas.md),
  [ADR 0021](docs/adr/0021-efeitos-avaliador-curadoria-e-traco.md)).
- **Falha de segurança:** relate em privado, com resposta em até 3 dias úteis
  ([SECURITY.md](SECURITY.md)).

## Rodar

```bash
bun install
bun run dev          # servidor em :3000 e front em :5173; abra http://localhost:5173
```

Crie a conta na primeira tela: vem com o canal `#geral` e a agente **Seiva**. Sem chave, a Seiva roda
em modo demonstração; com `ANTHROPIC_API_KEY` no ambiente (ou um Ollama rodando) ela usa o modelo
de verdade. As chaves também podem ser cadastradas em **Configurações → Provedores**, cifradas no
banco.

Os dados ficam em `.broto/` (banco SQLite, segredo e a pasta de cada agente).

### No seu computador, numa VPS ou num servidor

O comando `broto` liga tudo num passo só (é o núcleo do futuro app de computador):

```bash
bun run broto verificar      # o que este computador tem: tela, navegador, Docker
bun run broto doctor         # diagnostica: dados, servidor no ar, /api/health e ponte MCP
bun run broto preparar       # instala a tela e o navegador dos agentes (Linux com apt)
bun run broto iniciar        # liga em http://localhost:3000 e abre no navegador
bun run broto servico instalar   # liga sozinho com o computador (Linux, systemd)
```

No computador, o app para Mac, Windows e Linux (em `apps/desktop`): na primeira vez ele
pergunta onde o broto roda (neste computador, num servidor seu ou na nuvem) e, em "Este
computador", deixa os agentes usarem a tela, o mouse e o teclado daqui.

Numa VPS nova (Linux com systemd), baixa o servidor já compilado e deixa como serviço:

```bash
curl -fsSL https://raw.githubusercontent.com/enrick-dev/broto-chat/main/instalar.sh | sh
# com HTTPS para o time: ... | sh -s -- --dominio broto.suaempresa.com   (ou --tailscale)
```

O antigo `scripts/instalar-vps.sh` continua funcionando: ele chama este.

Com Docker: `docker compose up -d` (os dados ficam no volume `dados`). À mão, um processo só:
`bun run --filter '@broto/web' build` e `WEB_DIR=apps/web/dist bun apps/server/src/main.ts`.

### Máquinas dos agentes

Em **Configurações › Máquinas** você escolhe onde os agentes trabalham:

- **Neste servidor:** o broto.chat liga a máquina sozinho, no mesmo computador ou VPS. Para ter
  tela e navegador, instale no Linux `tigervnc-standalone-server openbox xdotool imagemagick` e
  o Chrome ou o Chromium.
- **Contêiner Docker:** `docker build -t broto-maquina apps/maquina` uma vez; cada máquina vira
  um contêiner isolado.
- **Outra máquina:** rode o comando que aparece ao adicionar
  (`curl -fsSL URL/api/maquina/instalar.sh | sh -s -- --token T`) no notebook, no servidor da
  empresa ou noutra VPS; `--tela` instala a área de trabalho e `--servico` deixa ligada. A máquina
  liga para o servidor, então não precisa abrir porta nenhuma. `bun run broto conectar` faz o
  mesmo a partir do código.
- **Na nuvem:** o broto.chat cria uma VPS na sua conta da DigitalOcean ou da Hetzner (a chave da
  API fica no cofre) e ela se instala e liga sozinha. Precisa de `PUBLIC_URL` público.

Depois, no painel do agente › Computador, escolha a máquina. Ali você assiste a tela, assume e
devolve. Se o servidor está atrás de um proxy, `ENDERECO_INTERNO` diz por onde a máquina local
chega até ele.

Demonstração num arquivo só, sem servidor: `bun run --filter '@broto/web' demo` gera
`apps/web/dist-demo/demo.html`, com a API em memória e agentes que seguem roteiros.

## Desenvolver

```bash
bun test             # testes, sem rede e sem banco externo
bun run typecheck
bun run lint
```

## Estrutura

```text
apps/
  server/     API (Hono), sessões, SSE, ponte das máquinas e, em produção, o front compilado
  maquina/    o programa da máquina do agente: terminal, tela, mouse, teclado e navegador
  broto/      o comando broto: iniciar, verificar, preparar, conectar e serviço
  web/        o app no navegador (Vite + React)
packages/
  config/     variáveis de ambiente, num esquema só
  db/         SQLite: migrações e repositórios
  motor/      execuções, provedores, ferramentas, aprovações e rotinas
  tipos/      tipos compartilhados entre servidor e front
  tokens/     cores, fontes e raios da marca
docs/
  produto.md  princípios, cores por papel, estrutura e telas
  adr/        uma decisão de arquitetura por arquivo
  pesquisa/   referências (concorrentes)
scripts/
  instalar-vps.sh  atalho antigo para o instalar.sh da raiz
```

O Broto e seu motor de animação vivem em [broto-chat-mascot](https://github.com/enrick-dev/broto-chat-mascot); aqui ele entra como o Web Component `<broto-pet>`.

## Documentos

[Produto e design](docs/produto.md) · [Marca, mascote e escrita](docs/marca-e-escrita.md) · [Como testar](docs/como-testar.md) · [Decisões (ADRs)](docs/adr/README.md) · [Concorrentes](docs/pesquisa/concorrentes.md)

## Ainda não tem

A nuvem do broto.chat (a opção já está no app, mas ainda não abriu), máquinas na nuvem do
próprio broto.chat (hoje a VPS é criada na sua conta), assinatura da Apple e da Microsoft no app,
convites por e-mail (pessoas entram pelo cadastro), Gmail e Google Drive no catálogo (dá para
ligar um servidor MCP deles como MCP próprio), memória
por busca vetorial e o adaptador Postgres para vários servidores.

Para entrar com OAuth nos apps, `PUBLIC_URL` precisa ser o endereço que o seu navegador usa
(o padrão é `http://localhost:3000`).

## Contribuir

Como abrir issue e pull request, rodar e testar: [CONTRIBUTING.md](CONTRIBUTING.md). Convivência: [Código de Conduta](CODE_OF_CONDUCT.md). Falha de segurança vai em privado: [SECURITY.md](SECURITY.md).

## Licença

AGPL-3.0. Contribuições de fora entram pelo acordo em [CLA.md](CLA.md). O nome e o mascote são marcas do broto.chat (ver [NOTICE](NOTICE)).
