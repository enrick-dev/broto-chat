# 0023. Gestão de pessoas, acessos e recursos pelo braço direito

- Status: aceito
- Data: 2026-12-10

## Contexto

O [ADR 0022](0022-braco-direito.md) deu ao agente principal a gestão de agentes, ajustes e
rotinas. Ficaram de fora máquinas, cofre, conexões, pessoas e cargos, porque têm segredo ou
mudam quem pode o quê. A pessoa pediu que entrassem também, com o mesmo esquema de proposta,
histórico e desfazer.

## Decisão

**Mesmo caminho, mais itens.** O item de gestão ganhou estes tipos:
- pessoas: `convidar_pessoa`, `alterar_pessoa` (papel, cargos, setores, o que vê) e `remover_pessoa`;
- cargos do time: `criar_cargo`, `alterar_cargo` e `apagar_cargo`;
- setores: `criar_setor`, `alterar_setor` e `apagar_setor`;
- cofre: `alterar_cofre` e `apagar_cofre`;
- apps: `alterar_conexao` (nome, ligar, desligar) e `apagar_conexao`;
- máquinas: `alterar_maquina` (nome) e `apagar_maquina`;
- e a máquina de um agente (`maquina` em `alterar_agente`).

Todos passam por `confereItem` e `aplicaItem` e viram uma linha do histórico com antes e depois.
Valem pela ferramenta, por proposta e pela tela. Itens que apontam para algo levam o nome do alvo
(`alvo`), para a proposta se ler sozinha mesmo se o alvo mudar de nome.

**Ferramentas.**
- Para ver: `ver_acessos` mostra pessoas, cargos e permissões, convites, cofre (só nomes), apps e
  máquinas.
- Para agir, uma ferramenta por área: `gerir_pessoas`, `gerir_cargos`, `gerir_setores`,
  `gerir_cofre`, `gerir_apps` e `gerir_maquinas`. Todas são de risco alto, na categoria "gestão do
  time", que pede ok no padrão.

**Permissões.** Cada item exige o que a tela exigiria:
- convidar pede `pessoas.convidar`;
- mudar ou tirar uma pessoa pede `pessoas.gerenciar`;
- cargos pedem `cargos.gerenciar`;
- setores pedem `equipe.organizar` (ou liderar o setor);
- o cofre pede `cofre.gerenciar`;
- apps pedem `apps.conectar`;
- máquinas pedem `maquinas.gerenciar`.

Duas regras a mais, que a tela também segue:
- **Ninguém dá o que não tem.** Um cargo novo, um cargo com mais permissões ou dar a alguém um
  cargo pedem que quem responde tenha cada permissão. Desfazer segue a mesma regra.
- **O papel de dono não passa pela gestão.** Ninguém vira ou deixa de ser dono por aqui. Só um dono
  muda o papel de alguém (admin ou membro). Um dono não é tirado do time pelo agente, e ninguém
  se tira por ele.

**Segredo nunca passa pelo agente.** O agente não lê nem muda:
- o valor, o login e o site de um item do cofre;
- o token e o endereço de um app;
- a chave de uma máquina.

Do cofre muda só nome, descrição, quem pode usar e validade. Mudar o endereço de um app poderia
mandar o token para outro servidor, por isso fica só na tela.

**Desfazer.**
- Alterações voltam ao valor de antes.
- Um convite ainda não aceito é cancelado.
- Quem saiu do time volta com o mesmo papel, cargos, setores e visão.
- Um cargo ou setor apagado volta (com outro id) para quem tinha e para os agentes que estavam nele.
- Cofre, app e máquina apagados **não voltam**: o segredo e a ligação se foram com eles.

**O que não tem volta só vai por proposta.** O agente não apaga sozinho um item do cofre, um app
ou uma máquina, nem com autonomia total. A ferramenta devolve o pedido para `propor_mudancas`,
e só uma pessoa aplica, pelo botão. Uma máquina na nuvem (VPS) só se apaga pela tela, porque
apagar a VPS no provedor é outra etapa, que pode falhar.

**Efeitos fora do banco.** Mandar o e-mail do convite, fechar e testar um app e desligar uma
máquina são ganchos (`GanchosGestao`) que o servidor preenche. Numa proposta, rodam só depois que a
transação gravou tudo, para não haver e-mail de convite de uma proposta que voltou atrás.

**A tela também entra no histórico.** Convites, papel, cargos e setores de pessoas, cargos,
setores, cofre (sem o valor), apps e máquinas mudados pela tela viram linhas do histórico, com o
mesmo desfazer. Quem não vê a auditoria só vê no histórico:
- os agentes que já vê;
- as rotinas;
- o que mudou nela mesma.

## Consequências

- "Crie um cargo Financeiro e dê para a Júlia", "convide a Marina", "desligue o app velho" e
  "tire o GitHub do Rui" viram ação ou proposta, com trilha completa.
- O braço direito cobre o workspace inteiro. O que continua só na tela: SSO, SCIM, chaves de IA,
  valores do cofre e credenciais de apps.
- Um agente com a gestão não ganha poder: continua preso às permissões de quem pediu, e o que
  não volta precisa de uma pessoa.
