# 0033. Memória com busca por similaridade local

- Status: proposto
- Data: 2026-12-11

## Contexto

`buscar_memoria` contava palavras em comum. Quem pergunta "que bebida ela prefere?" não achava
"gosta de café". Busca vetorial resolve, mas nada pode sair da máquina (local primeiro) e um
agente somente local nunca fala com a nuvem (ADR 0028).

## Decisão

- Embeddings só pelo Ollama (`POST /api/embed`), no `OLLAMA_URL` já usado pelo motor. Modelo em
  `MEMORIA_EMBEDDING_MODELO` (padrão `nomic-embed-text`). Desligado por padrão
  (`MEMORIA_EMBEDDINGS=ligado` liga).
- Vetores só na memória do processo, por agente, com id e hash do texto. Sem tabela nova. Ao
  reiniciar, recalculam na primeira busca. No máximo 500 lembranças (as mais recentes) por busca.
- Qualquer falha (Ollama fora, modelo ausente, tempo) devolve a busca por palavras de antes, sem erro.
- Agente somente local, ou com provedor Ollama, só vetoriza se o endereço for desta máquina ou de
  rede privada. Nenhuma chamada a provedor de nuvem.

## Consequências

- Custo: uma chamada local por lembrança nova ou alterada e uma por busca.
- Persistir os vetores (tabela) fica como passo seguinte, com o dono do banco.
