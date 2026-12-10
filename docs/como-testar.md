# Como testar o broto.chat

Antes de dar um trabalho como pronto: `bun test`, `bun run typecheck` e `bun run lint` passando, e
o fluxo visto funcionando. Escolha o caminho mais barato que prova a mudança.

| Caminho | Quando usar | Custo |
|---|---|---|
| 1. Testes automáticos | sempre | baixo |
| 2. Demonstração no navegador | mudança só de tela | baixo |
| 3. Servidor de dev + navegador | fluxo com servidor, agentes, aprovações | médio |
| 4. Conector MCP | testar agentes e gestão pela conversa, sem tela | baixo |
| 5. Chrome da pessoa | conferir no app real de alguém do time | médio, precisa da pessoa |
| 6. Controle do computador | app de computador, permissões do Mac, bandeja | alto, precisa da pessoa |
| 7. Electron sem tela (Linux) | app de computador sem ninguém | médio |

## 1. Testes automáticos

```bash
bun install
bun test            # sem rede e sem banco externo; o provedor demo faz o papel do modelo
bun run typecheck
bun run lint
```

Regra nova, teste novo na mesma pasta (`*.test.ts`). As regras puras ficam em `packages/tipos` e
se testam sem servidor.

## 2. Demonstração (sem servidor)

`cd apps/web && bun run demo` gera o front com um servidor falso dentro do navegador
(`apps/web/src/demo/`), com time, conversas e aprovações prontos. Sirva a pasta gerada com um
servidor estático. Com `?app=1` no endereço a demo finge a ponte do app de computador e mostra
Ajustes › Este computador.

## 3. Servidor de dev

`bun run dev` sobe o servidor em `:3000` e o front em `:5173`. Crie a conta na primeira tela: vem
`#geral` e a Lia, em modo demonstração (sem chave) ou com modelo de verdade (`ANTHROPIC_API_KEY`
ou Ollama). Os dados ficam em `.broto/`; apague a pasta para começar do zero. Scripts de
Playwright servem para clicar o fluxo e tirar capturas; guarde-os fora do repositório.

## 4. Conector MCP

Em Ajustes › Conectar ao Claude, gere o token e rode o comando mostrado
(`claude mcp add --transport http broto <url>`). Daí um Claude conversa com os agentes
(`conversar`), lê conversas, decide aprovações e propostas e vê o histórico de mudanças. Ver o
[ADR 0025](adr/0025-conector-mcp-da-pessoa-e-ponte-do-claude-code.md).

Roteiro de exemplo: "peça à Lia dois devs de backend" e confira o nome de gente, o texto sem
travessão, a proposta ou criação e o histórico com desfazer.

O Claude na nuvem não alcança `localhost`: o endereço precisa ser público e com HTTPS (Tailscale
funnel ou um domínio).

## 5. Chrome da pessoa (Claude in Chrome)

1. Carregue a skill de Chrome e as ferramentas numa chamada só; comece listando as abas.
2. Abra uma aba nova no app (o app local prefere `http://localhost:47821`). A sessão é da pessoa:
   **nunca digite senha**; se pedir login, peça que ela entre.
3. Confira antes `/api/health`: tem de trazer `app: "broto.chat"` e o campo `publico`. Sem
   `publico`, o app instalado é antigo.
4. Leia a página pelo texto, clique pelo que está escrito e filtre o console pelo que interessa.
   Não clique em nada que abra uma confirmação do navegador sem avisar.
5. Feche as abas que abriu e relate o que viu, com captura.

## 6. Controle do computador

Para o que existe fora do navegador: boas-vindas do app, pedidos de permissão do macOS (Gravação
de tela, Acessibilidade), barra de menu e "Parar os agentes neste computador", atualização.
Carregue a skill de controle do computador antes do primeiro passo. Permissões do sistema: olhe e
peça que a pessoa clique; um agente nunca aprova permissão por ela.

## 7. Electron sem tela (Linux)

```bash
bun run app:linux                                   # gera o zip do app
xvfb-run -a ./broto.chat --remote-debugging-port=9222
```

Com o Playwright em `connectOverCDP('http://127.0.0.1:9222')` dá para clicar as boas-vindas,
ligar o servidor local, chamar `window.brotoApp.computador` e conferir a cópia do banco.

## Roteiro mínimo de regressão

- [ ] Criar conta, conversar com a Lia, receber resposta.
- [ ] Ação arriscada para e pede ok; aprovar retoma do ponto.
- [ ] Pedir à Lia um agente: nome de gente, proposta ou criação, histórico com desfazer.
- [ ] Rotina com horário dispara; rotina sem novidade não posta nada.
- [ ] Cofre: pedir um segredo na conversa; o valor não aparece em lugar nenhum.
- [ ] Pessoa com escopo "só os seus agentes" não vê agente de outro.
- [ ] App: boas-vindas, neste computador, liberar o computador, o agente tira foto da tela.
- [ ] Tema claro e escuro, e celular (abaixo de 64rem).
