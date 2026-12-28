const consecutiveMetrics = (first,last) => Array.from({length:last-first+1},(_,index) => 'r'+(first+index));
const standardOperation = ['r61','r48','r49','r51','r52','r54','r55',...consecutiveMetrics(62,65),
  ...consecutiveMetrics(38,46),...consecutiveMetrics(30,36)];
const operationWithCount = ['op_quantidade',...standardOperation];
const hazardousOperation = [...operationWithCount.slice(0,6),'r53',...operationWithCount.slice(6)];
const truckMetrics = [...hazardousOperation.slice(0,9),'r57','r58','r59',...hazardousOperation.slice(9)];
const operationSheets = [
  ['FIM DA LINHA','H',['op_quantidade','r8','r61','r48','r49','r51','r52','r54','r55',
    ...consecutiveMetrics(62,65),'r41','r33','r91','r89','r106','r107','r108','r109','r111','r112','r113','r114kg',
    ...consecutiveMetrics(93,104)]],
  ['MECS','H',operationWithCount],
  ['ODS','H',[...operationWithCount,'op_presos_alcoolemia']],
  ['CAVALO DE AÇO','H',operationWithCount],
  ['CAMINHÃO','H',truckMetrics],
  ['PRÓ-CARGA (VUC)','H',operationWithCount],
  ['PP - PRODUTOS PERIGOSOS','H',hazardousOperation],
  ['Event. Esportivos-Futebol, etc','I',standardOperation],
  ['Show','I',standardOperation],
  ['Manifestações','I',standardOperation],
  ['OS - Ordens de Serviço','I',standardOperation],
  ['DEJEM','F',[...standardOperation,'r9']],
  ['DELEGADA','F',[...standardOperation,'r9']],
  ['OPERAÇÃO DIVERSA','I',standardOperation]
];
const publicOperationIds = new Set(['r9','r48','r49','r51','r52','r54','r55','r61','r62','r63','r64','r65',
  ...consecutiveMetrics(30,46)]);
const policeBoRows = {'1ª Cia':[119,130],'2ª Cia':[132,143],'3ª Cia':[145,155],'4ª Cia':[157,168],PTT:[170,181],EM:[183,193]};
const reportOperation = item => item.operation === 'RDA' ? (/^(DEJEM|DELEGADA)\b/i.exec(item.team || '')?.[1].toUpperCase() || 'RDA') : item.operation;
const reportValue = (item,id) => item.operation === 'RDA' && item.routingVersion === 1 && !publicOperationIds.has(id) ? 0 : metricValue(item,id);
const joined = values => [...new Set(values.filter(Boolean))].join('\n').slice(0,32767);

function operationCells(operation,total,ids,items,start=2) {
  const slots = total.charCodeAt(0)-67;
  const addresses = Array.from({length:slots},(_,i) => column(start+i));
  const totalColumn = column(start+slots);
  const buckets = addresses.map(() => []);
  const byShift = operation === 'DEJEM' || operation === 'DELEGADA';
  for (const [index,item] of items.entries()) {
    const position = byShift ? schema.TURNOS.indexOf(item.shift) : index;
    if (position >= 0) buckets[Math.min(position,buckets.length-1)].push(item);
  }
  const cells = new Map();
  for (const [index,letter] of addresses.entries()) {
    const group = buckets[index];
    if (group.length) {
      cells.set(letter+'3',joined(group.map(item => [item.osNumber,item.location].filter(Boolean).join(' · '))));
      cells.set(letter+'4',joined(group.map(item => item.area)));
      cells.set(letter+'5',joined(group.map(item => [item.startTime,item.endTime].filter(Boolean).join('–') || item.shift)));
    }
    for (const [offset,id] of ids.entries()) {
      const row = offset+6;
      const value = round(group.reduce((sum,item) => sum+reportValue(item,id),0));
      if (Object.hasOwn(metricTotals,id)) {
        const inputs = metricTotals[id].map(part => ids.indexOf(part)+6).filter(line => line >= 6);
        if (inputs.length) cells.set(letter+row,{value,formula:'SUM('+inputs.map(line => letter+line).join(',')+')',retainFormula:operation !== 'CAMINHÃO'});
      } else cells.set(letter+row,value);
    }
  }
  for (const [offset,id] of ids.entries()) {
    const row = offset+6;
    const value = round(items.reduce((sum,item) => sum+reportValue(item,id),0));
    cells.set(totalColumn+row,{value,formula:'SUM('+addresses[0]+row+':'+addresses.at(-1)+row+')',retainFormula:operation !== 'CAMINHÃO'});
  }
  return cells;
}

function battalionOperationCells(operation,total,ids,groups) {
  const width = total.charCodeAt(0)-66;
  const cells = new Map(groups.flatMap((group,index) => [...operationCells(operation,total,ids,group,2+index*width)]));
  const grandTotal = column(2+groups.length*width);
  for (const [index,id] of ids.entries()) {
    const row = index+6;
    const totals = groups.map((_,unit) => column(1+(unit+1)*width)+row);
    const value = round(groups.flat().reduce((sum,item) => sum+reportValue(item,id),0));
    cells.set(grandTotal+row,{value,formula:'SUM('+totals.join(',')+')'});
  }
  return cells;
}

function policeReportText(record) {
  return [record.nature,record.vehicle,record.ticket,record.station,record.bopc]
    .filter(Boolean).map(part => part.replace(/\s+/g,' ').trim()).filter(Boolean).join(' · ');
}

function policeReportLines(company,items) {
  const [first,last] = policeBoRows[company];
  const occurrences = items.flatMap(item => (item.bo || []).map(policeReportText)).filter(Boolean);
  const rows = new Map();
  const perRow = Math.max(1,Math.ceil(occurrences.length/(last-first+1)));
  let offset = 0;
  for (let row=first; row<=last && offset<occurrences.length; row++) {
    const entries = [];
    let lines = 0;
    for (let count=0; count<perRow && offset<occurrences.length; count++) {
      const text = occurrences[offset];
      const needed = Math.ceil(text.length/150);
      if (lines+needed > 24) break;
      entries.push(text);
      lines += needed;
      offset++;
    }
    if (row === last && offset < occurrences.length) {
      entries.push('Lista completa na aba BO e BOPM.');
      lines++;
    }
    if (entries.length) rows.set(row,{text:entries.join('\n'),lines});
  }
  return {rows,overflow:offset < occurrences.length};
}

function patchPoliceReports(source,rows,cells,wrapStyle) {
  for (const [row,{text}] of rows) cells.set('B'+row,text);
  return patchCells(source,cells).replace(/<row r="(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g,(original,r,attrs,content='') => {
    const entry = rows.get(Number(r));
    if (!entry) return original;
    const styled = content.replace(new RegExp('<c r="B'+r+'"([^>]*)>'),(_,cellAttrs) => {
      const style = /\ss="(\d+)"/.exec(cellAttrs)?.[1] ?? '0';
      return '<c r="B'+r+'"'+cellAttrs.replace(/\ss="[^"]*"/,'')+' s="'+wrapStyle(style)+'">';
    });
    const height = Math.max(Number(/\sht="([^"]+)"/.exec(attrs)?.[1]) || 0,entry.lines*15+6);
    return '<row r="'+r+'"'+attrs.replace(/\s(?:ht|customHeight)="[^"]*"/g,'')+
      ' ht="'+height+'" customHeight="1">'+styled+'</row>';
  });
}
