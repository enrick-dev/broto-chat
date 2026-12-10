# 0014. Autonomia em camadas: modo, regras por categoria e teto

- Status: aceito
- Data: 2026-12-10

## Contexto

O broto.chat é feito para os agentes trabalharem sozinhos. Até aqui havia uma regra só por
workspace (pedir ok para o arriscado, para tudo que escreve, ou para nada) e uma lista de
ferramentas "aprovadas sempre" por agente. Isso não serve para uma empresa com vários setores:
o financeiro quer que nenhum pagamento saia sem ok, o time de produto quer liberar tudo, um
agente novo precisa de rédea curta, e o admin quer garantir que ninguém deixe o próprio setor
100% solto.

Olhamos como o Claude Code resolve o mesmo problema: modos como linha de base e regras de
permitir, perguntar e negar por ferramenta, avaliadas na ordem negar → perguntar → permitir.
A regra que nega bloqueia em qualquer modo.

## Decisão

**Três camadas: workspace, setor e agente.** Em cada uma há um modo e regras. O modo vem da
camada mais específica que o definiu (o agente vence o setor, que vence o workspace). O
workspace tem um teto: quem pedir mais do que ele permite fica no teto.

**Quatro modos**, do mais vigiado ao mais livre: Supervisionado (pede tudo, menos ler o que é do
time), Cuidadoso (pede o que muda algo), Equilibrado (pede o que tem risco médio ou alto) e
Autônomo (não pede nada). "Liberar tudo" é Autônomo sem regras.

**Regras por categoria de ação ou por ferramenta.** As categorias são dinheiro, mensagens para
fora, apagar, senhas e chaves, terminal, tela e navegador, internet, apps, outros agentes,
arquivos, tarefas e conhecimento. A categoria de uma ferramenta vem do nome primeiro (refund,
send, delete pesam mais) e depois do grupo. Por isso uma ferramenta nova de um app conectado já
cai na categoria certa.

**Ordem de decisão.** Uma regra de negar ou de perguntar de qualquer camada vence tudo, e o
setor e o agente não desfazem o que o workspace trava. Depois vem "liberado sempre" do agente,
depois uma regra de permitir (da mais específica para a mais geral) e por fim o modo. Ação que
só uma pessoa pode fazer (digitar um segredo) pede sempre.

**Modo temporário.** Qualquer camada pode ficar autônoma por 1 hora, 4 horas ou até o fim do
dia e volta sozinha.

**Pedido de ok que vence.** O workspace escolhe quanto tempo um pedido espera antes de virar
recusa. O agente segue sabendo o que faltou.

**Explicar sempre.** Todo pedido de ok guarda o motivo ("Regra do workspace: Dinheiro → sempre
pedir ok", "Modo cuidadoso de Ana (muda algo)"). "Aprovar e liberar sempre" só aparece quando
nenhuma regra de perguntar está no caminho. A tela mostra o efeito de cada camada (o que o
agente faz sozinho, o que pede, o que nunca faz) e uma tabela de todos os agentes com as
categorias sensíveis.

**Permissão própria.** Mudar a autonomia de setor e agente pede "Mudar a autonomia". A do
workspace pede "Ajustes do workspace". Cuidar de um agente não basta.

## Consequências

- O mesmo motor serve ao usuário solo (um clique em "Liberar tudo") e à empresa com centenas de
  agentes (teto e regras centrais, exceções por setor).
- A decisão é uma função pura em `@broto/tipos` (`decide`): motor, servidor, demo e tela dão a
  mesma resposta.
- Os ajustes antigos (`aprovacoes`) são convertidos na leitura: "nada" vira Autônomo sem regras.
