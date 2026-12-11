# 0035. Entrar neste computador, sem senha

- Status: proposto
- Data: 2026-12-11

## Contexto

O app de computador roda o servidor da própria pessoa. Pedir e-mail e senha toda vez, na mesma máquina,
é atrito sem ganho de segurança (#356).

## Decisão

- Desligado por padrão (`ENTRAR_NESTE_COMPUTADOR=ligado` liga). Só vale com servidor em loopback, `APP_TOKEN`
  definido e sem proxy. Origem não local, cabeçalho de proxy ou Host de fora recebem 404.
- O app de computador pede um bilhete de uso único (60 s) com o `APP_TOKEN`, guardado só por hash. A sessão
  resultante dura 8 h.
- **Conta com 2FA também entra por este caminho.** Quem tem o `APP_TOKEN` já controla o computador, então o
  segundo fator não protege nada a mais aqui. O rastro `conta.entrada_local` leva `totpPulado: true` nesse caso.
- **Modo para servidor de uma pessoa só.** Entra sempre como a primeira pessoa criada. Não ligar em servidor
  compartilhado por várias pessoas.

## Consequências

- Cada entrada deixa rastro; a sessão pode ser encerrada em `/api/conta/sair` e não vale depois disso.
- Se o servidor passar a ter várias pessoas na mesma máquina, este ADR precisa ser revisto.
