# Migração futura do histórico

A migração real depende de autorização e de uma amostra do formato antigo. O conversor local foi testado com dados fictícios. A preparação e a reconciliação devem ocorrer em ambiente privado.

1. Exporte policiais e lançamentos do Google Sheets para CSV em UTF-8. Guarde o original, faça uma cópia e trabalhe sobre a cópia. Anote a data da exportação e as contagens por mês e companhia.
2. Normalize os cabeçalhos usando a tabela abaixo. Mantenha os REs como texto, com zeros iniciais. Datas do serviço aceitam `AAAA-MM-DD` ou `DD/MM/AAAA`. Em datas e horários históricos, grave o fuso da fonte no próprio valor, por exemplo `2025-02-01T08:00:00-03:00`.
3. Execute o conversor. Ele escreve identificadores estáveis, verifica relações, separa rejeições e gera o SQL somente quando as validações passam. As senhas antigas são descartadas. Os policiais importados precisam de senha temporária emitida pela administração.

```powershell
python scripts/preparar-migracao.py --policiais private/policiais.csv --lancamentos private/lancamentos.csv --delimitador ";" --saida private/conferencia-01
```

| CSV | Colunas obrigatórias | Complementos |
| --- | --- | --- |
| Policiais | `re,name,company,team,email` | `warName,rank,active,createdAt`. Sem status explícito, a conta começa inativa. Perfis importados começam como Policial. |
| Lançamentos | `id,date,re,responsavelNome,company,team,operation,shift,createdAt` | `updatedAt,updatedByRe,deleted,version,startTime,endTime,location,area,osNumber,notes,idEscala,atividade,pelotao,nome,origem,protocolo`. Use colunas com IDs do schema ou um objeto JSON em `values`. Use um array JSON em `bo` com `vehicle,ticket,nature,station,bopc`. |

4. Confira `relatorio.json`. Revise rejeições por linha, confirme os totais por companhia e mês e confira os hashes das entradas. Guarde SQL e CSV fora de repositórios e do diretório público.
5. Em um D1 novo de homologação com as migrações aplicadas e um administrador separado, confirme que o RE do administrador difere dos REs das planilhas. Aplique uma vez o SQL de importação, com `npx wrangler d1 execute NOME_DO_BANCO --remote --file private/conferencia-01/importar.sql` somente após autorização para o destino.
6. Compare contagens antes/depois, chaves estrangeiras, indicadores e exemplos de exportação. Confira registros corrigidos, excluídos, atividades, responsável e ocorrências. Lançamentos públicos históricos ficam disponíveis para correção administrativa, pois o histórico não carrega código de correção.
7. Faça a virada somente após homologação com a fonte real e aceite da unidade. Preserve a versão anterior e o backup. Se houver divergência, volte ao destino anterior seguindo [Backup e restauração](BACKUP-E-RESTAURACAO.md).
