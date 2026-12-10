# 0012. Equipe, cargos próprios e governança

- Status: aceito
- Data: 2026-12-10

## Contexto

Até aqui o time tinha três papéis fixos (dono, admin, membro) e um teto de gasto do workspace.
Com mais pessoas e mais agentes, faltava dizer quem cuida de cada agente, em que área ele
trabalha, a quem presta contas, quem pode o quê e quanto cada pessoa gasta. O `responsavelId`
já existia no agente, mas não decidia nada.

## Decisão

**A página Equipe substitui a de Agentes**, com cinco visões sobre os mesmos dados: Lista (com
mudanças em lote e desfazer), Organograma (por pessoa ou por setor, com arrastar e soltar),
Mapa (canais, quem cuida e quem pediu ajuda a quem no último dia), Setores e Governança e uso.

**Setor** é uma área com responsável, substituto e um agente supervisor. Escolher o supervisor
faz os agentes do setor responderem a ele. **Responde a** é um campo do agente que só organiza:
não dá permissão. O servidor recusa ciclos.

**O responsável manda de verdade.** Os pedidos de ok de um agente vão para quem cuida dele, para
o responsável e o substituto do setor e para quem tem "aprovar ações de qualquer agente". A
caixa de entrada e os e-mails seguem a mesma regra. Quem não decide vê o pedido, sem botões.

**Permissões finas no lugar de "só admin".** São 21, em cinco grupos. O cargo base "Todos" é
editável e vale para todo membro. Donos e admins têm todas. Cargos do time (Vendas, Líder de
área…) somam permissões, e ninguém dá o que não tem. Cada rota que era "só admin" agora pede a
permissão certa, e as que eram livres (criar agente, canal, rotina, editar wiki, revisar
memória) passaram a pedir uma que "Todos" já traz, para o time poder tirar.

**Exceções por canal** valem só ali, para mandar mensagens, chamar agentes e gerenciar o canal.
A exceção da pessoa ganha da do cargo (entre cargos, permitir ganha), que ganha da de "todos";
sem exceção, valem os cargos. Só o dono muda exceções de admins. **Quem pode falar** com um agente
é do agente: todo o time, só quem cuida dele, ou cargos e pessoas escolhidos.

**Uso por pessoa.** Cada execução guarda `pessoaId`: quem pediu, ou, numa rotina, quem cuida do
agente; um agente chamado por outro herda. O limite do mês vem da pessoa, senão do cargo (o mais
generoso), senão do padrão. Ao chegar nele, o trabalho novo para ou só avisa; aos 80% a pessoa
vê no Início e a auditoria registra.

As regras são funções puras em `@broto/tipos` (`permissoesDe`, `podeNoCanal`, `podeAprovar`,
`limiteDe`, `somaUsoPorPessoa`), usadas pelo servidor, pela demonstração e pela tela.

## Consequências

- Um membro que criava agentes, canais e rotinas continua criando: "Todos" já vem com isso.
- Uso por agente e auditoria passam a pedir "ver gastos" e "ver a auditoria".
- Execuções antigas não têm `pessoaId`; contam para quem cuida do agente.
- O limite olha o mês em curso pelo relógio do servidor, como o teto do workspace.
