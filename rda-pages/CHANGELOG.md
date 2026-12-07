# Alterações desta entrega

- Login individual por RE, cookies seguros, senhas temporárias, redefinição administrativa e auditoria do acesso.
- Aba Policiais com cadastro, filtros, edição, perfis, ativação e desativação. Inclusão de edição de perfil próprio e proteção do último administrador no D1.
- Migração de esquema preservando a tabela de lançamentos e acrescentando metadados, índices, versão e auditoria.
- Filtros SQL e paginação por cursor. Resumos tornam-se independentes da quantidade de resultados da página. Correções e exclusões refletem nas consultas e exportações.
- Exclusão lógica individual e em lote, restauração administrativa e navegação na trilha de auditoria.
- Correção pública com código aleatório, classificação consistente na criação e na edição e preservação da identificação declarada.
- Downloads diários e mensais em CSV e XLSX, quadro de BO, abas de operação preenchidas a partir do D1 e cópias de laboratório saneadas.
- Seis modelos originais preservados, recursos estáticos separados do bundle e implantação isolada em Cloudflare Pages.
- Conversão histórica offline, instruções de operação, testes automatizados e critérios para entrada em produção.
