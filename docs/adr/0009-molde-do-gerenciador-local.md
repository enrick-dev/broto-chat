# 0009. A interface no molde do Gerenciador Local

- Status: substituído por [0026](0026-identidade-visual-propria.md)
- Data: 2026-12-10

## Contexto

A primeira interface misturava telas de painel (tabelas, abas, cartões soltos) e ficou longe do
que as pessoas já conhecem dos gerenciadores de agentes. O Gerenciador Local é a referência principal do
produto e tem um molde que funciona: moldura escura, abas, trilho de páginas, lista de conversas
com prévia, conversa em bolhas e o agente configurado num painel ao lado.

O código do Gerenciador Local tem licença PolyForm Noncommercial, que não permite uso comercial; o
broto.chat é AGPL e pode ser usado comercialmente. Por isso nada do código ou dos arquivos dele
entra aqui.

## Decisão

- Refazemos a casca e as telas principais **com código nosso**, reproduzindo o layout e o
  comportamento do Gerenciador Local, conferidos lado a lado com o Storybook dele rodando localmente.
- Tokens novos em `packages/tokens`: grafite neutro (`moldura`, `fundo`, `superficie`,
  `elevada`, `bolha`) e `acento` azul para o que a pessoa escreve e escolhe. O ouro continua do
  Broto e do que precisa de você.
- `molde.css` concentra a casca, a lista, a conversa, o painel e as páginas com navegação; as
  telas antigas herdam os tokens até serem refeitas.
- Um projeto de referência de chat de equipe (mesma licença que a nossa) segue só como referência, sem código copiado.

## Consequências

O próximo passo é trocar o que é do Gerenciador Local pelo que é nosso (o Broto já é o avatar; cores,
textos e detalhes do molde podem mudar). A lista agora precisa da última mensagem de cada
conversa: `conversasDe` traz `previa`, e o tempo real atualiza.
