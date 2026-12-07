const metricIds = Object.keys(metrics).sort((a,b) => {
  const order = id => id.startsWith('op_') ? 1000 : parseInt(id.slice(1),10);
  return order(a) - order(b);
});
const fields = {
  date:'Data', company:'Companhia', team:'Equipe', shift:'Turno', operation:'Atividade',
  responsavelNome:'Responsável', responsavelRe:'RE', startTime:'Início', endTime:'Fim',
  location:'Local', area:'Área', osNumber:'OS', idEscala:'ID da escala', protocolo:'Protocolo',
  notes:'Observações', id:'ID do lançamento'
};
const names = Object.keys(fields);
const boFields = ['vehicle','ticket','nature','station','bopc'];
const labelFor = id => metrics[id]?.sheetLabel || metrics[id]?.label || id;
const metricValue = (item,id) => metricTotals[id]
  ? metricTotals[id].reduce((acc,child) => acc + (item.values?.[child] || 0),0)
  : item.values?.[id] || 0;
const sum = values => Math.round(values.reduce((total,value) => total + value,0)*1e6)/1e6;

async function exportRecords(db,period,company) {
  const records = [];
  let lastDay = '', lastId = '';
  for (;;) {
    const {results} = await db.prepare(
      'SELECT day,id,data FROM launches WHERE day >= ? AND day < ? AND (day,id) > (?,?) AND deleted=0 ORDER BY day,id LIMIT 250'
    ).bind(period,period+'~',lastDay,lastId).all();
    for (const row of results) {
      const item = JSON.parse(row.data);
      if (!company || company === item.company) records.push(item);
    }
    if (results.length < 250) return records;
    ({day:lastDay,id:lastId} = results.at(-1));
  }
}

function detailRows(items) {
  const ids = [...new Set([...metricIds,...items.flatMap(item => Object.keys(item.values || {}))])];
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
  if (!(daily ? dayPattern : monthPattern).test(period)) return error('Selecione uma data ou mês.');
  if (daily && !companies.includes(p.company)) return error('Selecione a companhia para a planilha diária.');
  const items = await exportRecords(db,period,daily ? p.company : '');
  const details = detailRows(items);
  const filename = daily ? 'RDA_DIARIO_'+p.company.replace(/[^0-9A-Z]/gi,'').toUpperCase()+'_'+period : 'RDA_MENSAL_'+period;
  if (p.action.endsWith('Csv')) return ok({csv:details.map(row => row.map(safeCsv).join(';')).join('\r\n'),filename:filename+'.csv'});

  const workbook = await fillTemplate(period,daily ? p.company : null,items,details);
  return ok({base64:base64(workbook),filename:filename+'.xlsx'});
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
