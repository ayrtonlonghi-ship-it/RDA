# Banco de dados D1

| Estrutura | Conteúdo |
| --- | --- |
| `officers` | UUID, RE único, nome, nome de guerra, posto/graduação, companhia, equipe, e-mail, perfil, situação, hash, troca obrigatória, expiração da senha temporária e datas. |
| `sessions` | Hash do token, identificador do policial, criação, expiração e revogação. |
| `launches` | UUID, data, RE histórico, vínculo interno, atributos pesquisáveis e JSON com o formulário completo. As edições guardam a versão, data e responsável. A exclusão é lógica. |
| `audit_logs` | Data, ação, identificador do autor e do registro ou período. O formulário público tem autor administrativo vazio. |
| `rate_limits` | Contadores por janela e identificador protegido com HMAC. |
| `legacy_sessions` | Arquivo da estrutura de sessão anterior, sem uso pela API. |

`0000_laboratorio.sql` reproduz o esquema anterior. `0001_rda_d1.sql` preserva os lançamentos e cria as estruturas definitivas. As sessões antigas deixam de autorizar acesso. A rota de correção de registros públicos antigos exige atendimento administrativo. Em banco novo, aplique as duas migrações em ordem.

Em banco anterior criado pelo Drizzle, compare primeiro `sqlite_schema`, `PRAGMA table_info` e as contagens com a cópia de segurança. Se `sessions` e `launches` já existem, a migração original foi aplicada fora do Wrangler. Em uma cópia de homologação, registre `0000_laboratorio.sql` na tabela de controle de migrações do Wrangler somente após confirmar que a estrutura corresponde. Outra opção é aplicar o SQL `0001_rda_d1.sql` diretamente na cópia e registrar ambas como aplicadas antes de futuras alterações pelo Wrangler. Valide `PRAGMA foreign_key_check`, as contagens e uma amostra de registros. Evite reaplicar a criação das tabelas em um banco já inicializado.

Administradores gerenciam cadastro, perfis, planilhas, resumos, recuperação e auditoria. Policiais autenticados veem seus lançamentos internos, podem corrigir envios próprios ativos em até 24 horas e usar exclusão lógica conforme o acesso do sistema anexado. O servidor valida perfil, vínculo, companhia e datas. Resumos usam agregação SQL e a listagem usa cursor de data e ID. Companhia e equipe são catálogos institucionais do schema compartilhado. O mesmo catálogo preenche os controles e valida as entradas. A última conta administrativa ativa tem proteção no D1.

As versões em `launches.data` ajudam a detectar alterações concorrentes. Os eventos de criação, correção, exclusão e restauração são inseridos por gatilhos. As auditorias de exportação são criadas após a montagem do arquivo. Os registros de auditoria guardam eventos, identificadores e datas. Para recuperar o conteúdo de uma versão anterior do formulário, use a cópia de segurança correspondente.

A Auditoria inclui pendências de preenchimento. O RDA sinaliza horários incompletos ou iguais e BO/BOPM com dados e sem natureza. A administração pode adicionar o motivo de uma pendência e marcar a versão revisada como resolvida. A resolução é vinculada à versão, permitindo nova análise se o lançamento mudar. Os telefones do cadastro são usados para abrir o contato no WhatsApp na área administrativa.
