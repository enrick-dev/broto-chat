# 0031. Gravar uma tarefa e propor uma habilidade ("Ensinar a Seiva fazendo")

- Status: proposto
- Data: 2026-12-11

## Contexto

A pessoa quer ensinar uma tarefa fazendo, na tela ao vivo, e deixar a Seiva repetir depois. A
gravação vê o que a pessoa digita e clica, e por isso pode capturar senha, token e dado pessoal. É
o caso mais sensível do produto: segredo nunca passa pelo modelo (ADR 0011) e tudo deixa rastro.
(O número 0026 já é da identidade visual; este é o 0031. Spec de tela na issue #275, servidor na #277.)

## Decisão

**Só local.** A gravação roda e fica no computador da pessoa. Não há envio da gravação para
nuvem, outro servidor ou outra máquina. Servidor remoto não oferece o botão de gravar.

**Formato v1: passos estruturados, sem imagem.** Cada passo é `{ordem, tipo, alvo, valor?, sensivel}`:
tipo (abrir, clicar, digitar, escolher, esperar), alvo descrito em texto (rótulo, papel, endereço)
e o valor digitado só quando não for sensível. Nada de captura de tela nem vídeo na v1.

**Dado bruto some.** O registro bruto (eventos como chegaram) existe só até a pessoa aprovar ou
descartar, e expira em 24 horas se ninguém decidir. Ao aprovar, guarda-se só a habilidade; ao
descartar ou expirar, apaga-se o bruto. Apagar fica na trilha (quem, quando, sem conteúdo).

**Filtro de segredos no servidor.** Antes de gravar e antes de qualquer trecho ir ao modelo, o
servidor passa cada passo por filtro (o `redige` do `logSeguro`, mais regras de campo: tipo
senha, autocompletar de credencial, padrões de chave e cartão). Valor suspeito é trocado por
`[oculto]` e o passo vira `sensivel: true`. O filtro roda no servidor, nunca só na tela, e tem teste
com casos de senha, token, chave e cartão (sem chaves reais: `'x'.repeat(n)`).

**Narração fica para a v2.** Áudio não entra agora (traria voz, transcrição e mais dado pessoal).

**Habilidade versionada e "proposta".** O resultado nasce como habilidade `proposta`, com versão
1. Só passa a `ativa` quando a pessoa revisa e aprova. Editar cria nova versão; a anterior
fica para voltar. Agente nenhum usa habilidade proposta.

**Passo sensível sempre pede cartão.** Passo com `sensivel: true` (login, pagamento, envio,
apagar) vira cartão de aprovação na hora de rodar (#166), mesmo com autonomia alta. A habilidade
guarda que ali há um cartão, nunca o valor.

## Consequências

- Gravação não vaza para fora do computador e some sozinha em 24 horas se esquecida.
- O filtro pode errar para os dois lados: ocultar demais (a pessoa edita o passo) ou deixar passar
  segredo sem nome nem formato conhecido. Por isso o bruto expira e o passo é revisado antes de
  ativar. O limite é o mesmo do `redige`.
- Sem imagem, passos em telas muito visuais ficam menos precisos; revisitar na v2 com novo ADR.
- Implementação: servidor na #277 (rotas, filtro, versão, rastro, descarte, expiração), tela na #275.
  Revisão de segurança do PR do servidor é minha (Téo).

## Implementação (servidor, #277)

Rotas: `POST /gravacoes` (filtra e guarda o bruto, só em servidor local), `GET /gravacoes/:id`,
`POST /gravacoes/:id/aprovar` (cria a habilidade `proposta`, versão 1, e apaga o bruto),
`DELETE /gravacoes/:id` (descartar) e `POST /habilidades/:id/ativar`. O bruto expira em 24 horas
(apagado na próxima leitura). Habilidade `proposta` não aparece para agente (motor, barra, ferramenta).
Trilha: `gravacao.criada`, `gravacao.aprovada`, `gravacao.descartada`, `habilidade.ativada`, sem conteúdo.
Pendente: nova versão ao editar uma habilidade (tabela `habilidade_versoes` já existe, só a v1 é gravada).
