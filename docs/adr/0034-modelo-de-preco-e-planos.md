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
Os valores abaixo são a proposta consolidada na #303, não preços finais.

## Decisão proposta

- **Núcleo local grátis.** Agentes, conversa, cofre, aprovações e memória rodando na máquina da
  pessoa não têm cobrança nem limite artificial. Combina com "nunca mais do que a pessoa" e
  "local primeiro".
- **Pessoal: US$ 9 por mês** (ou o equivalente em reais com Pix, com preço fixo em reais; o @cto
  revisa a margem se o câmbio variar mais de cerca de 5%). Margem estimada de 73% a 87% antes de
  taxas. Entrega só a **Ponte hospedada**. Sincronização e backup **não são prometidos**: ficam
  "a confirmar" até o @cto estimar armazenamento e banda.
- **Equipe: por workspace, não por assento.** Abre em US$ 29 por workspace com até 10 assentos,
  com uma taxa pequena por assento acima disso (a definir depois que o @cto precificar o suporte
  de SSO e SCIM). US$ 49 só depois de um piloto com algumas empresas. Inclui SSO e SCIM,
  trilha de auditoria, políticas por agente e suporte. Cobrança por assento (a conta de US$ 15 por
  assento foi só checagem de custo) não faz parte da proposta.
- **Uso de IA sempre na conta do cliente.** O broto não revende modelo nem repassa custo de
  tokens. A chave fica no cofre da pessoa (ADR 0028 e 0029). Assim o preço não varia com o uso
  e o broto não vira intermediário de custo de IA.
- **Nada do que é segurança fica atrás de plano.** Cifra do cofre, aprovações e rastro valem no
  grátis. O pago vende conveniência e governança de equipe, não proteção básica.

### Aprovar pelo celular: grátis ou Ponte?

Conferido no código (11/12/2026), sem rodar o fluxo no aparelho:

- No modo servidor, `HOST` vale `0.0.0.0` por padrão (`packages/config/src/index.ts:15`), então
  o celular na mesma rede abre o endereço local do servidor e decide o pedido pela mesma rota
  (`POST /aprovacoes/:id`, com `onde: 'celular'`, `apps/server/src/app.ts:2423`). O cookie só
  exige HTTPS se o `PUBLIC_URL` for https (`app.ts:673`), então a rede local em http funciona. Nada
  disso precisa de endpoint público.
- No app de computador, o servidor escuta só em 127.0.0.1 (ADR 0024). O celular não chega nele
  sem Tailscale ou sem a Ponte.
- Fora de casa (outra rede), só com endereço público, Tailscale ou Ponte.

Proposta: **aprovar pelo celular na mesma rede local fica no grátis, no modo servidor**, porque
não precisa de endpoint público. Aprovar de qualquer lugar sem o usuário montar rede própria é a
Ponte hospedada. Não verifiquei se há aviso por notificação no celular fora da rede; se houver,
ele depende de endpoint público e vai para a Ponte.

## Demanda e premissas

- **Demanda:** há indício só para empresas no Brasil, e é hipótese. Não há nenhuma evidência
  para pessoa física. O plano Pessoal é aposta, não resposta de mercado.
- **Premissas não medidas:**
  - Disposição a pagar US$ 9 por mês pela Ponte hospedada.
  - Disposição de uma empresa a pagar US$ 29 por workspace por SSO, SCIM e auditoria.
  - Custo real de hospedar a Ponte por cliente (conexões abertas, tráfego).
  - Custo de suporte de SSO e SCIM por equipe.
  - Custo de armazenamento e banda de sincronização e backup (por isso não são prometidos).
  - Quantos do grátis viram pagantes, e se o grátis local canibaliza o Pessoal (quem expõe a
    Ponte sozinho não paga).

Cada premissa deve virar medição antes de o preço ser fixado.

## Em aberto

- Valor da taxa por assento acima de 10 na Equipe e a data de ir a US$ 49 (depende do piloto).
- Sincronização e backup: entram no Pessoal ou viram plano à parte, depois da estimativa do @cto.
- Preço final, valores em reais e data de início da cobrança: decisão da Enrick. Sem release até
  ela decidir.

## Consequências

- O roadmap prioriza o que tem destino de receita: Ponte hospedada (#295, #296), SSO/SCIM e
  auditoria (sincronização só depois da estimativa do @cto). Recurso pago novo precisa dizer em qual plano entra.
- A hospedagem da Ponte exige o mesmo cuidado de segredos e de isolamento entre contas já
  decidido nos ADRs 0011, 0016 e 0027.
- Cobrar exige conta, cobrança e impostos, que hoje não existem e pedem ADR próprio.
- Se a Enrick mudar a faixa ou a regra por equipe ou assento, este ADR é substituído por outro,
  nunca apagado.
