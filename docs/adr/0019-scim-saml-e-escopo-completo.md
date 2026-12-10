# 0019. SCIM, SAML e escopo de visão em todo lugar

- Status: aceito
- Data: 2026-12-10

## Contexto

O ADR 0016 deixou três pontas para empresas grandes: quem sai da empresa só perdia o acesso no
próximo login; provedores que só falam SAML ficavam de fora; e listas menos usadas (auditoria,
cérebro, tarefas, rotinas, entregas) ainda mostravam tudo para quem tem escopo restrito.

## Decisão

**SCIM 2.0** em `/scim/v2/<workspace>`, para Okta, Entra, Google e JumpCloud.
- Um token por workspace, mostrado uma vez. Guardamos só o hash e comparamos em tempo
  constante. Gerar outro invalida o anterior, e dá para revogar. O SCIM também precisa estar
  ligado nos ajustes.
- Users são pessoas: criar, buscar por `userName eq`, PUT, PATCH e DELETE. O PATCH aceita os
  dois formatos que os provedores mandam (`path: active` com texto e `value: {active}`).
- `active: false` ou DELETE tiram a pessoa do time na hora. Histórico, conversas e agentes ficam.
  Dono não sai por SCIM: a posse passa na tela.
- Quem já foi membro continua achável por e-mail, para o provedor reativar em vez de duplicar.
- Groups são setores: listar, criar (ou achar pelo nome), mudar membros e renomear. Apagar o
  grupo tira as pessoas do setor, mas o setor fica (agentes e regras moram nele).
- Tudo vai para a auditoria como "SCIM: …".

**SAML 2.0** com `@node-saml/node-saml`. Assinatura XML é o tipo de coisa que não se escreve à
mão.
- O SSO ganhou `protocolo` (oidc ou saml). O começo do login é um só e o protocolo decide o
  caminho.
- O broto publica o próprio metadado (entity ID e ACS) para cadastrar no provedor.
- As respostas precisam de assertion assinada pelo certificado configurado, emissor certo,
  público, validade e `InResponseTo` de um pedido feito pelo broto nos últimos 10 minutos.
- Depois da validação, o mesmo provisionamento do OIDC: domínio, entrada automática, papel de
  quem chega e grupos (`groups`, `memberOf` e os claims da Microsoft) virando cargos e setores.
  O provisionamento passou a ser uma função só para os dois protocolos.

**Escopo em todo lugar.** Com escopo restrito, só aparece o que é de um agente que a pessoa vê,
ou de nenhum agente:
- agentes, execuções, tarefas, rotinas, entregas e habilidades;
- notas de setor no cérebro e na busca do cérebro, só para quem vê o setor;
- na auditoria, o que a própria pessoa fez e o que envolve um agente visível (quem agiu, o
  agente citado, o dono da execução ou da rotina).

A busca global da tela já usava o painel, que já filtrava.

## Consequências

- Uma empresa desliga alguém no provedor e o acesso some na hora, sem esperar o próximo login.
- Provedores só SAML (ADFS, configurações antigas do Entra e do Okta) entram.
- Uma dependência nova no servidor (`@node-saml/node-saml`, com `xml-crypto`), na versão fixa.
- Os testes usam uma resposta SAML assinada de verdade, com certificado gerado na hora.
- Atualiza as pontas abertas do ADR 0016.
