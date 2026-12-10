# 0022. O braço direito: o agente principal gere o time, com histórico e desfazer

- Status: aceito
- Data: 2026-12-10

## Contexto

O agente principal respondia no Início e resumia o que os outros fizeram, mas não mexia em
nada. A pessoa quer que ele seja uma IA global do workspace, que:
- muda ajustes;
- cria e altera agentes;
- agenda rotinas para os outros;
- faz propostas e manda os outros trabalharem.

Tudo com auditoria e histórico de alterações.

## Decisão

**Ferramentas de gestão** num grupo de acesso novo, "Gestão do time".
- Para ver: `ver_time`, `ver_agente` e `historico_de_mudancas`.
- Para agir: `criar_agente`, `alterar_agente`, `alterar_ajustes`, `agendar_rotina_para`, `mandar_fazer` e `propor_mudancas`.

O agente principal tem esse acesso sem precisar marcar nada (`acessoEfetivo`); os outros só se
alguém der. Dar a gestão a outro agente pede a permissão de mudar os ajustes.

**Nunca mais do que a pessoa.** O agente age em nome de quem pediu (numa rotina, de quem cuida
dele) e cada mudança exige a permissão que a tela exigiria dessa pessoa:
- `agentes.criar` para criar um agente;
- `agentes.editar` (ou ser quem cuida do agente) para mudar um agente;
- `autonomia.gerenciar` para mexer em autonomia;
- `workspace.ajustes` para mudar ajustes;
- `rotinas.criar` para criar rotinas.

Os dados que vêm do modelo são limpos campo a campo: só campos conhecidos, com tipo e tamanho
certos, e nomes de agentes e setores conferidos.

**Autonomia.** As ferramentas que mudam caem numa categoria nova, "Gestão do time" (sensível).
- No padrão de um workspace novo, ela pede ok.
- No modo automático, o verificador barra quando o pedido não fala de agente, ajuste ou rotina.
- Ver o time e propor nunca pedem ok, porque propor não muda nada.

**Um histórico só** (`mudancas`). Cada mudança guarda:
- o que mudou (alvo e ação) e só os campos que mudaram, com antes e depois;
- quem fez e em nome de quem;
- de qual execução ou proposta veio, e o motivo.

Entram aí as mudanças do braço direito, das propostas aplicadas e das feitas por pessoas na tela
(agentes e ajustes). O SSO fica de fora, porque tem segredo e tela própria.

**Desfazer** volta o valor de antes, e a volta também entra no histórico:
- um agente criado vai para o arquivo;
- uma rotina criada é apagada.

Se o mesmo campo mudou de novo depois, é preciso desfazer a mais nova primeiro. Desfazer pede a
mesma permissão que fazer. Dá para desfazer pelo cartão da mudança na conversa ou em Ajustes ›
Histórico de mudanças.

**Propostas.** Várias mudanças com um porquê, para uma pessoa aplicar ou recusar de uma vez.
- Aparecem na conversa e em "Pede você".
- Aplicar confere tudo com as permissões de quem clica e aplica numa transação: ou entra tudo,
  ou nada.
- Dois cliques não aplicam duas vezes.

**Mandar fazer** cria uma tarefa já começada na caixa de entrada do outro agente. O resultado
aparece na conversa direta dele com quem pediu.

## Consequências

- "Crie um agente de atendimento", "deixe o Max no automático" e "baixe o custo do Rui" viram
  ação ou proposta, com trilha completa.
- Toda configuração tem um passado consultável e reversível, venha de pessoa ou de agente.
- A auditoria continua registrando cada passo (`gestao.*`).
- Máquinas, cofre, conexões, pessoas e cargos ficaram fora nesta primeira versão. Entraram
  depois, com regras próprias, no [ADR 0023](0023-gestao-de-pessoas-acessos-e-recursos.md).
