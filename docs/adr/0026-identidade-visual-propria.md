# 0026. Identidade visual própria

- Status: aceito
- Data: 2026-12-10
- Substitui: [0009](0009-molde-do-gerenciador-local.md)

## Contexto

O ADR 0009 refez a interface no molde do Gerenciador Local (moldura escura, grafite neutro, bolha
da pessoa em azul) e já dizia que o próximo passo era trocar o que ainda era do molde pelo que é
nosso. A issue #19 auditou a interface e a Duda entregou a spec com tokens próprios. Daqui em
diante a referência é só de experiência de uso; a cara é do broto.chat.

## Decisão

- **Papel quente.** O fundo e as superfícies saem do grafite frio para tons de papel quente, com
  o tema escuro como variação do mesmo papel (não um preto neutro). Os valores ficam só em
  `packages/tokens`.
- **A mensagem da pessoa é a principal.** O que a pessoa escreve ganha o destaque da conversa
  (cor e peso); as mensagens dos agentes ficam em superfície neutra, sem competir.
- **Acento só para foco.** O acento deixa de colorir bolhas e botões em geral e marca apenas
  foco, seleção e o próximo passo. O âmbar continua sendo só do que espera a pessoa, e o ouro, do
  Broto.
- **Componentes e textos nossos.** Nada de molde visual copiado: componentes próprios sobre os
  tokens, texto em português, curto, sem travessão longo, e nomes de agente como nomes de gente.
- O layout e o jeito de usar (casca, trilho de páginas, lista de conversas, painel do agente)
  seguem como descritos em `docs/produto.md`; muda a identidade, não a estrutura.
- Nenhuma referência é citada pelo nome na interface.

## Consequências

- O ADR 0009 passa a "substituído por 0026" (o texto dele fica, só muda o status).
- O front (issues encadeadas da #19, para @dev2 e @dev5) só começa com o "design aprovado" e o PR
  de front precisa do ok visual da Duda.
- `molde.css` e os tokens `moldura`, `fundo`, `superficie`, `elevada`, `bolha` e `acento` serão
  revistos pela issue de front; até lá o código atual continua valendo.
- Contraste continua obrigatório nos dois temas (AA no texto), conferido nos testes de tokens.
