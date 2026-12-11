# 0016. Escala de empresa: visibilidade por escopo e SSO por OIDC

- Status: aceito (pontas abertas resolvidas no [0019](0019-scim-saml-e-escopo-completo.md))
- Data: 2026-12-10

## Contexto

O broto.chat serve ao usuário sozinho, ao time pequeno e à empresa com vários setores, centenas
de agentes e centenas de pessoas. Numa empresa grande, cada pessoa não precisa nem deve ver
todos os agentes. E o login tem que ser o da empresa, com quem sai do provedor perdendo o
acesso.

## Decisão

**Visibilidade em três escopos.**
- Todo o time.
- Os seus setores: os de que a pessoa faz parte, lidera ou cobre.
- Só os seus agentes: os de que cuida ou que criou.

Em qualquer escopo a pessoa vê o agente principal e os agentes das conversas em que está. O
workspace escolhe o padrão, e cada pessoa pode ter o seu. Dono, admin e quem tem a nova
permissão "Ver todo o time" veem tudo. Ver não é poder: o que cada um faz continua nos cargos.

**O servidor filtra.** O painel, a página do agente, os pedidos de ok e os pedidos entre
agentes respeitam o escopo. A regra é uma função pura em `@broto/tipos` (`agentesVisiveis`),
e os agentes das conversas da pessoa saem de uma consulta só.

**SSO por OIDC**, sem dependências. Serve para Google Workspace, Microsoft Entra, Okta, Keycloak
e Auth0.
- O fluxo é de código com PKCE e state de uso único, que vale 10 minutos.
- O id_token é verificado com WebCrypto (RS256 e ES256): assinatura pelo JWKS, com uma nova
  busca se a chave girou, e também emissor, público, validade, nonce e e-mail verificado.
- O segredo do cliente fica cifrado no banco e nunca volta ao navegador. Quem não cuida dos
  ajustes vê só se o SSO está ligado.
- Por domínio: quem tem e-mail da empresa vê "Entrar com o login da empresa". Com "Só pelo SSO",
  a senha deixa de valer para esses domínios.
- Entrada automática: quem chega vira membro com o papel escolhido.
- Grupos do provedor (claims `groups` ou `roles`) viram cargos do time e setores a cada login.

## Consequências

- Uma empresa liga o SSO, define os setores e os grupos e escolhe o escopo padrão. Quem entra já
  cai no setor certo, vendo só o que é dele.
- SAML fica de fora: os provedores de mercado oferecem OIDC. SCIM (tirar quem saiu da empresa
  sem esperar o próximo login) é o próximo passo.
- Rotas de leitura menos usadas (busca global, auditoria) ainda não filtram por escopo; a
  auditoria já pede permissão própria.
- O login só vale com `email_verified` igual a `true` (ou o texto `'true'`, que alguns
  provedores mandam). Se o campo não vem, o login é recusado. Provedores que não mandam o campo
  (o Azure AD, por exemplo) precisam ser configurados para mandá-lo; uma exceção por workspace
  seria decisão nova.
