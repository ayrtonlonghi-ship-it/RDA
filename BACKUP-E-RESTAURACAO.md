# Backup e restauração

## Antes de uma mudança

1. Guarde o ZIP do código que está em uso e o identificador da implantação. A cópia do ZIP inicial foi preservada no espaço de trabalho.
2. Identifique o D1 correto no dashboard e anote ID, horário local e versão da migração. Exporte o banco antes de mudanças de esquema e importações. Exemplo com a CLI autenticada cuja configuração aponta ao banco autorizado.

```powershell
npx wrangler d1 export NOME_DO_BANCO --remote --output private/backup-AAAA-MM-DD.sql
Get-FileHash -Algorithm SHA256 private/backup-AAAA-MM-DD.sql
```

3. Anote o ponto de restauração gerido pelo D1, quando disponível no plano. Armazene cópia e hash em local criptografado e com acesso restrito. Considere os mecanismos de retenção e eliminação aprovados para o ambiente.

## Validar antes de restaurar

Crie um D1 separado e restaure o backup primeiro nele. Um backup completo já inclui schema. Confira as tabelas, amostras de registros, `PRAGMA foreign_key_check` e totais operacionais. Confirme o comando, o UUID e a autorização antes de qualquer troca de binding. Revogue sessões válidas da cópia restaurada antes de expor o ambiente restaurado. Revalide permissões e senhas temporárias.

Se a atualização não passar pela homologação, volte o binding à base anterior preservada e volte à implantação anterior pelo painel do Pages. Se uma mudança já tiver afetado registros reais, conserve uma cópia do estado atual e reconcilie lançamentos posteriores ao backup antes de restaurar. Use o mecanismo [Time Travel do D1](https://developers.cloudflare.com/d1/reference/time-travel/) apenas após autorização e levante o impacto da janela que será revertida.
