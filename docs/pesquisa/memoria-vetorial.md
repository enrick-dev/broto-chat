# Memória por busca vetorial (sqlite-vec) — pesquisa da issue #15

Data: 2026-12-10. Autor: Bruno (backend). Princípio de partida: **local primeiro**, nada de memória saindo da máquina sem a pessoa escolher.

## Hoje
- Cada agente tem linhas em `memorias` (texto curto, estado `ativa`). O motor injeta **todas as ativas** no prompt (`motor.ts`, `this.db.memorias(agente.id, 'ativa')`) e existe curadoria que junta e remove repetidas.
- A busca que já existe é por texto: FTS5 com `bm25` nas notas do cérebro (`buscaCerebro`) e `buscaNaConversa`.
- Funciona bem com dezenas de memórias. O custo cresce com o número delas (tokens por execução) e a curadoria só adia o problema.

## O que testei (Mac arm64, Bun 1.4.5)
1. `sqlite-vec@0.1.9` (npm; o binário nativo do Mac pesa ~168 KB) carrega no `bun:sqlite`, cria `vec0` e responde KNN (`where emb match ? and k = 1`). Funcionou.
2. **Só funciona se o Bun usar um SQLite com extensões**: no SQLite do sistema do macOS `load` falha com "This build of sqlite3 does not support dynamic extension loading". Foi preciso `Database.setCustomSQLite('/opt/homebrew/opt/sqlite/lib/libsqlite3.dylib')`, ou seja, depende do Homebrew na máquina da pessoa. No Linux funciona direto; no Windows não testei.
3. Varredura bruta em JS (produto escalar em `Float32Array`): 10 mil memórias com 768 dimensões levam ~10 ms e 31 MB. Memória por agente fica muito abaixo disso.

## De onde vêm os vetores (o ponto mais importante)
| Fonte | Local? | Observação |
|---|---|---|
| Ollama (`nomic-embed-text` etc.) | sim | não está instalado por padrão; detectar `localhost:11434` |
| API da OpenAI (`text-embedding-3-small`) | não | o texto da memória sai da máquina; só se a pessoa ligar |
| Modelo dentro do processo (transformers.js) | sim | centenas de MB e CPU; pesado para o app |

Segredos nunca passam pelo modelo: memórias com cara de segredo (chave, senha) não devem ser embutidas nem enviadas a nenhuma API.

## Recomendação
1. **Não adotar sqlite-vec agora.** A dependência nativa quebra no macOS padrão e complica o empacotamento (o servidor é um `bun build` com a extensão fora do bundle). Para o tamanho real de memória por agente, varredura bruta basta.
2. **Interface `Indice` no motor** (`indexa(memoriaId, texto)`, `busca(agenteId, consulta, k)`), com duas implementações: a bruta (vetores em BLOB `float32` numa tabela `memorias_vetor`, cosseno em JS) e, se um dia passar de ~50 mil vetores, sqlite-vec atrás da mesma interface com fallback para a bruta quando a extensão não carregar.
3. **Busca híbrida**: FTS5 (bm25) + vetorial, fusão por RRF. O FTS continua sendo o único caminho quando não há provedor de embeddings (demo, sem Ollama, sem chave), então nada piora.
4. **Provedor de embeddings opt-in**, no config: padrão desligado; Ollama detectado fica como sugestão; API externa só por escolha explícita, com aviso do que sai da máquina.
5. **Uso no prompt**: abaixo de ~30 memórias ativas segue injetando tudo; acima disso injeta as top-k mais relevantes para o pedido + as marcadas como fixas, e expõe a ferramenta `lembrar_buscar` para o agente buscar mais.
6. Memória nova entra no índice em segundo plano (fora do caminho da resposta, como o resumo de conversa); trocar de modelo de embedding reindexa tudo (guardar `modelo` e `dims` por vetor).

## Passos propostos (issues separadas, depois de a Paula aceitar)
1. Tabela `memorias_vetor` + migração (`@dev1`) e a interface `Indice` com busca bruta + testes (`@dev4`).
2. Provedor de embeddings (Ollama/OpenAI-compatível) em `packages/motor/provedores` e opção em `packages/config` (`@dev4`).
3. Busca híbrida + corte por relevância no prompt + ferramenta de busca (`@dev4`).
4. Ajuste na tela de memória para mostrar "indexada / sem índice" (`@dev2`, depois do design).
5. ADR 0026 com a decisão (precisa do aval do Enrick: custo/rumo, porque muda para onde o texto das memórias vai).

## Fontes
- Documentação do sqlite-vec para Bun (alexgarcia.xyz/sqlite-vec/js.html): `Database.setCustomSQLite` no macOS.
- Testes locais descritos acima.
