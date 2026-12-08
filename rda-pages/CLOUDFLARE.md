# Cloudflare Pages e D1

## Prévia existente

A prévia usa o projeto `rda-d1-validacao`, a branch de implantação `rda-d1`, um banco exclusivo chamado `rda-d1-validacao-db`, o binding `DB` e a rota `/api`. A implantação é por upload direto, separada do projeto `rda` com integração Git. O D1 existente `rda-laboratorio-db` permaneceu intacto. [Abrir a prévia](https://rda-d1.rda-d1-validacao.pages.dev/)

## Preparar um novo ambiente autorizado

1. Em **Workers & Pages → D1**, crie um banco exclusivo para o ambiente e guarde seu ID.
2. Em um diretório de trabalho privado, copie o projeto e configure `wrangler.toml` com o nome do projeto Pages, o nome e o UUID do D1. O UUID do arquivo entregue aponta para um banco local de desenvolvimento. Defina `DB` na configuração do ambiente correto. No dashboard, use **Settings → Bindings → D1 database**.
3. Crie uma variável de tipo **Secret**, `RDA_RATE_SECRET`, com valor aleatório de 32 bytes ou mais, codificado em base64url. Configure a variável no ambiente escolhido. Para prévia via CLI, use `wrangler pages secret put RDA_RATE_SECRET --project-name NOME --env preview`.
4. Confirme o nome e UUID do D1. Aplique as migrações com `npx wrangler d1 migrations apply NOME_DO_BANCO --remote`. Para um banco que já usa a primeira migração, siga [Banco de dados](BANCO-DE-DADOS.md).
5. Prepare o administrador com `node scripts/create-admin.mjs RE "Nome completo" email-institucional ambiente`. Aplique o SQL privado com `npx wrangler d1 execute NOME_DO_BANCO --remote --file private/ambiente/bootstrap.sql`. Distribua a senha temporária por canal institucional autorizado.
6. Na integração Git configurada para o repositório que contém a pasta `rda-pages`, selecione essa pasta como raiz, `npm run build` como comando e `pages-dist` como saída. Em um repositório que comece diretamente com `build.mjs`, use a raiz do próprio repositório. Para laboratório com upload direto, faça `npm run build -- --laboratorio` e `npx wrangler pages deploy pages-dist --project-name NOME --branch rda-d1`.
7. Depois de publicar uma atualização de desenvolvimento, confira se `/api` responde ao teste de autenticação, execute os testes da entrega com dados fictícios e confira a URL da versão oficial antes da integração definitiva.

O bundle de referência do ZIP media 10.256.263 bytes e 2.504.957 bytes em gzip. A compilação separa os recursos públicos como assets do Pages. Os modelos ficam no Worker e o servidor exige sessão administrativa para gerar uma planilha. A Cloudflare documenta 64 MiB sem compressão para o Worker. Gzip continua sendo uma métrica informativa. CPU, memória, quotas de D1 e exportações dependem do volume e do plano contratado. [Limites do Workers](https://developers.cloudflare.com/workers/platform/limits/) · [Limites do D1](https://developers.cloudflare.com/d1/platform/limits/) · [Configuração do Pages](https://developers.cloudflare.com/pages/functions/wrangler-configuration/)

## Publicação automática

A branch de produção é `rda-d1-producao`. O Pages usa a pasta `rda-pages`, o comando `npm run build` e a saída `pages-dist`. Os bindings de banco e segredos são configurados no painel do Cloudflare, por ambiente. O arquivo `wrangler.example.toml` serve para desenvolvimento local. Migrações D1 remotas são aplicadas antes de publicar código que depende delas.

## Retenção de lançamentos excluídos

O Worker `rda-retencao` usa `server/launch-retention.mjs` e o binding de produção `DB`. A rotina de manutenção roda no minuto 15 de cada hora. Ela remove apenas lançamentos marcados como excluídos há pelo menos 30 dias. A trilha de auditoria permanece.

A migração `0003_registration_retention.sql` recupera a data de exclusão pela trilha de auditoria. Para registros antigos sem esse evento, o prazo começa na data de aplicação da migração. Aplique a migração antes da publicação do Pages e depois instale o Worker separado com `workers_dev = false`, `preview_urls = false` e `[triggers]` com `crons = ["15 * * * *"]`.

