# Testes de carga e exportação do RDA

A atualização foi validada no ambiente isolado `rda-d1-validacao`. Os testes usaram exclusivamente cadastros e lançamentos fictícios. O projeto oficial permanece na versão anterior até uma implantação aprovada.

## Pico de envios

| Ambiente e cenário | Resultado |
| --- | --- |
| D1 local com quatro contas de policiais em quatro companhias | 400 lançamentos em ondas de 40, 80, 120 e 160 envios. Todos confirmados. |
| Prévia Cloudflare | 420 lançamentos autenticados em ondas de 40, 80, 160 e 140. Na onda de 160, todos salvaram na primeira tentativa e 95% das respostas chegaram em até aproximadamente 0,92 s, medidos do computador de teste. Os envios autenticados usaram uma sessão administrativa de laboratório. |
| Formulário público, mesmo IP | 160 envios simultâneos aprovados no D1 local e 120 aprovados na prévia Cloudflare. |
| Reenvios | 40 reenvios de 20 registros retornaram os identificadores já gravados na prévia. Nenhuma duplicata criada. |
| Controle individual do formulário | Localmente a proteção por RE bloqueou após o limite configurado. |
| Exclusão em lote | A execução remota mostrou que os metadados do D1 incluíam os gatilhos na quantidade de mudanças. A API agora conta as linhas retornadas pelo próprio UPDATE. A repetição limpou os 540 registros fictícios da rodada por exclusão lógica. |

Esses resultados descrevem os picos observados, em uma rede e período de teste. Login simultâneo em massa, uso sustentado e rede degradada não foram medidos na Cloudflare.

## Fechamento mensal

- Um mês fictício com 15.000 lançamentos, incluindo as quatro companhias e o PTT, foi carregado em 38 respostas de no máximo 400 registros. O mesmo fluxo de paginação foi verificado no D1 remoto com mais de 400 registros em um mês.
- Um único XLSX e um único CSV foram produzidos. O Microsoft Excel abriu o XLSX com 43 abas, 15.000 linhas de lançamento e o total esperado de 45.000 autuações. O teste independente também conferiu as somas de cada um dos 30 dias.
- O botão de download busca as páginas por data e identificador. O servidor verifica a revisão do período em cada página. Se alguém corrigir ou enviar um registro durante a coleta, o navegador reinicia a coleta uma vez e informa se o período continuar mudando. A criação do arquivo usa compressão incremental em um Worker do navegador.
- As abas auxiliares preservam as referências preexistentes dos modelos. A homologação das fórmulas `#REF!` permanece pendente.

## Proteções de envio

O navegador repete uma vez um novo envio se receber resposta de ocupação temporária ou perder a comunicação. A repetição usa a mesma chave de envio ou código de correção. Correções mantêm controle de versão. O formulário público tem limites por finalidade, com até 500 envios por IP em 15 minutos, 12 por RE na mesma janela e 60 buscas por IP. Esses controles permitem um pico legítimo de pessoas em uma rede compartilhada e preservam a limitação individual.

## Reproduzir

```powershell
npm test
npm run test:escala
python tests/check-scale-files.py
node tests/scale-preview.mjs https://rda-d1.rda-d1-validacao.pages.dev private/validacao/admin.json
```

A implantação precisa da migração aditiva `0002_export_revision.sql`, aplicada antes da publicação do Worker. A mudança de exportação usa o mesmo endereço e os mesmos botões. O caminho antigo da API permanece compatível com clientes anteriores e conserva o limite de 6.000 para uma resposta única.
