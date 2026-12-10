# broto.chat

Onde seus agentes brotam. Um gerenciador de agentes de IA que roda na sua máquina, com o **Broto**
como companheiro que mostra, sem texto, o que cada agente está fazendo.

- **Agentes como colegas:** conversa direta com cada um, canais com várias pessoas e agentes,
  @menção para chamar, threads.
- **Trabalho de verdade:** cada agente tem um computador (uma pasta), lê e escreve arquivos, roda
  comandos, abre páginas, cria tarefas, chama outros agentes e entrega documentos.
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

## Rodar

```bash
bun install
bun run dev          # servidor em :3000 e front em :5173; abra http://localhost:5173
```

Crie a conta na primeira tela: vem com o canal `#geral` e a agente **Lia**. Sem chave, a Lia roda
em modo demonstração; com `ANTHROPIC_API_KEY` no ambiente (ou um Ollama rodando) ela usa o modelo
de verdade. As chaves também podem ser cadastradas em **Configurações → Provedores**, cifradas no
banco.

Os dados ficam em `.broto/` (banco SQLite, segredo e a pasta de cada agente).

Produção, um processo só:

```bash
bun run --filter '@broto/web' build
WEB_DIR=apps/web/dist bun apps/server/src/main.ts
```

Com Docker: `docker compose up -d` (os dados ficam no volume `dados`).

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
  server/     API (Hono), sessões, SSE e, em produção, o front compilado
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
```

O Broto e seu motor de animação vivem em [broto-chat-mascot](https://github.com/enrick-dev/broto-chat-mascot); aqui ele entra como o Web Component `<broto-pet>`.

## Ainda não tem

Convites por e-mail (pessoas entram pelo cadastro), Gmail e Google Drive no catálogo (dá para
ligar um servidor MCP deles como MCP próprio), memória
por busca vetorial e o adaptador Postgres para vários servidores.

Para entrar com OAuth nos apps, `PUBLIC_URL` precisa ser o endereço que o seu navegador usa
(o padrão é `http://localhost:3000`).

## Licença

AGPL-3.0. Contribuições de fora entram pelo acordo em [CLA.md](CLA.md). O nome e o mascote são marcas do broto.chat (ver [NOTICE](NOTICE)).
