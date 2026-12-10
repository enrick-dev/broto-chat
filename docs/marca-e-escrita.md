# Marca, mascote e escrita

Complementa [produto.md](produto.md) (cores por papel, estrutura das telas, o Broto vivo). Aqui
ficam a história da marca, as regras do mascote no produto e como o broto.chat escreve.

## A marca

O broto.chat é a marca; o **Broto** é o mascote: uma flor de vidro de seis pétalas, animada, com
pequenos giros 3D. A cor padrão é **ouro**. Ele é o avatar de cada agente e mostra o estado sem
texto. A interface em volta é neutra (grafite), para o Broto e o que precisa de você se destacarem.

### Como chegamos aqui

1. O mascote passou por uma pelúcia de feltro, um gato de voxel e um ícone de vidro azul.
2. Em dezembro de 2026 virou a flor de vidro de seis pétalas. É a forma definitiva; roupas e
   acessórios ficaram de fora.
3. O ouro venceu porque o Broto amarelo lembra uma estrelinha. Houve a ideia de renomear com tema
   de astronomia; o nome Broto ficou.
4. A marca nasceu de um estudo de identidade para um produto de "funcionário de IA com computador
   próprio" (ver [pesquisa/concorrentes.md](pesquisa/concorrentes.md)). O nome e o mascote são
   marcas e ficam fora da licença do código ([NOTICE](../NOTICE)).

## O mascote no produto

- **Onde mora o desenho:** [broto-chat-mascot](https://github.com/enrick-dev/broto-chat-mascot),
  com motor próprio em `src/motor/` (leia o `docs/motor.md` de lá). Aqui ele entra como o Web
  Component `<broto-pet>`, inclusive nas boas-vindas do app de computador.
- **Regras do motor:** sem Vue, sem DOM, sem relógio; olho nunca cresce ao girar; sacadas são
  saltos; piscadas e sacadas com semente fixa (dois Brotos fazem os mesmos gestos).
- **No broto.chat:** cada agente escolhe cor (`coresDoBroto` em `packages/tokens`) e expressão de
  repouso. Reações, estados e custo de desenho estão em [produto.md](produto.md#o-broto-vivo).
- **Ouro é do Broto e do que precisa de você.** Nunca em botão comum, nunca como cor de texto
  sobre fundo claro.
- **Código nosso.** As referências de mascote (bloub, Blobatar) inspiraram ideias; o motor e o
  desenho são nossos. A página animada do repositório do mascote veio do bloub (MIT) e mantém os
  comentários em francês; os do motor são em português.

## Interface

- Cores, fontes, raios e espaços só de `packages/tokens`. Inter na interface, JetBrains Mono em
  código; espaços em múltiplos de 4.
- **Componentes próprios em toda tela.** Nada de select, checkbox, rádio, data ou outro controle
  do navegador com a cara padrão.
- Um ponto de quebra só, 64rem: abaixo dele, uma coluna, e o trilho vira a barra de baixo.
- Tema escuro é o padrão; o claro tem de funcionar igual.

## Como o broto.chat escreve

Vale para o texto da interface, os documentos e as respostas dos agentes. Para os agentes, a
regra está no sistema de toda execução (`COMO_ESCREVER` em `packages/motor/src/motor.ts`).

- Frases curtas e diretas, como uma colega de trabalho. Português do Brasil.
- **Sem travessão (—).** Ponto ou vírgula no lugar.
- Sem negrito em toda linha e sem lista para uma coisa só.
- Quando a pessoa já decidiu, faça. Não repita o plano nem peça a mesma confirmação de novo.
- No máximo uma pergunta por mensagem, e só do que bloqueia e não tem padrão razoável.
- Se faltar ferramenta ou permissão, diga qual e o que a pessoa pode fazer. Nunca invente menu,
  botão ou ajuste que não existe.
- Não olhe pastas da pessoa fora da do agente sem ela pedir, nem cite projetos vistos de passagem.

### Nomes de agente

Agente tem **nome de gente**, curto e sutil: Lia, Tutu, Max. O que ele faz vai em "função", não no
nome ("Dev SIM 1" é função disfarçada de nome).

- A lista de sugestões é `NOMES_DE_AGENTE` e `sugereNomes` devolve os que o time ainda não usa
  (`packages/tipos/src/gestao.ts`). O app mostra as sugestões ao criar um agente.
- `problemaDoNome` recusa nome com número, com mais de duas palavras, com mais de 14 letras ou que
  seja uma função (dev, agente, bot e afins). O braço direito recebe a recusa com sugestões.

A regra nasceu de uma conversa real em que o agente principal quis criar "Dev SIM 1" e "Dev SIM 2".
