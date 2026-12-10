# 0018. Contexto barato, modo automático, trabalho longo e skills abertas

- Status: aceito
- Data: 2026-12-10

## Contexto

Para trabalhar sozinho por horas, um agente precisa de quatro coisas que o motor ainda não tinha
direito: um contexto que não fica caro a cada volta, um jeito de agir sem esperar uma pessoa e
sem liberar tudo, um estado que atravesse sessões e uma forma de levar o que sabe fazer para
outros agentes. Ver [pesquisa](../pesquisa/agentes-sempre-ligados.md). Tudo aqui vale para
qualquer provedor.

## Decisão

**Prefixo estável.** O sistema do agente não leva mais hora nem novidades do time. Isso vai no
primeiro turno, com a conversa. O mesmo agente tem o mesmo sistema de uma execução para outra,
e o prefixo cabe no cache do provedor. No Anthropic, três pontos de cache: o fim das
ferramentas, o fim do sistema e o último turno (cada volta do laço relê o histórico do cache).
A conta de custo usa equivalentes de entrada: gravar no cache vale 1,25×, ler vale 0,1×. OpenAI
faz o cache de prefixo sozinho.

**Memória como índice.** Até 2.400 caracteres a memória vai inteira. Passou disso, vão as mais
recentes e uma linha dizendo quantas ficaram de fora; `buscar_memoria` acha o resto. Curadoria na
escrita: `memorizar` não duplica o que já sabe (igual sem acento e pontuação, ou uma contém a
outra) e fica com a versão mais completa.

**Modo automático.** Um quinto modo, entre "Equilibrado" e "Autônomo". Nada espera uma pessoa:
um verificador olha cada ação que escreve ou tem risco.
- Por regras (padrão, grátis): barra comandos destrutivos e o que é sensível sem o pedido pedir
  (dinheiro, apagar, mensagem para fora, segredo).
- Pelo modelo do agente (opcional): as regras primeiro, depois uma chamada curta, sem
  ferramentas, que responde PERMITIR ou BARRAR. Se falhar, valem as regras.
- O verificador vê só o pedido e a ação, nunca o que as ferramentas devolveram. Uma instrução
  escondida numa página ou num e-mail não libera nada.
- Barrado, o resultado volta ao agente, que procura outro caminho. Três bloqueios seguidos ou
  20 numa execução viram pedido de ok, não trava. Cada bloqueio vai para a auditoria.
- As regras de perguntar e negar continuam valendo antes do verificador.

**Rotina silenciosa.** Rotina sem nada novo responde `[[silencio]]`: a execução termina pronta
e nada é postado.

**Trabalho longo.** A tarefa guarda um plano (itens com feito e como foi conferido) e um diário
de progresso. Ferramentas: `planejar`, `marcar_item` (exige dizer como conferiu) e
`registrar_progresso`. A sessão começa pelo plano e pelas últimas entradas do diário, com a
rotina: um item por vez, conferir antes de marcar, registrar antes de parar, deixar limpo. Com
item aberto, o agente volta sozinho (um evento `continuar` na caixa) até 8 vezes; a verba do mês
segue barrando. Sem item aberto ou no limite, a tarefa vai para revisão. A pessoa pode desligar
"Continuar sozinho" e, ao começar de novo, as voltas zeram.

**Delegação mais clara.** `chamar_agente` ganhou `formato` (como a resposta volta) e `limites`
(o que fica de fora). A descrição ensina a dimensionar: o que dá para fazer em poucos passos,
faz sozinho; um assunto, um agente; partes independentes, vários na mesma volta; resultado
longo vira arquivo.

**Skills abertas.** Habilidades importam e exportam SKILL.md (padrão aberto de Agent Skills):
`name`, `description` e as instruções em Markdown. Só o arquivo principal; scripts e anexos de
uma skill ficam de fora. A revelação progressiva já existia: o índice vai no sistema e os passos
vêm com `usar_habilidade`.

**Baixar dentro do visualizador.** Arquivos gerados na tela (cérebro em .zip, agente em .json,
SKILL.md) saem pela capacidade `downloads` quando a página roda no visualizador de artifacts, e
pelo link de sempre fora dele.

## Consequências

- Execuções seguidas do mesmo agente reaproveitam o cache: o custo de entrada cai bastante em
  agentes com muitas ferramentas.
- O modo automático é o ponto de partida natural para quem quer autonomia sem liberar tudo.
- Um trabalho de várias horas atravessa sessões sem depender da memória da conversa.
- Ficam para depois: curadoria periódica da memória por modelo, avaliador separado nas tarefas
  longas e uma tela de traço de cada volta.
