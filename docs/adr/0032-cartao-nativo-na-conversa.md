# 0032. Cartão nativo na Conversa: catálogo fechado, esquema no servidor e ação idempotente

- Status: proposto
- Data: 2026-12-11

## Contexto

Hoje a Seiva responde só em texto. Quando ajudar mais que texto, ela devolve um cartão de um catálogo
fechado nosso (spec de tela e design aprovado na issue #284). O cartão é conteúdo que vem do modelo
e é desenhado na tela, e um botão do cartão pode mandar algo ao motor. Por isso o formato é decisão
de segurança: segredo nunca passa pelo modelo (ADR 0011), nunca mais do que a pessoa, tudo deixa
rastro (ADR 0014). Só a experiência vem de referência externa; formato e código são nossos.

## Decisão

**Catálogo fechado.** v1 tem dois tipos: `tabela` e `resultado_tarefa`. Cada um tem esquema
próprio e versão (`v: 1`). Tipo fora do catálogo é recusado, nunca desenhado "do jeito que der".
Componente novo entra só com ADR (ou emenda a este) e esquema, teste e spec de design.

**Sem HTML.** Todo texto do cartão é texto puro, desenhado pela tela com componentes e tokens
nossos. Sem HTML, Markdown com HTML, estilo, script, iframe, imagem remota ou link que carregue
algo sozinho. Endereço só em ação `abrir` (https ou rota interna), e abre por clique da pessoa.

**Esquema validado no servidor.** O servidor valida o cartão antes de gravar e antes de mandar à
tela, com limites duros: no máximo 20 colunas, 200 linhas, 500 caracteres por célula, 8 ações, cartão
até 64 KB. Campo desconhecido é descartado, cartão inválido vira mensagem de texto com aviso curto
(nunca quebra a Conversa). A tela revalida (defesa em profundidade) mas não é a única barreira.

**Filtro de segredos.** Todo texto do cartão passa pelo `redige` antes de gravar e antes de ir à
tela e a outro agente. Valor suspeito vira `[oculto]`. O limite é o mesmo do `redige` (ADR 0031):
segredo sem nome nem formato conhecido pode passar; por isso cartão nunca recebe valor do cofre.

**Origem definida pelo motor.** O selo de origem (valor da pessoa, dado buscado, resultado
calculado, exemplo) é campo que só o motor preenche, a partir de como o dado entrou. O modelo
pode pedir um cartão, mas o campo `origem` que ele manda é ignorado e substituído. Assim o modelo
não pode rotular como "valor da pessoa" algo que inventou.

**Ação idempotente com `cartao_id`.** Cada cartão tem `cartao_id` gerado pelo servidor (não pelo
modelo) e cada ação tem `acao_id` dentro dele. Ação é só um nome do conjunto fixo
(`abrir`, `aprovar`, `ver_na_tela`), nunca comando, rota ou código vindo do cartão. A tela envia
`{cartao_id, acao_id}`; o servidor busca o cartão gravado, confere workspace, pessoa e permissão do
setor, e executa o que **ele** gravou. Repetir o mesmo par (duplo clique, reenvio, reconexão) não
repete o efeito: devolve o resultado da primeira vez. Cartão já resolvido ou expirado recusa.
Sem estado no cliente que mude o efeito.

**Nada se envia sozinho.** Filtrar e ordenar a tabela é local, na tela. Só botão com nome de ação
manda algo ao motor. `aprovar` não executa direto: leva ao cartão de aprovação da #166 e ao
"Segurar para aprovar" da #198, com a autonomia da pessoa valendo como sempre.

**Rastro.** Gravam-se `cartao.criado`, `cartao.recusado` (esquema inválido, sem conteúdo) e
`cartao.acao` (quem, qual ação, resultado), sem o conteúdo do cartão.

## Consequências

- O modelo escolhe e preenche dados, mas não escolhe origem, ação nem código. A superfície de
  ataque (XSS, injeção por texto do modelo, ação forjada) fica pequena e testável.
- Cartão a mais exige ADR e esquema; é de propósito, para o catálogo não virar HTML livre.
- Teste obrigatório no servidor: tipo desconhecido, limites, HTML e script no texto vindo como texto,
  `origem` do modelo ignorada, segredo ocultado, ação repetida sem efeito duplo, ação de outro
  workspace ou setor recusada. Sem rede e sem banco externo.
- Comparação de opções e outros componentes ficam para depois, cada um com seu ADR.
- Implementação: servidor e motor em issue nova do @dev1 (validação, `cartao_id`, ação, rastro);
  tela na #284 (@dev5). Revisão de segurança do PR do servidor é do @dev6, por tocar execução de ações.
