# 0038. Cérebro como produto separado e conectores de dados nele

- Status: proposto, adiado (não entra agora; registrado para quando for a vez)
- Data: 2026-12-11

## Contexto

O Cérebro do time (ADR 0013) mora dentro do broto.chat: notas com tipo, regras por empresa,
proposta e revisão por pessoas, leitura barata por seção e exportação para Obsidian. Os
conectores de apps (ADR 0007) também moram nele, e cada agente usa as ferramentas de cada
conexão com as regras de acesso e aprovação do broto.

Em times que já usam agentes de verdade, aparece a mesma necessidade: separar a **operação**
(os agentes trabalhando) da **inteligência** (o que a empresa sabe). Na prática isso hoje se faz
juntando ferramentas diferentes: um gerenciador de agentes de um lado e uma busca corporativa de
outro, com um agente só para consolidar conhecimento. O motivo é o mesmo que levou ao ADR 0013:
com muitos agentes, contexto cru estoura a janela e aumenta a alucinação.

Uma busca corporativa open source resolve "o que foi dito em algum lugar" (indexa dezenas de
fontes cruas). Falta a camada de cima, curada: "o que a empresa decidiu que é verdade", com tipo,
regra, revisão e leitura barata para agentes. É o que o Cérebro já faz, mas preso ao broto.chat.

## Decisão (proposta)

**Dois produtos open source que se completam, nenhum depende do outro.**

- **broto.chat**: operação. Agentes, autonomia, aprovações, máquinas, conectores de ação.
- **Cérebro**: conhecimento. Notas curadas, regras, revisão, fontes de dados e a leitura barata.
  Serve qualquer cliente MCP (broto.chat, Claude, Cursor, outro gerenciador). Se uma empresa
  deixar o broto.chat, o Cérebro continua com o que ela quiser integrar.

**Divisão dos conectores: o Cérebro é dono dos dados, o broto é dono das ações.**

- Conectores que **leem** (Drive, Jira, Slack, CRM, transcrições de reunião) podem morar no
  Cérebro, que busca, cura e aplica o que nunca entra.
- Conectores que **agem** (mandar e-mail, criar issue, mover lead, deploy) ficam no broto,
  porque é lá que vivem as aprovações por ferramenta, `soLeitura`/`destrutiva` e as regras por
  setor e agente (ADR 0014). Passar ação pelo Cérebro obrigaria a reimplementar isso ou deixaria
  a ação escapar da aprovação.
- Um app que lê e age (Jira, CRM) pode estar nos dois: no Cérebro com as ferramentas de escrita
  desligadas, no broto com elas.

**O broto funciona nos dois modos, lado a lado.**

- **Conectores do broto**: como hoje. Um usuário sozinho não precisa de Cérebro nenhum.
- **Conectores do Cérebro**: uma conexão do tipo `cerebro` (endereço e token). O Cérebro é uma
  porta MCP única que expõe as ferramentas dele (buscar, ler nota, propor nota) e as das fontes
  ligadas nele, com prefixo (`cerebro__jira__buscar`). Para o broto é mais uma conexão: a lista de
  ferramentas, o acesso por agente e as aprovações continuam do lado do broto, que executa a
  chamada.
- **Sem duplicata:** se um app existe nos dois, o workspace escolhe a origem por app. Ferramenta
  repetida confunde o agente e gasta token no prompt.
- **Queda do Cérebro:** o broto avisa e usa o conector próprio, se houver; senão a ferramenta sai
  da lista com motivo claro, sem travar o agente.

**O Cérebro, sozinho, precisa de:**

- **Identidade e permissão por pessoa.** OAuth de cada pessoa por fonte, saber quem pergunta (o
  broto repassa pessoa e agente) e devolver só o que essa pessoa vê na fonte. Sem isso,
  centralizar vira vazamento. Usuários, grupos e SSO próprios (OIDC), casando com os do broto.
- **Dois jeitos de ler uma fonte.** Indexado (rápido, busca em tudo, funciona com a fonte fora,
  mas exige sincronizar permissão) e ao vivo (MCP na hora, sempre atual, já respeita o login).
  Ao vivo para fonte com dado sensível; indexado só onde a permissão é simples.
- **Markdown em git como fonte da verdade**, com o índice derivado. Fecha o que o ADR 0013
  deixou para depois (sincronizar com git).
- **Entrada de fontes cruas:** transcrições, mensagens e documentos caem numa caixa; um agente de
  curadoria propõe notas e uma pessoa aprova (o fluxo de "o agente propõe" que já existe).
- **Mesma porta para todos:** o broto usa o Cérebro pela API pública, sem atalho interno. Senão o
  Cérebro sozinho vira produto de segunda.

**Caminho, quando for a vez:**

1. Separar dentro do monorepo: `packages/cerebro` com o núcleo (hoje em `tipos/cerebro.ts`, na
   memória do motor e no servidor), e o broto falando com ele só por uma interface.
2. `apps/cerebro`: servidor MCP, REST e eventos, banco próprio, as telas do cérebro de hoje.
3. No broto, o cérebro **embutido** (padrão, zero configuração) e o **externo** (endereço e
   token).
4. Conectores de dados no Cérebro e a caixa de fontes cruas com curadoria.
5. Repositório e marca próprios só quando a interface parar de mudar.

## Consequências

- Quem já tem um gerenciador de agentes pode adotar só o Cérebro; quem usa os dois tem o
  conhecimento e a operação conversando pela mesma porta MCP que qualquer outro cliente.
- Custo de manter dois produtos (versão, login, instalação, documentação). Por isso o primeiro
  passo é separar por dentro do monorepo, não criar outro repositório.
- O Cérebro não compete com busca corporativa em número de conectores: pode até ler dela como
  fonte. A diferença é a curadoria, a estrutura e a leitura barata para agentes.

## Em aberto

- Nome e marca do Cérebro.
- Licença: AGPL-3.0 com CLA, como o broto (ADR 0003), ou mais permissiva para ser adotado como peça
  de outros produtos.
- Se o cérebro embutido continua para sempre ou vira o Cérebro externo rodando junto.
