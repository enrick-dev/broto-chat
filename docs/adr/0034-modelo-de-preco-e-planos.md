# 0034. Modelo de preço e planos

- Status: proposto (rascunho para a Enrick aprovar; preço final é dela)
- Data: 2026-12-11
- Origem: issue #303

## Contexto

Todo o backlog é técnico e nada define como o produto fatura. Planos hospedados de agentes
começam em US$ 7 a 20 por mês, e rodar sozinho num servidor na nuvem custa bem mais (um VPS
de 16 GiB passa de US$ 80 por mês). Rodar na máquina que a pessoa já tem é barato, e isso
favorece o broto local primeiro: o núcleo fica grátis e se cobra por conveniência.

Este ADR junta a tabela da @marketing, o custo do @cto e o plano consolidado da @paula na #303.
Valores são faixas, não preços finais.

## Decisão proposta

- **Núcleo local grátis.** Agentes, conversa, cofre, aprovações e memória rodando na máquina da
  pessoa não têm cobrança nem limite artificial. Combina com "nunca mais do que a pessoa" e
  "local primeiro".
- **Pessoal, cerca de US$ 7 a 9 por mês.** Ponte hospedada (aprovar pelo celular sem abrir
  porta na casa da pessoa), sincronização e backup entre dispositivos.
- **Equipe, cerca de US$ 29 a 49 por equipe por mês, a validar.** SSO e SCIM, trilha de
  auditoria, políticas por agente e suporte.
- **Uso de IA sempre na conta do cliente.** O broto não revende modelo nem repassa custo de
  tokens. A chave fica no cofre da pessoa (ADR 0028 e 0029). Assim o preço não varia com o uso
  e o broto não vira intermediário de custo de IA.
- **Nada do que é segurança fica atrás de plano.** Cifra do cofre, aprovações e rastro valem no
  grátis. O pago vende conveniência e governança de equipe, não proteção básica.

## Em aberto

- **Por equipe ou por assento.** Por equipe é simples e previsível, mas equipes grandes pagam
  pouco por pessoa. Por assento acompanha o valor, mas pesa para equipes pequenas. Falta teste
  com clientes. Até lá, a faixa da Equipe vale por equipe.
- **Preço final, moeda e valores em reais.** Decisão da Enrick.
- **Data de início da cobrança e o que acontece com quem já usa.** Sem release até a Enrick decidir.

## Premissas não medidas

Nenhuma destas foi medida com clientes ou com carga real:

- Disposição a pagar de US$ 7 a 9 por mês pela Ponte e pela sincronização.
- Disposição de uma equipe a pagar de US$ 29 a 49 por SSO, SCIM e auditoria.
- Custo de hospedar a Ponte por cliente (conexões abertas, tráfego) e do backup (armazenamento).
- Custo de suporte por cliente e o tempo de atendimento de uma equipe.
- Quantos usuários do grátis viram pagantes.
- Que o grátis local não canibaliza o Pessoal (quem sabe expor a Ponte sozinho não paga).

Cada premissa deve virar medição antes de o preço ser fixado.

## Consequências

- O roadmap prioriza o que tem destino de receita: Ponte hospedada (#295, #296), sincronização,
  SSO/SCIM e auditoria. Recurso pago novo precisa dizer em qual plano entra.
- A hospedagem da Ponte exige o mesmo cuidado de segredos e de isolamento entre contas já
  decidido nos ADRs 0011, 0016 e 0027.
- Cobrar exige conta, cobrança e impostos, que hoje não existem e pedem ADR próprio.
- Se a Enrick mudar a faixa ou a regra por equipe ou assento, este ADR é substituído por outro,
  nunca apagado.
