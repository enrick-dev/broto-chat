# O produto e o sistema de design

> Nota de renome (10/12/2026, #41): o agente principal do produto, antes chamado Lia, passou a se chamar Seiva, para não confundir com a Lia da equipe de desenvolvimento. O histórico abaixo foi mantido como estava.

Resumo das decisões de produto tiradas das referências (chat de equipe, Gerenciador Local, Construct; ver
[pesquisa/concorrentes.md](pesquisa/concorrentes.md)).

## Princípios

1. **Agentes são colegas, não configurações.** Cada um tem nome, cor, cargo e uma conversa
   direta, como uma pessoa do time. Configurar é uma aba do perfil, não uma tela à parte.
2. **O que precisa de você vem primeiro.** Aprovações e perguntas aparecem no topo da lista e no
   início; nada mais disputa a atenção.
3. **Mostrar o trabalho sem poluir.** A resposta vem limpa; os passos ficam em "Como fiz",
   fechado por padrão.
4. **Local primeiro.** Um comando sobe tudo; os dados ficam numa pasta; funciona sem chave
   (modo demonstração) e com Ollama sem nuvem.
5. **Minimalismo com cor de papel.** A cor diz o estado; o resto é neutro (grafite).
6. **Nunca afirmar o que não se sabe.** No rastro, se o servidor não sabe quem iniciou a ação, ela fica `nao_registrado`; nunca vira "pessoa". O iniciador "meta" ainda não é preenchido, porque nenhum evento de meta registra o rastro hoje.

## Como os agentes trabalham sozinhos

O broto.chat segue as premissas de agentes sempre ligados, para qualquer provedor (ver
[pesquisa/agentes-sempre-ligados.md](pesquisa/agentes-sempre-ligados.md)):

- **Tudo que acorda um agente passa pela caixa de entrada dele**, sem repetir e em lote; um
  trabalho por agente de cada vez (ADR 0017).
- **O contexto fica barato**: sistema estável no cache, memória e cérebro como índice, o resto
  sob demanda (ADR 0018).
- **Autonomia de verdade sem liberar tudo**: o modo automático tem um verificador que barra o
  perigoso, e o agente procura outro caminho (ADR 0018).
- **Trabalho longo atravessa sessões** com plano, diário e item feito só depois de conferido
  (ADR 0018).
- **Rotina sem novidade não fala nada.**

## Cores por papel

| Papel | Uso | Nunca para |
|---|---|---|
| `atencao` (ouro, cor do Broto) | precisa de você, o próprio Broto | botões comuns, destaques decorativos |
| `principal` (claro no escuro) | botão principal, enviar, permitir | estado |
| `acento` (azul) | o que você escreveu (sua bolha), seleção, links | estado |
| `aoVivo` (azul) | trabalhando agora, menções | concluído |
| `pronto` (verde) | concluído, aprovado | |
| `risco` (laranja) | ação arriscada à espera | erro |
| `erro` (vermelho) | falhou, recusado | aviso |
| `ia` (violeta) | modelo, cérebro do agente | |
| `agendado` (ciano) | rotinas e retornos | |

Os valores ficam em `packages/tokens`, com tema escuro (padrão) e claro.

## Estrutura

A estrutura tem layout e jeito de uso conhecidos, com código e identidade nossos (ver ADR 0026, que substitui o 0009). A cara é própria: papel quente, a mensagem da pessoa em destaque e o acento só para foco:

- **Moldura**: fundo mais escuro em volta de tudo. Em cima, a **barra de abas**: recolher a
  lista (⌘B), uma aba por conversa aberta (Broto, nome · função), + para abrir outra (⌘K); à
  direita, o **cérebro do agente** (modelo e esforço, trocados ali) e o painel (⌘.).
- **Trilho de páginas** (esquerda), cada ícone com o nome embaixo: Conversas, Início, Caixa,
  Trabalho, Agentes, Biblioteca, Uso; embaixo, Loja, Ajuda, Ajustes e o Broto do time (estado do
  time e a conta). As abas de cima são só de conversas.
- **Um número só** para "precisa de você" (aprovações e revisões abertas): o mesmo no selo da
  Caixa, no Início, no menu do time e no filtro da Caixa. O resto é só um ponto de novidade.
- **Uma página, um cabeçalho**: título, a frase da página e as ações à direita; abas logo abaixo
  (Trabalho, Biblioteca, Loja, perfil do agente). A mesma coluna em todas as páginas.
- **Cartões neutros**: o estado vai num selo com ícone; o âmbar é só do que espera você, e o verde
  some do que só deu certo.
- **Cartão** com cantos arredondados, e dentro dele:
  - **Lista de conversas**: busca, + (novo agente, novo canal, agentes prontos), Todas / Não
    lidas, "Precisa de você" no topo e o resto por atividade. Cada item: Broto, nome, função em
    selo, data e a última mensagem (ou o passo que está fazendo). Recolhida, só os Brotos.
  - **Conversa**: suas mensagens à direita, em destaque, as dos outros à esquerda em superfície neutra; no canal,
    o Broto e o nome na cor dele. Passos num cartão que abre, arquivos com baixar e abrir.
    Embaixo, empilhados: "fulano precisa de você" (permitir, recusar, sempre permitir),
    "Trabalhando" e o campo em pílula (+, enviar ou parar).
  - **Painel do agente** (direita): Broto com lápis, nome, função e como trabalha (salvam ao sair
    do campo); Cérebro; Aparência; Regras (permissões, memória, rotinas, computador), cada uma
    numa subpágina do próprio painel.
- **Páginas com navegação própria** (Loja, Biblioteca, Trabalho, Configurações): menu à esquerda
  e uma coluna central.
- **Celular** (abaixo de 64rem): uma coluna; o trilho vira a barra de baixo e a lista abre pelo
  menu.

## Telas

| Tela | O que tem |
|---|---|
| Agentes | galeria com o Broto grande de cada agente, estado, cérebro e reserva, filtros, principal marcado |
| Caixa de entrada | pede você (aprovar ali mesmo, revisar), @menções, entregas, notas do cérebro que agentes mexeram e falhas; novos marcados, arquivar |
| Biblioteca | arquivos entregues (busca, filtro por agente, fixados no topo), habilidades (criar, editar, usar) e o cérebro do time (notas com tipo, resumo e seções, [[ligações]], sugestões dos agentes para revisar, saúde, regras e modelos Geral e Desenvolvimento, exportar para Obsidian) |
| Loja | agentes, habilidades e apps prontos para adicionar |
| Início | pedido rápido (vai para o principal), atalhos de habilidades, o time numa faixa, precisa de você, trabalhando agora, entregas, rotinas de hoje |
| Conversa | mensagens com cartões de aprovação (com o motivo do pedido), entrega, erro e pedido entre agentes ao vivo; threads; @menção chama agente no canal |
| Agente | visão, instruções, memória, acesso por grupo de ferramenta e por app, autonomia (modo próprio ou herdado, liberar por um tempo, regras e o efeito), cérebro (provedor, modelo, reserva, principal), computador (máquina, tela ao vivo com assumir e ampliar, arquivos), rotinas |
| Novo agente | página própria: Broto grande, cor, personalidade, nome, função, com o que ajuda, modelo e sugestões prontas embaixo |
| Trabalho | agora, tarefas em quadro, rotinas, agentes, entregas |
| Equipe | lista, organograma, mapa, pedidos entre agentes (andamento, taxa de resposta, tempo médio, falhas), setores (com autonomia), governança e uso |
| Configurações | geral (tema, "Como fiz"), autonomia (pontos de partida, modo, regras por categoria, teto, validade do pedido de ok, como fica cada agente), provedores, apps (conexões MCP com estado e ferramentas), máquinas (neste servidor, Docker, conectada, VPS na DigitalOcean ou Hetzner), cofre (logins e chaves), pessoas (o que cada um vê: todo o time, os seus setores ou só os seus agentes), login e SSO (OIDC por domínio, só pelo SSO, entrada automática, grupos viram cargos e setores), uso e custo (gráfico por dia), auditoria |

## O Broto vivo

Cada agente é um Broto, e o Broto mostra o que está acontecendo sem precisar de texto.

- **Personalidade:** cada agente tem cor e expressão de repouso (neutro, feliz, atento, curioso,
  animado, orgulhoso, tímido, desconfiado, entediado, sonolento), escolhidas ao criar e no perfil.
- **Estado:** pensando, trabalhando, esperando você, respondeu, falhou e dormindo aparecem no
  próprio Broto, em todas as telas.
- **Temperamento:** cada agente se mexe do seu jeito. Sai da expressão e do id, sem nada guardado:
  quanto se mexe, quais gestos prefere, quanto liga para o mouse. Dois agentes "curiosos"
  se parecem, mas não são iguais.
- **Gestos ociosos:** um agendador único sorteia gestos naturais (olhar, balançar, bocejar) no
  ritmo de cada Broto, no máximo 2 ao mesmo tempo. Nada em Broto pequeno (menos de 24 px), parado,
  fora da tela ou com movimento reduzido. De madrugada, mais bocejos.
- **Reações a eventos:** o que acontece com o agente vira gesto do catálogo (mensagem chegando,
  execução começando, ferramenta falhando, pedido de ok, entrega, tarefa feita, erro). Todos os
  Brotos do agente reagem juntos; um evento passa por cima do gesto ocioso, e há intervalo mínimo
  para não virar metralhadora. Em entrega e tarefa feita, um ou dois outros Brotos dão uma espiadinha.
- **Ponteiro:** parar o mouse sobre o card faz só aquele Broto reagir, conforme o temperamento.
  Só com mouse, nunca em tela de toque.
- **Interação:** os Brotos grandes (galeria, perfil, conversa, faixa do time, vazios) ficam
  atentos com o ponteiro em cima, pulam de alegria no clique, ficam mais animados a cada clique
  seguido e gostam de carinho (passar o ponteiro de um lado para o outro).
- **Conversa:** enquanto você escreve, o Broto do agente olha para o campo e presta atenção; ele
  pensa num balão com reticências antes de responder; a conversa vazia começa com um oi.
- **Entrar:** o Broto olha o campo que você preenche, desvia o olhar da senha, fica triste com
  erro e acena quando entra.
- **Trilho:** o Broto do logo resume o time: esperando seu ok, trabalhando, ou dormindo de
  madrugada.
- **Custo:** Brotos pequenos (até 40 px) desenham sem desfoque e a 30 quadros; fora da tela
  param de desenhar. Com movimento reduzido não há pulos.

## O que veio de cada referência

- **Gerenciador Local:** agentes como galeria de mascotes grandes, com personalidade e reações; configurações do agente ao lado da conversa;
  modelos de reserva; uso com custo em destaque e gráfico diário; loja de agentes prontos.
- **Grok Bot:** agente principal que sabe o que os outros fizeram; habilidades chamadas com `/`;
  memória por agente que você revisa; rotinas por horário ou por evento (webhook); nome que já
  sugere o papel ao criar; primeiros pedidos sugeridos; atalhos de teclado (⌘/).
