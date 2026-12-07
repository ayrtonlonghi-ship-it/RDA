# Auditoria inicial

O ZIP contém a interface institucional, a API em um Worker de modo avançado do Pages, seis modelos Excel e uma migração de laboratório. A pasta recebida não tem metadados Git nem configuração Wrangler. A página oficial respondeu à leitura HTTP e serviu arquivos de uma versão diferente. A auditoria e as alterações usam a versão anexada como base.

- O login mapeava dois REs fixos a perfis e à mesma senha. A sessão era ligada ao perfil e ficava acessível ao JavaScript da página. Faltavam cadastro persistente, revogação individual e limitação de tentativas.
- A tela de policiais e os formulários de cadastro e recuperação chamavam ações ausentes. O CSS também escondia ações administrativas.
- A listagem mensal truncava em 3.000 registros. A interface calculava os indicadores a partir da própria listagem. A exclusão lógica não tinha trilha de alterações nem restauração.
- A correção externa autorizava leitura e alteração só com RE e escala; a edição também perdia a classificação calculada na criação. A validação de atividades, horários e indicadores no servidor era parcial.
- A exportação já usava os modelos locais e dados D1, mas montava listas grandes em memória. O Worker incluía modelos e arquivos públicos em base64, e a lista de planilhas diárias era truncada junto com a listagem.
- O arquivo visual local é a imagem da viatura. Os dois espaços para símbolos institucionais existem no cabeçalho, sem os arquivos oficiais.
- A arquitetura anexada usa a rota /api. Os comentários históricos do frontend citavam o sistema anterior. A migração de dados históricos é uma atividade separada da mudança de esquema.

A cópia intacta do ZIP foi preservada na raiz do espaço de trabalho antes das mudanças. As fases seguintes usam migrações aditivas, autenticação individual, testes com dados fictícios e validação do build local.
