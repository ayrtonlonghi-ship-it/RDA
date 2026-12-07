# RDA · Relatório Diário de Atividades

Aplicação da 2ª Companhia do 1º BPTran. O Cloudflare Pages hospeda a interface institucional e atende `POST /api` por um Worker. O D1 guarda cadastros, sessões, lançamentos e auditoria. Os modelos Excel originais ficam em `templates/`.

**Ambiente de validação** · [Prévia isolada no Cloudflare Pages](https://rda-d1.rda-d1-validacao.pages.dev/). Use dados fictícios. As credenciais de demonstração ficam no arquivo privado local, fora do ZIP. A branch de desenvolvimento é `rda-d1`.

## Documentação

- [Instalação local e primeiro administrador](INSTALACAO.md)
- [Configuração do Cloudflare e implantação](CLOUDFLARE.md)
- [Esquema D1 e permissões](BANCO-DE-DADOS.md)
- [Preparação da migração dos dados históricos](MIGRACAO.md)
- [Segurança e limites operacionais](SEGURANCA.md)
- [Auditoria inicial](docs/AUDITORIA-INICIAL.md)
- [Resultados dos testes e situação por funcionalidade](TESTES.md)
- [Alterações entregues](CHANGELOG.md)
- [Backup e restauração](BACKUP-E-RESTAURACAO.md)
- [Checklist de produção](docs/CHECKLIST-PRODUCAO.md)

A imagem da viatura veio do ZIP original. Os espaços da interface reservam lugar para o brasão da 2ª CiaPTran e o símbolo do Policiamento de Trânsito. Os arquivos oficiais dos símbolos devem ser fornecidos pela unidade.
