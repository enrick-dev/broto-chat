# 0010. Máquinas dos agentes, cofre e onde o broto.chat roda

- Status: aceito
- Data: 2026-12-10

## Contexto

Até aqui o "computador" de um agente era uma pasta no servidor: ler e escrever arquivos e rodar
comandos. Os gerenciadores de agentes de referência vão além: cada agente tem uma máquina com
tela, mouse, teclado e navegador, a pessoa assiste ao vivo e pode assumir o controle, e as
senhas ficam guardadas num cofre que o modelo nunca lê. O broto.chat também precisa rodar em
lugares diferentes: no computador da pessoa, numa VPS, num servidor da empresa e, depois, na
nossa nuvem.

## Decisão

**A máquina é um programa à parte que liga para o servidor.** `apps/maquina` (`@broto/maquina`)
abre um WebSocket de saída para `/api/maquina/canal` com um token. Por ser de saída, funciona
atrás de NAT e de firewall, sem abrir porta na máquina. O servidor manda ordens (`exec`, `tela`,
`mouse`, `teclado`, `navegador`, `desliga-tela`) e recebe respostas; o protocolo está em
`packages/tipos/src/maquina.ts`, com versão.

**Quatro tipos de máquina, um protocolo só:**

| Tipo | Como liga | Para quem |
|---|---|---|
| `servidor` | o próprio servidor do broto.chat abre o programa como processo filho e o religa ao subir | quem roda tudo num computador ou numa VPS |
| `docker` | `docker run` da imagem `broto-maquina` (Dockerfile em `apps/maquina`) | isolar os agentes do servidor |
| `conectada` | a pessoa roda o instalador (`curl …/api/maquina/instalar.sh \| sh -s -- --token T`) em outra máquina | notebook, servidor da empresa, outra VPS |
| `nuvem` | o broto.chat cria uma VPS na conta da pessoa (ADR 0011) | quem não quer configurar nada |

O token só é guardado como hash; o do tipo `servidor` fica também cifrado no banco para o
servidor conseguir religar.

**A tela de cada agente é uma área de trabalho virtual.** Na máquina, cada agente com tela ganha
um Xtigervnc só dele (num socket Unix, sem porta TCP), openbox e um Chrome com perfil próprio.
As ferramentas `tela_ver`, `tela_clicar`, `tela_digitar`, `tela_tecla`, `tela_rolar` e
`navegador_abrir` (grupo de acesso `computador`) usam xdotool e devolvem uma foto nova da tela,
que vai para o modelo como imagem; no histórico fica só a última foto.

**Assistir e assumir passam pelo servidor.** O navegador da pessoa abre um WebSocket no servidor
(autenticado pelo cookie da sessão), o servidor pede à máquina uma sessão de tela e a máquina
abre um segundo WebSocket só com os bytes do VNC; o servidor junta os dois. No modo assistir, a
própria máquina filtra as mensagens RFB e só deixa passar as de leitura, então mouse e teclado
não chegam mesmo que alguém altere o front. Quando alguém assume, as ferramentas de tela do
agente param com um aviso até a pessoa devolver. O visor no front é o noVNC (MPL-2.0),
carregado sob demanda.

**Cofre.** Logins e chaves ficam cifrados (AES-GCM, como as chaves de provedor) na tabela
`cofre`, cada item com os agentes que podem usá-lo. O valor nunca volta pela API nem chega ao
modelo: `cofre_digitar` digita um login na tela do agente (pede aprovação) e `rodar_comando`
recebe chaves como variáveis de ambiente, com a saída mascarada. Cada uso fica marcado.

**Conectores** continuam sendo os apps por MCP (ADR 0007).

## Consequências

- Uma instalação pode ter agentes em várias máquinas ao mesmo tempo, e trocar a máquina de um
  agente é mudar um campo.
- A máquina precisa de Linux com Xtigervnc, openbox, xdotool, ImageMagick e Chrome ou Chromium
  para ter tela; sem eles, só terminal e arquivos. A imagem Docker traz tudo.
- A imagem Docker não foi testada aqui (o ambiente de desenvolvimento não alcança o Docker Hub).
- Próximos passos: o adaptador da nuvem; um app de computador, aberto, que instala e liga a
  máquina local e conecta à nuvem; pedir um segredo à pessoa no meio da conversa; e o navegador
  por CDP, para o agente ler a página além de ver.
