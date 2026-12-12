# 0047. Confiança em ferramentas de apps MCP: anotações não decidem e a definição fica presa por impressão

- Status: proposto
- Data: 2026-12-12
- Tarefa: #718 (a tela é a #720)

## Contexto

Ferramentas de apps MCP chegam com a definição que o servidor do app manda: nome, descrição, esquema e
anotações (`readOnlyHint`, `destructiveHint`). O motor usava essas anotações como verdade para três
decisões de segurança: liberar a ferramenta para quem tem acesso "ler" no app, classificar a chamada como
leitura (`nivel`) e baixar o risco. Leitura também não abre registro de efeito, então uma retomada pode
repetir a chamada.

A especificação do MCP diz que o cliente deve tratar as anotações como não confiáveis, salvo de servidor
confiável. Um servidor de app é de fora: pode estar errado, ser comprometido ou mudar as definições depois
de ligado. Hoje as definições são relistadas a cada teste ou entrada, sem aviso, e o "liberar sempre" do
agente guarda só o nome da ferramenta.

## Decisão

1. Anotação do servidor não decide nada de segurança. Toda ferramenta de app entra como escrita
   (`nivel: 'escrever'`) e risco médio; com `destructiveHint`, risco alto. A anotação só pode subir o risco,
   nunca baixar, e não libera a ferramenta para acesso "ler". Ela segue visível na tela como sugestão.
2. Só leitura é decisão da pessoa. Quem cuida do app marca uma ferramenta como só leitura; aí ela vale como
   leitura (acesso "ler", risco baixo). Marcar e desmarcar entram no registro de auditoria com quem, quando,
   qual ferramenta e qual impressão.
3. Cada ferramenta guarda uma impressão (SHA-256) da definição inteira que o servidor mandou: nome, título,
   descrição completa (antes do corte de tamanho), esquema e anotações, em JSON com chaves ordenadas. A
   impressão é calculada no motor ao listar.
4. Ao relistar, ferramenta com impressão diferente conta como alterada: a marcação de só leitura e o
   "liberar sempre" dela deixam de valer, e o motor avisa que o app mudou aquela ferramenta. A pessoa revê e
   marca de novo.
5. O "liberar sempre" de ferramenta de app guarda o nome junto da impressão. A conferência fica no motor:
   ele só repassa ao `decide` os nomes cuja impressão bate com a definição atual. O `decide` de
   `packages/tipos` não muda.
6. Chamada de ferramenta de app que não foi marcada como só leitura abre registro de efeito, como qualquer
   escrita, e não repete na retomada.

## Consequências

- Na subida, as ferramentas de apps já ligados passam a valer como escrita de risco médio, e o "liberar
  sempre" antigo de ferramenta de app, que não tem impressão, é tratado como alterado e cai uma vez.
  Agentes com acesso "ler" num app ficam sem ferramentas dele até a pessoa marcar as de leitura. Vale avisar
  na nota da versão.
- Mais pedidos de ok no modo Equilibrado e no Cuidadoso para apps, até a pessoa marcar o que é leitura.
- Mudança de definição deixa de passar em silêncio.
- Ferramentas nativas do broto não mudam: o nível e o risco delas são do nosso código.
- O texto do PR, dos commits e dos testes descreve só o endurecimento; detalhes de exploração ficam fora do
  repositório.

## Limites conhecidos

- A impressão do "liberar sempre" é a do momento do pedido (a que a pessoa viu). Se a definição mudou até o clique, aprova só desta vez e não grava o "sempre".
- Marcar ou desmarcar só leitura exige a impressão atual no corpo; impressão velha dá 409 e o aviso "O app mudou" só some quando ela foi conferida.
- Se o servidor voltar da definição A para B e depois para A, o "sempre" de A volta a valer: é o que a pessoa aprovou.
- A janela de troca de definição ("rug pull") é o intervalo entre duas chamadas de `listTools`, porque a execução chama a ferramenta pelo nome.
- Na subida, as ferramentas já ligadas ganham impressão e aparecem como "alteradas" uma vez.
