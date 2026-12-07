const consecutiveMetrics = (first,last) => Array.from({length:last-first+1},(_,index) => 'r'+(first+index));
const standardOperation = ['r61','r48','r49','r51','r52','r54','r55',...consecutiveMetrics(62,65),
  ...consecutiveMetrics(38,46),...consecutiveMetrics(30,36)];
const operationWithCount = ['op_quantidade',...standardOperation];
const hazardousOperation = [...operationWithCount.slice(0,6),'r53',...operationWithCount.slice(6)];
const operationSheets = [
  ['FIM DA LINHA','H',['op_quantidade','r8','r61','r48','r49','r51','r52','r54','r55',
    ...consecutiveMetrics(62,65),'r41','r33','r91','r89','r106','r107','r108','r109','r111','r112','r113','r114kg',
    ...consecutiveMetrics(93,104)]],
  ['MECS','H',operationWithCount],
  ['ODS','H',[...operationWithCount,'op_presos_alcoolemia']],
  ['CAVALO DE AÇO','H',operationWithCount],
  ['CAMINHÃO','H',hazardousOperation],
  ['PRÓ-CARGA (VUC)','H',operationWithCount],
  ['PP - PRODUTOS PERIGOSOS','H',hazardousOperation],
  ['Event. Esportivos-Futebol, etc','I',standardOperation],
  ['Show','I',standardOperation],
  ['Manifestações','I',standardOperation],
  ['OS - Ordens de Serviço','I',standardOperation],
  ['DEJEM','F',standardOperation],
  ['DELEGADA','F',standardOperation],
  ['OPERAÇÃO DIVERSA','I',standardOperation]
];
const publicOperationIds = new Set(['r48','r49','r51','r52','r54','r55','r61','r62','r63','r64','r65',
  ...consecutiveMetrics(30,46)]);
const policeBoRows = {'1ª Cia':[119,130],'2ª Cia':[132,143],'3ª Cia':[145,155],'4ª Cia':[157,168],PTT:[170,181]};
const reportOperation = item => item.operation === 'RDA' ? (/^(DEJEM|DELEGADA)\b/i.exec(item.team || '')?.[1].toUpperCase() || 'RDA') : item.operation;
const reportValue = (item,id) => item.operation === 'RDA' && item.routingVersion === 1 && !publicOperationIds.has(id) ? 0 : metricValue(item,id);
const joined = values => [...new Set(values.filter(Boolean))].join('\n').slice(0,32767);

function operationCells(operation,total,ids,items) {
  const addresses = Array.from({length:total.charCodeAt(0)-67},(_,i) => String.fromCharCode(67+i));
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
        if (inputs.length) cells.set(letter+row,{value,formula:'SUM('+inputs.map(line => letter+line).join(',')+')',retainFormula:true});
      } else cells.set(letter+row,value);
    }
  }
  for (const [offset,id] of ids.entries()) {
    const row = offset+6;
    const value = round(items.reduce((sum,item) => sum+reportValue(item,id),0));
    cells.set(total+row,{value,formula:'SUM(C'+row+':'+addresses.at(-1)+row+')',retainFormula:true});
  }
  return cells;
}

function addPoliceReports(cells,company,items) {
  const [first,last] = policeBoRows[company];
  const occurrences = items.flatMap(item => item.bo || []);
  for (const [index,record] of occurrences.slice(0,last-first+1).entries()) {
    const row = first+index;
    cells.set('B'+row,record.nature || '');
    cells.set('C'+row,record.vehicle || '');
    cells.set('D'+row,record.ticket || '');
    cells.set('E'+row,joined([record.station,record.bopc]));
  }
  if (occurrences.length > last-first+1) {
    cells.set('E'+last,joined([cells.get('E'+last),'Registros adicionais na aba Lançamentos.']));
  }
}
