# O produto e o sistema de design

Resumo das decisões de produto tiradas das referências (agentes.chat, Gerenciador Local, Construct; ver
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
5. **Minimalismo com cor de papel.** A cor diz o estado; o resto é neutro.

## Cores por papel

| Papel | Uso | Nunca para |
|---|---|---|
| `atencao` (ouro, cor do Broto) | precisa de você, o próprio Broto | botões comuns, destaques decorativos |
| `principal` (neutro) | botão principal | estado |
| `aoVivo` (azul) | trabalhando agora, menções | concluído |
| `pronto` (verde) | concluído, aprovado | |
| `risco` (laranja) | ação arriscada à espera | erro |
| `erro` (vermelho) | falhou, recusado | aviso |
| `ia` (violeta) | modelo, cérebro do agente | |
| `agendado` (ciano) | rotinas e retornos | |

Os valores ficam em `packages/tokens`, com tema escuro (padrão) e claro.

## Estrutura

- **Trilho** (esquerda): Início, Trabalho, Agentes; embaixo, Configurações e a conta.
- **Lista**: busca (⌘K), "Precisa de você", Agentes (diretas), Canais.
- **Centro**: a conversa ou a tela aberta. **Painel** à direita: thread, detalhes do canal ou
  do agente.
- **Celular** (abaixo de 64rem): uma coluna, barra inferior com as mesmas seções.

## Telas

| Tela | O que tem |
|---|---|
| Início | pedido rápido para um agente, precisa de você, trabalhando agora, entregas, rotinas de hoje |
| Conversa | mensagens com cartões de aprovação, entrega e erro; threads; @menção chama agente no canal |
| Agente | visão, instruções, acesso por grupo de ferramenta, cérebro (provedor e modelo), computador (arquivos), rotinas |
| Novo agente | começar do zero ou de um modelo (atendimento, dev, pesquisa, financeiro, vendas, QA) |
| Trabalho | agora, tarefas em quadro, rotinas, agentes, entregas |
| Configurações | geral (tema, regra de aprovação, "Como fiz"), provedores, pessoas, uso, auditoria |
