# 0013. Cérebro do time: notas com tipo, regras por empresa e leitura barata

- Status: aceito
- Data: 2026-12-10

## Contexto

A wiki do time (ADR 0008) guardava páginas soltas em Markdown, e o agente recebia no prompt o
título de todas e lia uma página inteira quando precisava. Isso tinha dois limites. Primeiro,
cada empresa guarda coisas diferentes e com regras diferentes: uma imobiliária não tem ADR, um
time de software tem, e quase toda empresa tem algo que nunca deve ser escrito ali. Segundo, o
custo cresce com o tamanho da wiki: o índice no prompt crescia a cada página e uma leitura
trazia a página inteira.

Olhamos uma base de conhecimento real de um time de desenvolvimento, feita em Obsidian, com
pastas por tipo (domínios, regras de negócio, decisões, incidentes, dívidas, runbooks), um
protocolo de ler antes de implementar e escrever depois, e um grafo de código para não varrer o
repositório. A forma serve para qualquer empresa; o conteúdo, não.

## Decisão

**Um motor só, com regras por workspace.** A wiki vira o Cérebro. Cada nota tem tipo, resumo de
uma linha, etiquetas, setor e estado (ativa, sugerida, arquivada). Os tipos ficam em
`ajustes.cerebro` e cada um diz suas seções, quem escreve (o agente direto, o agente propõe e uma
pessoa aprova, ou só pessoas) e de quanto em quanto tempo pedir revisão.

**Dois modelos para começar.** Geral (empresa, processo, regra, decisão, cliente ou parceiro,
lição aprendida, termo) e Desenvolvimento (arquitetura, domínio, integração, ambiente, padrão,
ADR, bug ou incidente, dívida técnica, runbook). O time aplica um, os dois ou nenhum, muda cada
tipo e cria os próprios.

**Controle do usuário.** Nota nova de tipo "o agente propõe" nasce sugerida e não é lida pelos
agentes até alguém aceitar. Mudança de agente numa nota ativa desse tipo vira proposta, com
motivo e diferença linha a linha, e só vale depois de aceita. Tipos "só pessoas" recusam escrita
de agente. Nota de setor só é lida por agentes daquele setor. Segredos (chaves de API, tokens,
chave privada, senha, CPF, cartão) são barrados para todos, pessoas e agentes, e o time acrescenta
as próprias palavras proibidas.

**Leitura barata, como um grafo em vez de grep.** O prompt do agente leva só um índice
compacto: por tipo, a contagem e até seis endereços, mais o resumo das notas fixadas. O resto o
agente busca:

- `buscar_cerebro` usa um índice de texto (FTS5, sem acentos, título e resumo pesando mais que o
  corpo) e devolve seis resultados com trecho, cortados no orçamento.
- `ler_nota` lê uma seção de cada vez; uma nota longa vem com o sumário das seções.
- `escrever_nota` completa as seções do tipo, confere o que nunca entra e respeita quem escreve.

O orçamento por leitura é uma regra do time (cerca de 500, 1.500 ou 3.000 tokens). A tela mostra
o custo de cada nota, de cada seção, do índice e do cérebro inteiro.

**Saúde.** Ligações `[[assim]]` quebradas, notas vencidas, sem resumo, quase vazias e soltas
aparecem numa visão própria, com "ainda vale" para renovar uma nota sem reescrevê-la.

**Levar e trazer.** Exportar gera um .zip com uma pasta por tipo e cabeçalho com tipo, estado,
resumo e etiquetas: abre no Obsidian ou vai para um repositório git. Importar aceita arquivos ou
uma pasta de Markdown, usa a pasta como tipo quando o cabeçalho não diz, e deixa de fora o que
tem dado sensível.

## Consequências

- O que a empresa guarda e com que regras fica com ela, sem código novo por setor.
- O custo no prompt para de crescer com o número de notas; quem paga a leitura é a pergunta, não
  o tamanho do cérebro.
- O cérebro mora no banco do broto.chat. Sincronizar direto com um repositório git fica para
  depois; por ora o caminho é exportar e importar.
- As ferramentas `ler_wiki` e `escrever_wiki` deixaram de existir; quem as usava passa a usar
  `buscar_cerebro`, `ler_nota` e `escrever_nota`.
