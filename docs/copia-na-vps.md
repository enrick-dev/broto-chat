# Cópia do banco na VPS

O `instalar.sh` liga um timer do systemd (`broto-chat-copia.timer`) que, toda noite às 03:30 (com até 10 minutos de atraso aleatório), faz uma cópia consistente do banco com o servidor ligado. O método é o mesmo do app de computador: `VACUUM INTO`, chamado por `broto-servidor copia <arquivo>`.

- As cópias ficam em `/var/lib/broto-chat/copias` (mesma pasta de dados do servidor, só o usuário `broto` lê), com nome `broto-AAAA-MM-DD_HH-MM-SS.db` (hora UTC).
- Ficam só as 14 mais novas. Dá para mudar com `COPIAS_MANTER` no arquivo abaixo.
- Se a VPS estava desligada na hora, o timer roda assim que ela volta (`Persistent=true`).
- Ver o estado: `systemctl list-timers broto-chat-copia.timer` e `journalctl -u broto-chat-copia -n 20`. Fazer uma agora: `sudo systemctl start broto-chat-copia.service`.

## Aviso: sem o BROTO_SECRET a cópia não restaura o cofre

O banco guarda os segredos do cofre cifrados com chaves que derivam do `BROTO_SECRET` (em `/etc/broto-chat.env`). A cópia do banco **sem esse segredo restaura as conversas, mas não o cofre**. Guarde o `BROTO_SECRET` num lugar seguro fora do servidor (gerenciador de senhas), separado das cópias. A cópia enviada para fora também não leva o segredo.

## Enviar uma cópia cifrada para fora (opcional)

Um disco perdido leva as cópias locais junto. Para mandar uma cópia para outro lugar, crie `/etc/broto-chat-copia.env` com o que quiser. Ele guarda chaves, então só o root lê: dono `root:root` e permissão `600` (o systemd lê como root e passa para o serviço).

```
# senha da cifra (AES-256). Obrigatória para enviar. NÃO use o BROTO_SECRET; guarde fora da VPS.
COPIA_FORA_SENHA_ARQUIVO=/etc/broto-chat-copia.senha
# uma pasta (um disco montado, NFS, rclone mount…)
COPIA_FORA_PASTA=/mnt/backup/broto
# ou um S3 compatível (precisa do aws cli na VPS)
COPIA_FORA_S3=s3://meu-bucket/broto
COPIA_FORA_ENDPOINT=https://s3.exemplo.com   # só para quem não é a AWS
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
```

Crie a senha: `head -c 32 /dev/urandom | base64 | sudo tee /etc/broto-chat-copia.senha`, depois `sudo chown broto /etc/broto-chat-copia.senha && sudo chmod 600 /etc/broto-chat-copia.senha`, e **copie essa senha para fora da VPS**: sem ela a cópia cifrada não abre.

Sem a senha o script não envia nada (nunca sobe sem cifrar). Os arquivos vão como `broto-….db.enc`; na pasta de fora ficam as 14 mais novas, no S3 a limpeza é por regra de ciclo de vida do bucket.

A cifra deixa a cópia de fora privada, mas ainda não protege contra alteração: quem consegue escrever no bucket ou na pasta de fora pode trocar o arquivo, e o restaurar não percebe. A conferência de integridade (HMAC ou `age`) vem na #556. Até lá, deixe a escrita no destino só para a VPS.

## Restaurar

1. Pare o servidor: `sudo systemctl stop broto-chat`.
2. Se a cópia veio de fora, abra: `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in broto-….db.enc -out broto.db -pass file:/caminho/da/senha`.
3. Guarde o banco atual, por garantia: `sudo mv /var/lib/broto-chat/broto.db /var/lib/broto-chat/broto.db.antes` e apague `broto.db-wal` e `broto.db-shm` se existirem.
4. Ponha a cópia no lugar: `sudo cp /var/lib/broto-chat/copias/broto-AAAA-MM-DD_HH-MM-SS.db /var/lib/broto-chat/broto.db` (ou o `broto.db` aberto no passo 2), depois `sudo chown broto:broto /var/lib/broto-chat/broto.db && sudo chmod 600 /var/lib/broto-chat/broto.db`.
5. Confira que `/etc/broto-chat.env` tem o **mesmo** `BROTO_SECRET` de antes (numa VPS nova, copie o arquivo do segredo antigo). Com outro segredo o cofre não abre.
6. Ligue: `sudo systemctl start broto-chat` e confira `curl http://127.0.0.1:47821/api/health`.

Numa VPS nova: rode o `instalar.sh`, pare o serviço, troque o `BROTO_SECRET` pelo antigo e siga do passo 2.
