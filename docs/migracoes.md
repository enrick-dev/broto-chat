# Migrações do banco: subir e voltar

As migrações ficam em `packages/db/src/migracoes.ts`, em SQL puro, e rodam na subida do servidor, em ordem, cada uma numa transação. A versão aplicada fica em `PRAGMA user_version`. Nunca edite uma migração que já saiu: crie a próxima.

## Subir

Ao abrir o banco, o servidor aplica sozinho o que falta. Se uma migração falha, a transação volta e o banco fica na versão anterior.

## Voltar

As migrações só andam para frente (não há "desfazer" em SQL). A volta é restaurar a cópia feita antes de subir:

1. Pare o servidor.
2. Faça a cópia: `sqlite3 broto.db "VACUUM INTO 'broto.antes.db'"` (ou copie `broto.db` com o servidor parado).
3. Instale a versão nova e abra o servidor. Ele migra sozinho.
4. Se algo der errado: pare o servidor, volte a versão anterior do app e copie `broto.antes.db` por cima de `broto.db` (apague `broto.db-wal` e `broto.db-shm`).

O que se escreveu depois da subida se perde na volta. Por isso a cópia vem antes.

## Testes

`packages/db/src/migracoes.test.ts`, que o CI roda junto com `bun test`:

- cria um banco na versão 1 com dados de exemplo inventados e sobe uma migração por vez, conferindo as contagens a cada degrau, a integridade e as chaves estrangeiras;
- abre um arquivo antigo pelo `Banco` e confere que os dados continuam, e que reabrir não reaplica nada;
- faz a cópia antes de subir, restaura e confere que o banco volta idêntico e sobe de novo.

Toda migração nova já entra nesses testes sozinha. Quando ela mudar o sentido de uma coluna antiga, ajuste a exceção em `confere`.
