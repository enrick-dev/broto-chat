# Segurança

## Como relatar uma vulnerabilidade

Não abra issue pública para falha de segurança. Use o relato privado do GitHub:
**Security › Report a vulnerability** neste repositório
(https://github.com/enrick-dev/broto-chat/security/advisories/new).

Conte o que viu, como reproduzir e o impacto. Não inclua dados de acesso nem informações de
outras pessoas no relato.

## O que esperar

- Confirmamos o recebimento em até 3 dias úteis.
- Damos uma avaliação inicial em até 7 dias.
- Corrigimos primeiro o que expõe dados sensíveis, dados de outro setor ou execução de comandos.
- Divulgamos depois da correção, com crédito a quem relatou, se a pessoa quiser.

## Versões com suporte

Só a última versão publicada recebe correções.

## O que está no escopo

O servidor, o app web, o app de computador, o motor de agentes, o cofre, as sessões, o login
único (SSO/SCIM) e a ponte MCP. Ficam fora: serviços de terceiros que o broto.chat chama e
ataques que exigem acesso físico ao computador da pessoa.

## Como cuidamos

- O que é sensível fica cifrado no cofre e nunca passa pelo modelo (ADRs 0011 e 0016).
- O CI varre o repositório e audita dependências em todo pull request.
- Dependências são atualizadas toda semana (Dependabot) e o código passa por análise
  automática (CodeQL).
- Mudança que toca autenticação, cofre, sessões ou permissões tem revisão de segurança.
