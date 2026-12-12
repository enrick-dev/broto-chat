# Decisões de arquitetura

> Nota de renome (10/12/2026, #41): o agente principal do produto, antes chamado Lia, passou a se chamar Seiva, para não confundir com a Lia da equipe de desenvolvimento. O histórico abaixo foi mantido como estava.

Uma decisão por arquivo, numerada, nunca apagada: quando muda, entra um ADR novo e o antigo ganha "Substituído por".

| # | Decisão |
|---|---|
| [0001](0001-registrar-decisoes.md) | Registrar decisões em ADRs |
| [0002](0002-stack.md) | Stack: Bun, Hono, React, Postgres |
| [0003](0003-licenca-e-cla.md) | AGPL-3.0 com acordo de contribuição |
| [0004](0004-local-primeiro-sqlite.md) | Local primeiro: SQLite no lugar do Postgres |
| [0005](0005-motor-de-agentes.md) | Motor de agentes: execuções, ferramentas, aprovações e rotinas |
| [0006](0006-memoria-habilidades-gatilhos.md) | Memória, habilidades, cérebro de reserva e gatilhos por webhook |
| [0007](0007-apps-por-mcp.md) | Conexões com apps pelo MCP |
| [0008](0008-wiki-caixa-e-broto-vivo.md) | Wiki do time, caixa de entrada e o Broto com personalidade |
| [0009](0009-molde-do-gerenciador-local.md) | A interface no molde do Gerenciador Local (substituído pelo 0026) |
| [0010](0010-maquinas-cofre-e-onde-roda.md) | Máquinas dos agentes, cofre e onde o broto.chat roda |
| [0011](0011-segredo-na-conversa-navegador-nuvem-e-cli.md) | Segredo pedido na conversa, navegador por dentro, VPS na nuvem e o comando broto |
| [0012](0012-equipe-cargos-e-governanca.md) | Equipe, cargos próprios e governança |
| [0013](0013-cerebro-do-time.md) | Cérebro do time: notas com tipo, regras por empresa e leitura barata |
| [0014](0014-autonomia-em-camadas.md) | Autonomia em camadas: modo, regras por categoria e teto |
| [0015](0015-comunicacao-entre-agentes-e-memoria.md) | Pedidos entre agentes com ciclo de vida, resiliência e memória de conversa |
| [0016](0016-escala-de-empresa-visibilidade-e-sso.md) | Escala de empresa: visibilidade por escopo e SSO por OIDC |
| [0017](0017-caixa-de-entrada-lease-e-temporizadores.md) | Caixa de entrada por agente, lease entre servidores e temporizadores |
| [0018](0018-contexto-modo-automatico-e-trabalho-longo.md) | Contexto barato, modo automático, trabalho longo e skills abertas |
| [0019](0019-scim-saml-e-escopo-completo.md) | SCIM, SAML e escopo de visão em todo lugar |
| [0020](0020-app-para-mac.md) | App para Mac: Electron em volta do servidor compilado |
| [0021](0021-efeitos-avaliador-curadoria-e-traco.md) | Registro de efeitos, avaliador, curadoria da memória e traço das execuções |
| [0022](0022-braco-direito.md) | O braço direito: o agente principal gere o time, com histórico e desfazer |
| [0023](0023-gestao-de-pessoas-acessos-e-recursos.md) | Gestão de pessoas, acessos e recursos pelo braço direito |
| [0024](0024-app-de-computador-modos-e-este-computador.md) | App de computador: onde o broto roda, e este computador para os agentes |
| [0025](0025-conector-mcp-da-pessoa-e-ponte-do-claude-code.md) | Conector MCP da pessoa e ponte do Claude Code |
| [0026](0026-identidade-visual-propria.md) | Identidade visual própria: papel quente, a pessoa em destaque, acento só para foco |
| [0027](0027-ponte-mcp-e-conector-da-pessoa-detalhes.md) | Ponte MCP e conector da pessoa: limites, token e riscos (detalha o 0025) |
| [0028](0028-varias-contas-de-ia-ordem-de-uso-e-failover.md) | Várias contas de IA: ordem de uso, failover e credenciais |
| [0029](0029-contas-claude-distribuicao-fixar-e-limite.md) | Várias contas Claude: distribuição automática, conta fixa por agente e limite |
| [0030](0030-limite-de-tentativas-e-cadastro-fechado.md) | Limite de tentativas e cadastro fechado |
| [0031](0031-gravar-tarefa-e-habilidade-proposta.md) | Gravar uma tarefa e propor uma habilidade: só local, passos sem imagem, filtro de segredos |
| [0032](0032-cartao-nativo-na-conversa.md) | Cartão nativo na Conversa: catálogo fechado, esquema no servidor e ação idempotente |
| [0033](0033-memoria-com-busca-por-similaridade-local.md) | Memória com busca por similaridade local |
| [0034](0034-modelo-de-preco-e-planos.md) | Modelo de preço e planos: núcleo local grátis, Pessoal e Equipe por workspace (rascunho) |
| [0035](0035-entrar-neste-computador-sem-senha.md) | Entrar neste computador, sem senha: loopback, bilhete do app, 2FA pulado e uma pessoa só |
| [0036](0036-broto-reage-por-temperamento-e-agendador.md) | O Broto reage por temperamento, com agendador único e prioridade |
| [0037](0037-github-app-do-servidor-fluxo-manifest.md) | GitHub App do servidor: fluxo manifest, permissões mínimas, segredos no cofre e URL pública |
| [0038](0038-cerebro-como-produto-separado.md) | Cérebro como produto separado e conectores de dados nele (proposto, adiado) |
| [0039](0039-notch-do-mac-ajudante-swift.md) | Notch do Mac: ajudante nativo em Swift e job macos no lançamento |
| [0041](0041-ferramentas-de-conectores-sob-demanda.md) | Ferramentas de conectores sob demanda: busca nossa, defer_loading no Anthropic e acesso igual |
| [0042](0042-instalador-escuta-so-local-por-padrao.md) | Instalador escuta só em 127.0.0.1 por padrão, --inseguro e túnel SSH |
| [0043](0043-assinatura-developer-id-e-notarizacao-do-mac.md) | App de Mac: Developer ID, notarização e conferência da assinatura na atualização (proposto, espera a conta da Apple) |
| [0044](0044-conexoes-por-comando-so-neste-computador.md) | Conexões por comando local (stdio) só quando o servidor é deste computador, ou com `CONEXOES_STDIO` |
| [0046](0046-sso-conta-ligada-e-dominio-provado.md) | SSO só entra em conta ligada a ele e em domínio provado por DNS (proposto) |
| [0047](0047-confianca-em-ferramentas-de-apps-mcp.md) | Confiança em ferramentas de apps MCP: anotações não decidem e a definição fica presa por impressão (proposto) |
