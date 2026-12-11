# 0039. Instalador escuta só em 127.0.0.1 por padrão

- Status: proposto
- Data: 2026-12-11

## Contexto

Sem `--dominio` nem `--tailscale`, o `instalar.sh` subia o servidor em `http://IP:porta`, aberto na
internet. O cookie de sessão só sai `Secure` com `PUBLIC_URL` em https, então senha e sessão trafegavam
sem proteção (#455).

## Decisão

- Sem `--dominio` nem `--tailscale`, o servidor escuta só em `127.0.0.1` (`HOST=127.0.0.1`). Nenhuma porta
  pública é aberta.
- O modo antigo (`HOST=0.0.0.0`, HTTP aberto) só existe com `--inseguro`, e o instalador avisa em vermelho.
- No fim, o instalador mostra o túnel SSH do primeiro acesso: `ssh -L PORTA:127.0.0.1:PORTA usuario@servidor`.
- Quem reinstala um servidor que estava aberto recebe um aviso de que ele passou a escutar só local, com o
  caminho para manter aberto (`--inseguro`) ou abrir para o time (`--dominio`, `--tailscale`).
- `--atualizar` não mexe no ambiente, então não muda como o servidor escuta.

## Consequências

- Instalar sem opções é seguro; abrir ao mundo exige escolha explícita.
- O primeiro acesso precisa de SSH. Para o time, o caminho continua sendo domínio com HTTPS ou Tailscale.
