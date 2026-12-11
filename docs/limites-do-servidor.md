# Limites conhecidos do servidor

Medidos por `apps/server/src/escala.test.ts` (banco SQLite em disco temporário, sem rede, uma máquina de desenvolvimento).

## Carga

| Cenário | Resultado |
| --- | --- |
| 20 cadastros simultâneos (20 workspaces) | cerca de 1,2 s no total, todos criados, ids distintos |
| 100 leituras simultâneas de `/agentes` (20 pessoas, 5 rodadas) | cerca de 10 ms, todas 200 |

Os números variam com a máquina; o teste só falha se algo der errado, não se ficar lento.

## Isolamento

20 pessoas, cada uma em seu workspace, tentam ler 13 rotas e criar convite no workspace de outra: nenhuma resposta abaixo de 400. Sem cookie, nenhuma rota abre.

## Cobertura de SSO e SCIM

`sso.test.ts`, `ssoPendentes.test.ts` e `scim.conformidade.test.ts`.

## Limites

- Um processo, um arquivo SQLite: escrita é serializada. Serve bem para uma equipe; não há réplica nem vários servidores.
- Limite de tentativas de entrada e de código de dois fatores fica em memória: reinício zera, e não é compartilhado entre processos.
- O limitador guarda no máximo 50 mil chaves; acima disso descarta a mais antiga.
- Eventos em tempo real (SSE) ficam em memória do processo; cada conexão aberta é uma conexão do servidor.
- Não há teste de carga com milhares de pessoas nem de mensagens em volume; os números acima são só um piso.
