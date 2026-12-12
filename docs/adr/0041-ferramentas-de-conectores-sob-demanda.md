# 0041. Ferramentas de conectores sob demanda

- Status: proposto
- Data: 2026-12-11
- Tarefa: #547 (a lista da ponte MCP do Claude Code fica para a #551)

## Contexto

O motor mandava ao modelo, em toda chamada, todas as ferramentas do agente. Na main de hoje são
52 nativas com cerca de 23 mil caracteres de definição. Cada conector ligado soma todas as dele,
sem limite: um conector de 60 ferramentas (tamanho comum num app de código) dobra a lista.

Medido no teste (`buscaFerramentas.test.ts`, mesma conta do `tamanhoDaLista`: nome, descrição e
esquema), 52 nativas mais um conector falso de 60:

| | caracteres | tokens (3,5 car./token) |
| --- | --- | --- |
| antes (tudo na lista) | 46.551 | ~13.300 |
| depois (nativas + `buscar_ferramentas`) | 23.756 | ~6.800 |

Queda de 49% com um conector; cresce com cada conector a mais, porque o depois fica parado em
~23,7 mil. A definição da busca custa 465 caracteres.

A documentação oficial da Anthropic sobre tool search
(platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool, lida em 11/12/2026) diz:

- cinco servidores MCP típicos chegam a ~55 mil tokens de definição e a busca costuma cortar mais
  de 85%, carregando 3 a 5 ferramentas por pedido;
- a escolha de ferramenta piora acima de 30 a 50 ferramentas;
- `defer_loading: true` tira a ferramenta do contexto, mas a definição continua indo no corpo de
  todo pedido; ao menos uma ferramenta não pode ser adiada;
- o ponto de `cache_control` vai na última ferramenta da lista (página "Tool use with prompt
  caching"). Nenhuma das duas páginas diz que uma adiada com `cache_control` dá erro; como a adiada
  fica fora do prefixo, um ponto de cache nela não faz sentido, e por isso o nosso fica na última
  carregada (não medido contra a API);
- toda ferramenta citada num `tool_reference` precisa estar na lista `tools` do pedido. Quando um
  conector sai entre a busca e a retomada, o motor tira a referência órfã do histórico (#563);
- a busca BM25 da própria API aceita consulta de até 500 caracteres; a nossa usa o mesmo teto e
  conta no máximo 20 termos (#563);
- adiadas ficam fora do prefixo do sistema; quando achadas, entram como `tool_reference` no
  histórico, então o prefixo cacheado não muda (página "Tool use with prompt caching");
- dá para usar busca própria: um `tool_result` com blocos `tool_reference`, e a API expande.

Esses números da Anthropic são deles; os nossos são os da tabela.

## Decisão

- **Quando:** só se o kit da execução passar de `FERRAMENTAS_LIMITE` (packages/config, padrão 60;
  0 desliga). Abaixo disso nada muda.
- **O que adia:** só ferramentas de conector (grupo `app:`). Nativas ficam sempre carregadas.
- **Busca única, nossa:** ferramenta nativa `buscar_ferramentas` com BM25 em memória sobre nome
  (peso 3), descrição e nomes e descrições dos parâmetros, sem acento, com palavra parecida
  valendo metade. Sem banco e sem rede. Devolve até 5 (no máximo 20).
- **Anthropic:** manda todas as ferramentas, as adiadas com `defer_loading`, e a busca responde com
  `tool_reference`. O ponto de cache vai na última ferramenta carregada. Não usamos a busca do
  servidor (`tool_search_tool_*`) porque ela devolve blocos `server_tool_use` e
  `tool_search_tool_result` que precisam voltar intactos no histórico, e o nosso histórico neutro
  (`historico.ts`) não guarda blocos de provedor. Com a busca nossa o histórico fica igual para
  todos os provedores e a troca para o cérebro de reserva continua funcionando.
- **OpenAI, Ollama, demo:** a lista leva as carregadas mais as já achadas. As achadas saem do
  próprio histórico (`referencias` no resultado da busca), então sobrevivem a aprovação, retomada
  e reinício sem estado novo.
- **Acesso, risco e aprovação:** a busca só olha o kit da execução, que já vem filtrado pelo acesso
  do agente (`ferramentasPara`: "nenhum" não entra; "ler" só traz as de leitura). A ferramenta
  achada é a mesma do kit, com o mesmo `nivel`, `risco`, categoria e passagem pela autonomia e pelo
  verificador. `buscar_ferramentas` é leitura, risco baixo, categoria conhecimento.
- **Claude Code (ponte MCP):** fora desta decisão; a lista da ponte segue inteira, sem a busca (#551).

## Efeito no cache de prompt

Medido no teste do motor com provedor Anthropic: a lista de ferramentas é idêntica, byte a byte,
em todas as voltas da execução, antes e depois da busca. O prefixo cacheado (ferramentas e
sistema) não é invalidado pela descoberta. A execução que não passa do limite manda a mesma lista
de antes, então o cache dela não muda.

Nos provedores sem adiamento nativo, cada busca que libera ferramenta nova muda a lista uma vez e
o prefixo daquele ponto em diante é regravado. Fica mais barato que mandar o conector inteiro em
toda volta, mas não é de graça. Isso não foi medido contra uma API de verdade (testes sem rede);
conferir `cache_read_input_tokens` numa conta real é o próximo passo.

## Consequências

- Menos contexto fixo e escolha melhor de ferramenta com muitos conectores.
- O modelo precisa de uma volta a mais para achar uma ferramenta de conector.
- Uma busca ruim pode esconder a ferramenta certa; as nativas nunca ficam escondidas.
- Mudar `FERRAMENTAS_LIMITE` muda a lista e invalida o cache das execuções seguintes, uma vez.
