const metricIds = Object.keys(metrics).sort((a,b) => {
  const order = id => id.startsWith('op_') ? 1000 : parseInt(id.slice(1),10);
  return order(a) - order(b);
});
const fields = {
  date:'Data', company:'Companhia', team:'Equipe', shift:'Turno', operation:'Atividade',
  responsavelNome:'Responsável', responsavelRe:'RE', startTime:'Início', endTime:'Fim',
  location:'Local', area:'Área', osNumber:'OS', atividade:'Atividade declarada', pelotao:'Equipe declarada', idEscala:'ID da escala', protocolo:'Protocolo',
  notes:'Observações', id:'ID do lançamento'
};
const names = Object.keys(fields);
const boFields = ['vehicle','ticket','nature','station','bopc'];
const labelFor = id => metrics[id]?.sheetLabel || metrics[id]?.label || id;
const metricValue = (item,id) => metricTotals[id]
  ? metricTotals[id].reduce((acc,child) => acc + (item.values?.[child] || 0),0)
  : item.values?.[id] || 0;

async function exportRecords(db,p,period,daily) {
  const params = {...p,month:period.slice(0,7),date:daily ? period : p.date};
  const {where,args} = monthFilter(params);
  const {results} = await db.prepare('SELECT data FROM launches WHERE '+where+' AND deleted=0 ORDER BY day,id LIMIT 6001')
    .bind(...args).all();
  if (results.length > 6000) throw new ApiFault('O arquivo excede 6.000 registros. Selecione um dia ou aplique filtros no Resumo Mensal.',422);
  return results.map(row => JSON.parse(row.data));
}

function detailRows(items) {
  const ids = [...new Set([...metricIds,...items.flatMap(item => Object.keys(item.values || {})).filter(id => /^\w{1,64}$/.test(id))])];
  return [
    [...Object.values(fields),...ids.map(labelFor),'BO/BOPM'],
    ...items.map(item => [
      ...names.map(name => item[name] ?? ''),...ids.map(id => metricValue(item,id)),
      (item.bo || []).map(bo => boFields.map(key => bo[key]).filter(Boolean).join(' · ')).join('\n')
    ])
  ];
}

function safeCsv(value) {
  const cell = String(value ?? '');
  return '"'+(/^[\s\x00]*[=+@-]/.test(cell) ? "'"+cell : cell).replaceAll('"','""')+'"';
}

async function exportData(db,p) {
  const daily = p.action.startsWith('exportDay');
  const period = daily ? p.date : p.month;
  if (!(daily ? validDate(period) : typeof period === "string" && monthPattern.test(period))) return error('Selecione uma data ou mês.');
  if (daily && !companies.includes(p.company)) return error('Selecione a companhia para a planilha diária.');
  const items = await exportRecords(db,p,period,daily);
  const filename = daily ? 'RDA_DIARIO_'+p.company.replace(/[^0-9A-Z]/gi,'').toUpperCase()+'_'+period : 'RDA_MENSAL_'+period;
  if (p.action.endsWith('Csv')) return ok({csv:detailRows(items).map(row => row.map(safeCsv).join(';')).join('\r\n'),filename:filename+'.csv'});

  const company = daily ? p.company : null;
  const key = company === 'PTT' ? 'PTT' : company ? company[0]+'CIA' : 'MENSAL';
  const data = {period,company,items,model:templates[key],filename:filename+'.xlsx'};
  if (p.clientBuild === true) return ok(data);
  const workbook = await assembleWorkbook(data);
  return ok({base64:base64(workbook),filename:data.filename});
}

async function assembleWorkbook({period,company,items,model}) {
  return fillTemplate(period,company,items,detailRows(items),model);
}

const xml = value => String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function column(index) {
  let label = '';
  for (let n=index+1;n>0;n=Math.floor((n-1)/26)) label = String.fromCharCode(65+(n-1)%26)+label;
  return label;
}
const spreadsheetNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
function worksheet({rows,details,unstyled}) {
  const data = rows.map((row,i) => '<row r="'+(i+1)+'">'+row.map((value,j) => {
    const style = unstyled ? 0 : i < (details ? 1 : 2) ? 1 : !details && j === row.length-1 ? 2 : 0;
    const cell = '<c r="'+column(j)+(i+1)+'" s="'+style+'"';
    if (typeof value === 'number') return cell+'><v>'+value+'</v></c>';
    if (typeof value === 'object') return cell+'><f>'+xml(value.formula)+'</f><v>'+value.value+'</v></c>';
    return cell+' t="inlineStr"><is><t xml:space="preserve">'+xml(String(value).replace(/\r/g,'').slice(0,32767))+'</t></is></c>';
  }).join('')+'</row>').join('');
  const last = rows[details ? 0 : 1].length;
  const header = details ? 1 : 2;
  const right = column(last-1);
  return '<worksheet xmlns="'+spreadsheetNS+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="'+header+'" topLeftCell="A'+(header+1)+'" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'+
    '<cols><col min="1" max="1" width="'+(details ? 16 : 71)+'" customWidth="1"/><col min="2" max="'+last+'" width="'+(details ? 24 : 18)+'" customWidth="1"/></cols><sheetData>'+data+'</sheetData>'+
    (details ? '<autoFilter ref="A1:'+right+rows.length+'"/>' : '<mergeCells count="1"><mergeCell ref="A1:'+right+'1"/></mergeCells>')+'</worksheet>';
}
