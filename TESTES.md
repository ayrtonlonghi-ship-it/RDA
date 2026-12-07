# Validação da entrega

Data da validação: 7 de dezembro de 2026, horário de São Paulo. Os ambientes de teste usaram dados fictícios.

| Funcionalidade | Situação e evidência |
| --- | --- |
| Build e sintaxe | Implementada e testada. Build local e de laboratório compilados. Wrangler implantou a prévia na branch `rda-d1`. |
| D1 e migrações | Implementada e testada. Migrações aplicadas em D1 local com lançamento anterior de amostra e em um D1 remoto novo. Verificação de chaves estrangeiras sem erros. |
| Cadastro e perfis | Implementada e testada. Criação, RE duplicado, filtros, edição própria, restrição administrativa e proteção da última conta administradora. |
| Login, sessões e recuperação | Implementada e testada. Login válido, inválido e inativo, sessão expirada, logout, limitação de tentativas, troca obrigatória e redefinição com revogação. A recuperação da interface orienta o contato com a administração. |
| Lançamento e rastreabilidade | Implementada e testada. Cadastro, confirmação no D1, repetição do envio, edição com versão, exclusão lógica em lote, restauração, filtros e trilha de ações. |
| Delegada/DEJEM | Implementada e testada. Criação, revisão, correção e mudança de turno pelo código. A API recusa busca sem o código e após expiração. O Chrome completou criação e correção a 390 px. |
| Resumos e paginação | Implementada e testada. Filtros, navegação por cursor, somas atualizadas após correção, exclusão e restauração, e totalização de 3.200 lançamentos. |
| CSV e XLSX | Implementada e testada. Downloads diário e mensal na prévia. No Chrome, o botão mensal acionou o download do XLSX. Em Excel instalado, os arquivos locais abriram com 25 e 43 abas e total de 11 autuações na amostra. A inspeção verificou integridade ZIP/XML, fórmulas, mesclagem, BO, consolidação, aba MECS e um XLSX mensal local de 3.200 registros. Há limite preventivo de 6.000 registros por exportação; volumes superiores precisam de recorte e teste de capacidade com o volume real. |
| Responsividade | Implementada e testada no Chrome headless em 1366×768, 1024×768, 768×1024 e 390×844. O teste abriu o login, a recuperação e o formulário público nas quatro dimensões, além de validar navegação administrativa em desktop e celular. |
| Segurança | Implementada e testada no escopo da aplicação. Checagem de sessão e de origem, permissões, cabeçalhos, bloqueio de perfis e auditoria das dependências. O `npm audit` retornou zero vulnerabilidades no momento da execução. |
| Migração do histórico | Procedimento implementado e testado com CSV fictício. Conversão, rejeição de data e duplicidade, verificação de integridade e conferência de totais. Cabeçalhos reais e correspondências das planilhas antigas aguardam homologação e autorização. |
| Símbolos oficiais e planilhas auxiliares | Pendentes. O pacote contém imagem da viatura e espaços para os dois símbolos. Os modelos originais trazem referências `#REF!` em abas auxiliares que aguardam validação da regra institucional. |
| Implantação definitiva e GitHub | Dependentes de autorização ou acesso externo. A prévia isolada foi publicada. A branch `rda-d1` está versionada localmente. Não houve push, merge ou migração de dados históricos. |

## Como reproduzir

```powershell
npm ci
npm test
.\tests\check-excel.ps1
npm audit --audit-level=moderate
```

Para validar a prévia com a conta de laboratório, use os comandos abaixo. Eles esperam o caminho do arquivo privado e escrevem as planilhas de teste em `test-results/`. O primeiro teste cria e desativa um lançamento fictício. O segundo cria e corrige um lançamento público fictício.

```powershell
node tests/smoke-preview.mjs https://rda-d1.rda-d1-validacao.pages.dev private/validacao/admin.json
node tests/browser.mjs https://rda-d1.rda-d1-validacao.pages.dev private/validacao/admin.json
```

O arquivo diário original tem 24 abas. O mensal tem 42. A aba Lançamentos acrescenta o detalhamento e permite conferir o que excede os espaços fixos do modelo. O XLSX usa dados do D1 e é montado em um Worker do navegador para evitar que a compressão mensal dependa do limite de CPU do Pages. Montar o XLSX inteiro no Worker de servidor funcionou no ambiente local, mas apresentou resposta 503 intermitente na prévia antes da correção do caminho usado pelo navegador.

Bundle prévio original: 10.256.263 bytes e 2.504.957 bytes em gzip. Bundle final de referência com os modelos originais: 9.862.362 bytes e 2.375.247 em gzip. Bundle publicado de laboratório com cópias saneadas: 9.928.990 bytes e 2.239.983 em gzip. Os seis arquivos Excel da pasta `templates` têm o mesmo SHA-256 que os arquivos do ZIP original.
