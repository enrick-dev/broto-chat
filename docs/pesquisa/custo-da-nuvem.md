# Custo e modelo da nuvem do broto.chat

Pesquisa para a issue #32. Só leitura de preços públicos e do código, sem nada implementado.
Serve para o Enrick decidir como (e se) o broto.chat oferece uma nuvem própria. Preços
consultados em 11/12/2026, sem imposto, cada um na moeda da fonte.

## Ponto de partida

- Uma instalação do broto.chat é um processo Bun com um banco SQLite e as pastas dos agentes
  num volume só (`docker-compose.yml`, README). Não há Postgres nem Redis para pagar à parte.
- O modelo de IA não entra na conta: a pessoa usa a própria chave (ou Ollama, ou o modo
  demonstração). O custo de tokens é dela, direto com o provedor.
- O que pesa é a máquina dos agentes (ADR 0010). Só terminal e arquivos é leve. Com tela, cada
  agente roda Xtigervnc, openbox e um Chrome próprio, e conta-se em torno de 1 GB de RAM por
  agente com tela ativa (estimativa nossa, a medir no primeiro teste real).
- Já existe o provedor `nuvem` (ADR 0011): o broto.chat cria uma VPS na conta da pessoa na
  DigitalOcean ou na Hetzner. Para nós, esse modo custa zero.

## Preços de referência

| Provedor | Plano | vCPU | RAM | Disco | Preço/mês |
|---|---|---|---|---|---|
| Hetzner (Helsinki) | CPX12 | 1 | 2 GB | 40 GB | € 9,99 |
| Hetzner (Helsinki) | CPX22 | 2 | 4 GB | 80 GB | € 16,99 |
| Hetzner (Helsinki) | CPX32 | 4 | 8 GB | 160 GB | € 30,49 |
| Hetzner (Helsinki) | CPX62 | 16 | 32 GB | 640 GB | € 110,99 |
| DigitalOcean | Basic 2 GB | 1 | 2 GiB | 50 GiB | US$ 12 |
| DigitalOcean | Basic 4 GB | 2 | 4 GiB | 80 GiB | US$ 24 |
| DigitalOcean | Basic 8 GB | 4 | 8 GiB | 160 GiB | US$ 48 |
| Fly.io (iad) | shared-cpu-2x 2 GB | 2 | 2 GB | volume à parte | US$ 13,39 |

Detalhes que mudam a conta:

- Hetzner: na Alemanha (FSN1/NBG1) o mesmo plano custa um pouco mais (CPX12 € 11,99). Vários
  planos aparecem como "indisponível no momento" em algumas regiões. Tráfego incluso de 20 TB
  na UE. Não há região no Brasil; a mais perto é Ashburn (EUA), com outra tabela de preço.
- DigitalOcean: cobrança por segundo desde 01/01/2026. Backup semanal custa 20% do droplet, e o
  diário 30%.
- Fly.io: cobra por segundo e tem volume a US$ 0,15/GB/mês, RAM extra a US$ 6/GB/mês e saída a
  US$ 0,02/GB na América do Norte e Europa. Máquina parada paga só o disco, o que serve para
  agentes que dormem.

Fontes: [Hetzner Cloud](https://www.hetzner.com/cloud/),
[Hetzner Regular Performance](https://www.hetzner.com/cloud/regular-performance/),
[DigitalOcean Droplets](https://www.digitalocean.com/pricing/droplets),
[Fly.io pricing](https://fly.io/docs/about/pricing/).

## Custo por cliente em três cenários

Uma VPS por cliente, com servidor e máquina juntos. A coluna da DigitalOcean com backup soma os
20% do backup semanal. Fly.io soma o volume (20, 40 GB).

| Cenário | O que roda | Hetzner | DigitalOcean | DigitalOcean + backup | Fly.io |
|---|---|---|---|---|---|
| A. Pessoa sozinha | 3 agentes, sem tela | € 9,99 (CPX12) | US$ 12 | US$ 14,40 | US$ 16,39 |
| B. Equipe pequena | 8 agentes, 2 com tela | € 16,99 (CPX22) | US$ 24 | US$ 28,80 | US$ 31,39 |
| C. Empresa | 20 agentes, 6 com tela | € 30,49 (CPX32) | US$ 48 | US$ 57,60 | sem plano compartilhado com 8 GB |

Servidor compartilhado: um CPX62 (€ 110,99, 32 GB) com 4 GB reservados para o sistema cabe cerca
de 14 clientes do cenário A, ou € 7,93 por cliente. A economia sobre a VPS dedicada (€ 9,99) é
pequena e custa o isolamento, como mostra a seção de riscos.

Fica fora da conta: domínio e TLS (Let's Encrypt, sem custo), e-mail transacional, cópia
noturna fora da VPS, monitoramento e o nosso tempo de suporte.

## Modelos de cobrança

| Modelo | Como funciona | A favor | Contra |
|---|---|---|---|
| Por conta (workspace) | preço fixo por mês, com limite de agentes | simples de explicar; custo nosso é previsível porque cada conta é uma VPS | quem tem poucos agentes subsidia quem tem muitos |
| Por agente | preço por agente ativo | acompanha o custo quando há tela | pune quem cria agentes pequenos, e o produto quer equipes de agentes |
| Por uso | horas de máquina, horas de tela, GB | justo e acompanha o custo real | conta imprevisível para a pessoa; exige medição e faturamento que não temos |
| Na conta da pessoa (ADR 0011) | o broto.chat cria a VPS na conta dela; nós não cobramos infraestrutura | custo zero para nós, dados dela, já existe no código | exige que a pessoa tenha conta e chave no provedor |
| Híbrido | por conta com franquia, mais tela como adicional | cobre o custo da tela sem punir agentes leves | duas coisas para explicar |

## Isolamento entre clientes

- VPS por cliente: o banco, o segredo (`BROTO_SECRET`) e as pastas de cada um ficam em outra
  máquina. Um erro de escopo no código não vaza dados entre clientes, porque não há outro cliente
  ali. Combina com o SQLite e com "local primeiro".
- Contêiner por cliente num servidor grande: mais barato por cliente, mas o kernel é o mesmo, e o
  Chrome dos agentes navega na internet. Exige perfil seccomp, usuário sem root, limites de
  memória e rede, e uma falha no contêiner expõe os vizinhos.
- Um servidor só com vários workspaces: o código já separa por workspace, mas tudo depende de
  nenhum caminho de API esquecer o filtro. É o modelo mais arriscado para um repositório aberto.

## Riscos

- A tela é o custo que cresce. Um cliente com muitos agentes de tela sai do plano em semanas.
  Precisa de limite de agentes com tela por plano e de suspender a tela de quem está parado.
- Abuso: agentes que navegam e rodam comandos numa VPS nossa podem mandar spam ou atacar. O IP é
  nosso e o provedor pode suspender a conta inteira. Vale limitar saída (portas 25 e 465) e ter
  termos de uso.
- Latência e dados: Hetzner e DigitalOcean não têm região no Brasil. A partir de Maceió, a Europa
  fica a uns 200 ms. Para dados pessoais de clientes brasileiros, a LGPD pede base legal para a
  transferência internacional; quem decide o texto é um jurídico, não esta pesquisa.
- Indisponibilidade de plano: a Hetzner mostra planos esgotados em algumas regiões. O provedor
  de nuvem precisa tentar outra região ou outro plano.
- Suporte: com VPS por cliente, atualizar 100 VPS é 100 atualizações. Antes da nuvem própria,
  falta atualização automática das VPS e um painel nosso que mostre a versão de cada uma.

## Recomendação

1. Agora: manter só o modo "na conta da pessoa" (ADR 0011) e fazer o primeiro teste com uma VPS
   de verdade, que está pendente desde o ADR. Custo zero para nós e mede a RAM real por agente
   com tela.
2. Quando houver nuvem própria: uma VPS por cliente na Hetzner (Helsinki), cobrando por conta com
   franquia de agentes e a tela como adicional (modelo híbrido). Pelos números acima, o piso de
   custo fica em € 9,99 (sem tela) e € 16,99 (equipe com 2 telas) por cliente, mais backup.
3. Não fazer multi-cliente num servidor só, pelo risco de isolamento num código aberto.

O que fica para o Enrick decidir: se o broto.chat terá nuvem própria, em qual região (Europa
mais barata ou Brasil mais perto) e o preço de venda. Essa decisão vira ADR quando tomada.
