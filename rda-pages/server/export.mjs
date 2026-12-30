const metricIds = Object.keys(metrics).sort((a,b) => {
  const order = id => id.startsWith('op_') ? 1000 : parseInt(id.slice(1),10);
  return order(a) - order(b);
});
const fields = {
  date:'Data', company:'Companhia', team:'Equipe', shift:'Turno', operation:'Atividade',
  responsavelNome:'Responsável', responsavelRe:'RE', startTime:'Início', endTime:'Fim',
  location:'Local', area:'Área', osNumber:'OS', atividade:'Atividade declarada', pelotao:'Equipe declarada', idEscala:'ID da escala', protocolo:'Protocolo',
  notes:'Observações', id:'ID do lançamento', vehicle:'Viatura'
};
const names = Object.keys(fields);
const boFields = ['vehicle','ticket','nature','station','bopc'];
const labelFor = id => metrics[id]?.sheetLabel || metrics[id]?.label || id;
const metricValue = (item,id) => metricTotals[id]
  ? metricTotals[id].reduce((acc,child) => acc + (item.values?.[child] || 0),0)
  : item.values?.[id] || 0;

function exportFilter(p,period,daily) {
  return monthFilter({...p,month:period.slice(0,7),date:daily ? period : p.date});
}

async function exportRecords(db,p,period,daily) {
  const {where,args} = exportFilter(p,period,daily);
  const {results} = await db.prepare('SELECT data FROM launches WHERE '+where+' AND deleted=0 ORDER BY day,id LIMIT 6001')
    .bind(...args).all();
  if (results.length > 6000) throw new ApiFault('Use a exportação paginada para baixar mais de 6.000 registros.',422);
  return results.map(row => JSON.parse(row.data));
}

async function exportPage(db,p,period,daily) {
  const filter = exportFilter(p,period,daily);
  const version = db.prepare('SELECT revision FROM export_revisions WHERE period=?').bind(period);
  return readLaunchPage(db,p,filter,version,day => day.startsWith(period));
}

async function listServiceOrders(db,p) {
  const {start,end} = p;
  if (!validDate(start) || !validDate(end) || start > end) throw new ApiFault('Confira o período da consulta.');
  const filter = {where:'day BETWEEN ? AND ? AND operation=?',args:[start,end,'OS - Ordens de Serviço']};
  // As revisões mensais crescem a cada inclusão, edição, exclusão ou restauração.
  const version = db.prepare('SELECT sum(revision) AS revision FROM export_revisions WHERE length(period)=7 AND period BETWEEN ? AND ?')
    .bind(start.slice(0,7),end.slice(0,7));
  const page = await readLaunchPage(db,p,filter,version,day => day >= start && day <= end,launchViewFields,launchView);
  return ok(page);
}

async function readLaunchPage(db,p,{where,args},versionQuery,withinPeriod,fields='day,id,data',parse=row => JSON.parse(row.data)) {
  const cursor = p.cursor ?? null;
  if (cursor && (!validDate(cursor.day) || !withinPeriod(cursor.day) || typeof cursor.id !== 'string' ||
      !cursor.id || cursor.id.length > 64 || !Number.isSafeInteger(p.revision) || p.revision < 0)) {
    throw new ApiFault('Página da exportação inválida.');
  }
  const pageSize = 400;
  const scan = db.prepare('SELECT '+fields+' FROM launches WHERE '+where+' AND deleted=0'+
    (cursor ? ' AND (day,id)>(?,?)' : '')+' ORDER BY day,id LIMIT ?')
    .bind(...args,...(cursor ? [cursor.day,cursor.id] : []),pageSize+1);
  const [version,page] = await db.batch([versionQuery,scan]);
  const revision = version.results[0]?.revision ?? 0;
  if (cursor && p.revision !== revision) {
    throw new ApiFault('Houve alterações no período durante o download. Aguarde o término dos envios e baixe novamente.',409,'export_changed');
  }
  const rows = page.results;
  const more = rows.length > pageSize;
  if (more) rows.pop();
  const tail = rows.at(-1);
  return {items:rows.map(parse),revision,next:more ? {day:tail.day,id:tail.id} : null};
}

function detailColumns(items) {
  const ids = new Set(metricIds);
  for (const item of items) {
    for (const key of Object.keys(item.values || {})) {
      if (/^\w{1,64}$/.test(key)) ids.add(key);
    }
  }
  return [...ids];
}

function* detailRows(items, ids = detailColumns(items)) {
  yield [...Object.values(fields),...ids.map(labelFor),'BO/BOPM'];
  for (const item of items) {
    yield [
      ...names.map(name => item[name] ?? ''),...ids.map(id => metricValue(item,id)),
      (item.bo || []).map(bo => boFields.map(key => bo[key]).filter(Boolean).join(' · ')).join('\n')
    ];
  }
}

function safeCsv(value) {
  const cell = String(value ?? '');
  return '"'+(/^[\s\x00]*[=+@-]/.test(cell) ? "'"+cell : cell).replaceAll('"','""')+'"';
}

async function exportData(db,p) {
  const daily = p.action.startsWith('exportDay');
  const period = daily ? p.date : p.month;
  if (!(daily ? validDate(period) : typeof period === "string" && monthPattern.test(period))) return error('Selecione uma data ou mês.');
  if (daily && p.company !== 'ALL' && !companies.includes(p.company)) return error('Selecione a companhia para a planilha diária.');
  const csv = p.action.endsWith('Csv');
  const company = daily ? p.company : null;
  const unit = company === 'ALL' ? 'BTL' : company?.replace(/[^0-9A-Z]/gi,'').toUpperCase();
  const prefix = daily ? 'RDA_DIARIO_'+unit+'_'+period : 'RDA_MENSAL_'+period;
  const filename = prefix+(csv ? '.csv' : '.xlsx');
  const key = company === 'ALL' || company === 'EM' ? 'BTL' : company === 'PTT' ? 'PTT' : company ? company[0]+'CIA' : 'MENSAL';
  if (p.paged === true) {
    const page = await exportPage(db,p,period,daily);
    return ok({...page,period,company,filename,model:!csv && !p.cursor ? templates[key] : undefined});
  }
  const items = await exportRecords(db,p,period,daily);
  if (csv) return ok({csv:[...detailRows(items)].map(row => row.map(safeCsv).join(';')).join('\r\n'),filename});
  const data = {period,company,items,model:templates[key],filename};
  if (p.clientBuild === true) return ok(data);
  const workbook = await assembleWorkbook(data);
  return ok({base64:base64(workbook),filename});
}

async function assembleWorkbook({period,company,items,model,orderSheets}) {
  if (orderSheets) return orderWorkbook(orderSheets);
  return fillTemplate(period,company,items,model);
}

async function orderWorkbook(sheets) {
  const entries = new Map();
  const office = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const rels = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const relationship = (id,type,target) =>
    '<Relationship Id="rId'+id+'" Type="'+relationshipsNS+'/'+type+'" Target="'+target+'"/>';
  let types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
    '<Override PartName="/xl/workbook.xml" ContentType="'+office+'sheet.main+xml"/>';
  let workbook = '<workbook xmlns="'+spreadsheetNS+'" xmlns:r="'+relationshipsNS+'"><sheets>';
  let links = '<Relationships xmlns="'+rels+'">';
  for (const [index,[name,rows]] of sheets.entries()) {
    const id = index+1;
    const part = 'worksheets/sheet'+id+'.xml';
    types += '<Override PartName="/xl/'+part+'" ContentType="'+office+'worksheet+xml"/>';
    workbook += '<sheet name="'+xml(name)+'" sheetId="'+id+'" r:id="rId'+id+'"/>';
    links += relationship(id,'worksheet',part);
    entries.set('xl/'+part,await zipEntryChunks(tableWorksheet(rows.values(),index === 0 ? 80 : 20)));
  }
  entries.set('[Content_Types].xml',await zipEntry(types+'</Types>'));
  entries.set('_rels/.rels',await zipEntry('<Relationships xmlns="'+rels+'">'+
    relationship(1,'officeDocument','xl/workbook.xml')+'</Relationships>'));
  entries.set('xl/workbook.xml',await zipEntry(workbook+'</sheets></workbook>'));
  entries.set('xl/_rels/workbook.xml.rels',await zipEntry(links+'</Relationships>'));
  return writeZip(entries);
}

async function assembleCsv({items}) {
  const chunks = ['\uFEFF'];
  let lines = [];
  for (const row of detailRows(items)) {
    lines.push(row.map(safeCsv).join(';'));
    if (lines.length === 256) {
      chunks.push(lines.join('\r\n')+'\r\n');
      lines = [];
    }
  }
  if (lines.length) chunks.push(lines.join('\r\n')+'\r\n');
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

const xml = value => String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function column(index) {
  let label = '';
  for (let n=index+1;n>0;n=Math.floor((n-1)/26)) label = String.fromCharCode(65+(n-1)%26)+label;
  return label;
}
const spreadsheetNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
function* detailWorksheet(items) {
  yield* tableWorksheet(detailRows(items));
}

function* tableWorksheet(rows,firstWidth=16) {
  const headers = rows.next().value;
  const columns = headers.map((_,index) => column(index));
  yield '<worksheet xmlns="'+spreadsheetNS+'"><sheetViews><sheetView workbookViewId="0">'+
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'+
    '<cols><col min="1" max="1" width="'+firstWidth+'" customWidth="1"/><col min="2" max="'+headers.length+
    '" width="24" customWidth="1"/></cols><sheetData>';
  function render(row,line) {
    return '<row r="'+line+'">'+row.map((v,i) => cellXml(columns[i]+line,'',typeof v === 'number' ? v :
      String(v ?? '').replace(/\r/g,'').slice(0,32767))).join('')+'</row>';
  }
  let line=1;
  let batch=[render(headers,line)];
  for (const row of rows) {
    if (line >= 1048576) throw new Error('Limite de linhas de uma aba do Excel excedido.');
    batch.push(render(row,++line));
    if (batch.length === 128) {
      yield batch.join('');
      batch=[];
    }
  }
  if (batch.length) yield batch.join('');
  yield '</sheetData><autoFilter ref="A1:'+columns.at(-1)+line+'"/></worksheet>';
}
