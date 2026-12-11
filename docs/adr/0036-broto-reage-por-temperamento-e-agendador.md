# 0036. O Broto reage por temperamento, com agendador único e prioridade

- Status: proposto
- Data: 2026-12-11

## Contexto

O mascote tem 59 reações, `semente` por agente e chapéus 3D (PR #182). Mas na lista todos os
Brotos piscavam e olhavam juntos, e quase nenhum evento da plataforma virava reação. A decisão
de quando reagir é da plataforma, não do mascote. O briefing da #416 descreve o problema e o
mapa de eventos.

## Decisão

- **Temperamento calculado, não guardado.** `temperamento(agenteId, expressao)` é função pura e
  memorizada (`apps/web/src/ui/temperamento.ts`): perfil base da expressão, variado por um
  sorteio estável (hash FNV-1a do id): intervalo ±20%, pesos ±30%, até duas manias zeradas, no
  mínimo três gestos ociosos. Sem campo novo, sem migração.
- **Agendador único** (`ui/agendador.ts`) para a página: um `setTimeout` para o próximo prazo,
  nunca `requestAnimationFrame`. No máximo 2 Brotos em gesto ocioso ao mesmo tempo; primeiro
  prazo com atraso de 0 a 6 s. Não registra Broto menor que 24 px; não reage congelado, fora da
  tela, com a aba escondida ou com movimento reduzido. Só `parado` e `esperando` recebem gesto
  ocioso. De madrugada `boceja` e `cochila` pesam mais.
- **Um ponto de entrada, `reage`** (`ui/Broto.tsx`), com prioridade (`evento` > `ponteiro` >
  `ocioso`), intervalo mínimo (mesma reação no mesmo agente a cada 8 s; evento no mesmo agente a
  cada 1,5 s) e troca pelo temperamento. Evento vai a todos os Brotos do agente; gesto ocioso e de
  ponteiro, a um só (`so`).
- **Ponteiro** só com `(hover: hover)`, no card do agente, com pausa de 600 ms e chance do
  temperamento.
- **Eventos do SSE** passam por `uma(chave, valor, …)`, para o reenvio ao reconectar não repetir
  o gesto.
- **Privacidade.** O texto digitado só é lido no navegador para escolher o gesto (regex para riso
  e elogio). Nada vai ao servidor nem ao log.
- **Motor intocado.** Os ids do catálogo são contrato; id desconhecido é ignorado (`reage` do
  elemento devolve `false`). Reação nova se pede ao repositório do mascote.

## Consequências

- Agentes passam a parecer diferentes sem guardar nada; mudar um perfil base muda todos de uma vez.
- Um agendador só limita o custo e permite o teto de 2 gestos juntos; o preço é um módulo global
  a testar com relógio falso.
- Fora do escopo, a decidir depois: chapéu por agente (campo e migração), temperamento editável e
  o próprio modelo escolhendo o gesto.
