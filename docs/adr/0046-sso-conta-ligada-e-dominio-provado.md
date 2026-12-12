# 0046. SSO só entra em conta ligada a ele e em domínio provado

- Status: proposto
- Data: 2026-12-12
- Completa: 0016 e 0019 (a parte de achar a conta pelo e-mail)

## Contexto

O login por SSO (OIDC e SAML) achava a pessoa pelo e-mail que o provedor mandava. Quem é dono de um
workspace configura o próprio provedor, então podia afirmar qualquer e-mail, inclusive de quem já tinha
conta no servidor, e entrar nela (#688). A lista de domínios do SSO também era só declarada: qualquer
workspace podia dizer que `acme.com` era dele. E o `state` do OIDC não ficava preso ao navegador que
começou o login.

## Decisão

- Cada conta guarda, por workspace, a identidade do SSO que a usa (`sso_contas`: origem e sujeito). A
  origem é a impressão da configuração (emissor e cliente no OIDC, entrada e hash do certificado no SAML);
  o sujeito é o `sub` ou o `NameID`. Trocar o provedor faz os vínculos antigos pararem de valer.
- O SSO entra numa conta só se ela está ligada àquela identidade, ou se foi criada pelo próprio SSO ou SCIM
  desse workspace (`dona`). Conta que já existia não entra pelo e-mail: a pessoa entra com a senha e liga o
  SSO em Ajustes da conta, e o e-mail do provedor tem que ser o dela.
- Só o workspace que provou o domínio do e-mail da conta liga SSO nela: quem controla o provedor afirma
  qualquer e-mail, então ser membro não basta. A ligação começa só por `POST /api/sso/:ws/ligar` da tela
  do broto (cookie de sessão Lax, `Sec-Fetch-Site` de outro site recusado), que devolve o endereço do
  provedor; nunca por `GET`.
- A ligação vale enquanto o domínio do e-mail da conta continuar provado por esse workspace: domínio solto
  ou provado por outro faz o SSO deixar de entrar nela, até ser provado de novo.
- Domínio do SSO é provado por DNS: registro TXT `_broto-chat.<dominio>` com
  `broto-chat-verificacao=<token>`. Um domínio provado pertence a um workspace só. Sem domínio provado não há
  criação de conta, exigência de SSO nem descoberta pelo e-mail.
- O `state` do OIDC vai num cookie `broto_sso` (httpOnly, SameSite=Lax, 10 minutos, só em `/api/sso`) e a
  volta confere os dois com comparação de tempo constante.

## Consequências

- Dono de workspace não toma conta de ninguém pelo SSO.
- Contas criadas por SSO antes desta mudança não têm vínculo e o servidor ainda não tem "esqueci a senha".
  Quem só entrava por SSO precisa de uma senha (issue própria para o caminho de recuperar) antes de ligar o
  SSO. O texto de erro diz o caminho.
- Falta a tela de provar domínio e o botão de ligar o SSO (issue própria para o web).
- Fica para depois: prender o `RelayState` do SAML ao navegador e o SCIM não adicionar conta existente em
  domínio não provado (issues próprias).
