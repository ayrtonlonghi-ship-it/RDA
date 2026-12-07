# Instalação local

Abra o PowerShell na pasta `rda-pages`. Use Node.js 22 ou posterior e Python 3 para os testes de planilhas e migração. A validação desta entrega usou Node 26 e Python 3.15.

1. Copie `wrangler.example.toml` para `wrangler.toml` para executar localmente. Execute `npm ci`.
2. Execute `npm run build`. Para gerar uma versão de demonstração com modelos saneados e faixa de laboratório, execute `npm run build -- --laboratorio`.
3. Crie o esquema local com `npx wrangler d1 migrations apply DB --local`.
4. Crie o primeiro administrador com os comandos a seguir. Troque os dados fictícios quando for configurar um ambiente institucional autorizado.
5. Execute `npm run dev` e abra [o endereço local](http://127.0.0.1:8791/). O navegador aceita a configuração de cookies seguros em loopback.

```powershell
node scripts/create-admin.mjs 900000-0 "Administração Fictícia" validacao@policiamilitar.sp.gov.br local
npx wrangler d1 execute DB --local --file private/local/bootstrap.sql
```

Abra `private/local/admin.json` no computador e informe RE e senha temporária. O primeiro acesso exige a senha atual e uma nova senha com pelo menos 15 caracteres. A senha temporária vale 48 horas. O SQL só cria a conta se a tabela estiver vazia. Mova ou descarte os arquivos privados após guardar a credencial de forma segura. Para outra preparação local, use um novo identificador no último argumento do script. Em banco com administrador existente, use o atendimento administrativo.

## Erros comuns

| Sintoma | Verificação |
| --- | --- |
| Falta a pasta `pages-dist` | Execute `npm run build`. |
| Banco indisponível | Confira o nome do binding `DB` e aplique as migrações no D1 local. |
| A página abre, mas o login falha | Use o endereço de loopback indicado e confira o cadastro e a validade da senha temporária. |
| Exportação vazia | Confira o mês selecionado, a companhia e o status do lançamento. |
| Falta Python no build de laboratório | Configure `RDA_PYTHON` com o caminho do interpretador. |
| Erro de porta ocupada | Escolha outra porta com `npx wrangler pages dev --ip 127.0.0.1 --port 8792`. |
