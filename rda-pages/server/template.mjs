const decoder = new TextDecoder();
const relationshipsNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const monthlyColumns = ['C','D','E','F','G','H'];
const reportUnits = companies;
const reportRows = metricIds.filter(id => /^r\d+$/.test(id) || id === 'r114kg')
  .map(id => [Number.parseInt(id.slice(1),10),id]);
reportRows.push([117,'r114un']);
const round = value => Math.round(value*1e6)/1e6;

function aggregate(records) {
  const values = new Map();
  for (const item of records) {
    for (const [row,id] of reportRows) {
      const value = metricValue(item,id) + (id === 'r7' && item.operation !== 'RDA' ? metricValue(item,'op_quantidade') : 0);
      values.set(row,(values.get(row) || 0) + value);
    }
  }
  return values;
}

function reportCells(date, columns, daily, monthlyTotal=false) {
  const cells = new Map([
    ['B1',monthlyTotal ? 'PERÍODO: '+date.split('-').reverse().join('/') : date ? 'DATA: '+date.split('-').reverse().join('/') : 'DATA: --/--/----'],
    ['B114','Quantidade de outros entorpecentes (kg)'],
    ['B117','Quantidade de outros entorpecentes (unidades)']
  ]);
  const first = 'C', last = daily ? 'D' : 'H', total = daily ? 'E' : 'I';
  for (const [row] of reportRows) {
    let sum = 0;
    for (const [index,values] of columns.entries()) {
      const col = daily ? ['C','D'][index] : monthlyColumns[index];
      const value = round(values.get(row) || 0);
      sum += value;
      cells.set(col+row,monthlyTotal ? {value,formula:"SUM('01:31'!"+col+row+')'} : daily && index === 1 ? dailyOperationCell(row,value) : value);
    }
    cells.set(total+row,{value:round(sum),formula:'SUM('+first+row+':'+last+row+')'});
  }
  return cells;
}

// Cada unidade tem três colunas no RDA e um bloco de largura própria em cada operação.
function dailyOperationCell(row,value,unit=0) {
  if (row === 9) {
    const shiftTotal = column(5+4*unit)+'33';
    return {value,formula:'SUM(DEJEM!'+shiftTotal+',DELEGADA!'+shiftTotal+')'};
  }
  const id = row === 7 ? 'op_quantidade' : 'r'+row;
  if (!truckMetrics.includes(id)) return value;
  const reportColumn = column(3+3*unit);
  if (metricTotals[id]) {
    const parts = metricTotals[id].map(part => reportColumn+part.slice(1));
    return {value,formula:'SUM('+parts.join(',')+')'};
  }
  const references = [];
  for (const [operation,total,ids] of operationSheets) {
    const offset = ids.indexOf(id);
    if (offset < 0) continue;
    const width = total.charCodeAt(0)-66;
    const sheet = operation === 'OPERAÇÃO DIVERSA' ? 'OPERAÇÃO DIVERSAS' : operation;
    references.push("'"+sheet+"'!"+column(1+(unit+1)*width)+(6+offset));
  }
  return {value,formula:references.join('+')};
}

// Os registros antigos de serviço extra guardavam a visibilidade junto com o RDA.
function routeVisibility(item) {
  if (item.operation !== 'RDA' || item.routingVersion === 1 || !item.values?.r9 ||
      reportOperation(item) === 'RDA') return [item];
  const {r9,...values} = item.values;
  return [{...item,values},{company:item.company,shift:item.shift,operation:reportOperation(item),values:{r9}}];
}

function dailyTotals(items) {
  const rda = [];
  const operations = [];
  for (const item of items) {
    if (item.operation !== 'RDA') {
      operations.push(item);
    } else if (item.routingVersion === 1 && reportOperation(item) !== 'RDA') {
      const values = Object.entries(item.values || {});
      rda.push({...item,values:Object.fromEntries(values.filter(([id]) => !publicOperationIds.has(id)))});
      operations.push({...item,values:Object.fromEntries(values.filter(([id]) => publicOperationIds.has(id)))});
    } else rda.push(item);
  }
  return [aggregate(rda),aggregate(operations)];
}

function battalionReportCells(period,groups) {
  const cells = new Map([
    ['B1','DATA: '+period.split('-').reverse().join('/')],
    ['B114','Quantidade de outros entorpecentes (kg)'],
    ['B117','Quantidade de outros entorpecentes (unidades)']
  ]);
  const units = groups.map(dailyTotals);
  for (const [row] of reportRows) {
    const inputs = [[],[]];
    const sums = [0,0];
    for (const [index,maps] of units.entries()) {
      const addresses = maps.map((values,part) => {
        const address = column(2+3*index+part)+row;
        const value = round(values.get(row) || 0);
        sums[part] += value;
        inputs[part].push(address);
        cells.set(address,part === 1 ? dailyOperationCell(row,value,index) : value);
        return address;
      });
      cells.set(column(4+3*index)+row,{value:round(maps.reduce((sum,values)=>sum+(values.get(row) || 0),0)),
        formula:'SUM('+addresses.join(':')+')'});
    }
    for (const [part,addresses] of inputs.entries()) {
      cells.set(column(20+part)+row,{value:round(sums[part]),formula:'SUM('+addresses.join(',')+')'});
    }
    cells.set('W'+row,{value:round(sums[0]+sums[1]),formula:'SUM(U'+row+':V'+row+')'});
  }
  return cells;
}

function patchCells(source,cells) {
  const pending = new Map(cells);
  let updated = source.replace(/<c r="([A-Z]+[0-9]+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,(original,address,attrs) => {
    if (!pending.has(address)) return original;
    const value = pending.get(address);
    pending.delete(address);
    const formula = value?.retainFormula && /<f>([\s\S]*?)<\/f>/.exec(original)?.[1];
    if (formula && !formula.includes('#REF!')) {
      return '<c r="'+address+'"'+attrs.replace(/\s+t="[^"]*"/g,'')+'><f>'+formula+'</f><v>'+value.value+'</v></c>';
    }
    return cellXml(address,attrs,value);
  });
  for (const [address,value] of pending) {
    const row = /\d+$/.exec(address)[0];
    const end = new RegExp('<row r="'+row+'"([^>]*?)(?:/>|>([\\s\\S]*?)</row>)');
    if (!end.test(updated)) throw new Error('Linha ausente no modelo: '+row);
    updated = updated.replace(end,(_all,attrs,content='') => {
      const col = address.slice(0,-row.length);
      const next = Array.from(content.matchAll(/<c r="([A-Z]+)\d+"/g))
        .find(match => match[1].length > col.length || (match[1].length === col.length && match[1] > col));
      const index = next?.index ?? content.length;
      return '<row r="'+row+'"'+attrs+'>'+content.slice(0,index)+cellXml(address,'',value)+content.slice(index)+'</row>';
    });
  }
  return updated;
}

function cellXml(address,attrs,value) {
  const start = '<c r="'+address+'"'+attrs.replace(/\s+t="[^"]*"/g,'');
  if (typeof value === 'string') return start+' t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>';
  if (typeof value === 'number') return start+'><v>'+value+'</v></c>';
  return start+'><f>'+xml(value.formula)+'</f><v>'+value.value+'</v></c>';
}

async function fillTemplate(period,company,items,model) {
  const entries = readZip(fromBase64(model));
  const update = async (name,fn) => {
    const entry = entries.get(name);
    const source = decoder.decode(entry.method === 0 ? entry.data : await transfer(entry.data,new DecompressionStream('deflate-raw')));
    entries.set(name,await zipEntry(fn(source)));
  };
  const sheetName = i => 'xl/worksheets/sheet'+i+'.xml';
  let formats;
  const wrappedStyles = new Map();
  let policeOverflow = false;
  const styleBlock = /(<cellXfs\b[^>]*\bcount=")(\d+)("[^>]*>)([\s\S]*?)(<\/cellXfs>)/;
  if (items.some(item => item.bo?.length)) {
    const entry = entries.get('xl/styles.xml');
    const css = decoder.decode(entry.method === 0 ? entry.data : await transfer(entry.data,new DecompressionStream('deflate-raw')));
    formats = [...css.match(styleBlock)[4].matchAll(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)].map(match => match[0]);
  }
  const wrapStyle = original => {
    if (!wrappedStyles.has(original)) wrappedStyles.set(original,formats.length+wrappedStyles.size);
    return wrappedStyles.get(original);
  };
  if (company) {
    const battalion = company === 'ALL' || company === 'EM';
    const routed = items.flatMap(routeVisibility);
    const groups = battalion ? reportUnits.map(unit => routed.filter(item => item.company === unit)) : [routed];
    const sections = battalion ? reportUnits.map((unit,i) => policeReportLines(unit,groups[i])) : [policeReportLines(company,items)];
    const report = battalion ? battalionReportCells(period,groups) : reportCells(period,dailyTotals(routed),true);
    const bo = new Map(sections.flatMap(section => [...section.rows]));
    policeOverflow = sections.some(section => section.overflow);
    await update(sheetName(1),source => bo.size ? patchPoliceReports(source,bo,report,wrapStyle) : patchCells(source,report));
    for (const [index,[operation,total,ids]] of operationSheets.entries()) {
      const selected = routed.filter(item => reportOperation(item) === operation &&
        (item.operation !== 'RDA' || item.routingVersion === 1));
      if (selected.length) {
        const cells = battalion ? battalionOperationCells(operation,total,ids,reportUnits.map(unit =>
          selected.filter(item => item.company === unit))) : operationCells(operation,total,ids,selected);
        cells.set('B1','DATA: '+period.split('-').reverse().join('/'));
        await update(sheetName(index+2),source => patchCells(source,cells));
      }
    }
  } else {
    const [year,month] = period.split('-').map(Number);
    const days = new Date(Date.UTC(year,month,0)).getUTCDate();
    const index = new Map();
    for (const item of items) {
      if (!reportUnits.includes(item.company)) throw new Error('Companhia sem coluna no modelo mensal: '+item.company);
      const group = index.get(item.date+'|'+item.company) || [];
      group.push(item);
      index.set(item.date+'|'+item.company,group);
    }
    for (let day=1;day<=31;day++) {
      const date = period+'-'+String(day).padStart(2,'0');
      const groups = reportUnits.map(unit => index.get(date+'|'+unit) || []);
      const totals = groups.map(aggregate);
      const report = reportCells(day <= days ? date : null,totals,false);
      const sections = reportUnits.map((unit,i) => policeReportLines(unit,groups[i]));
      const bo = new Map(sections.flatMap(section => [...section.rows]));
      policeOverflow ||= sections.some(section => section.overflow);
      await update(sheetName(day+1),source => bo.size ? patchPoliceReports(source,bo,report,wrapStyle) : patchCells(source,report));
    }
    const totals = reportUnits.map(unit => aggregate(items.filter(item => item.company === unit)));
    await update(sheetName(33),source => patchCells(source,reportCells(period,totals,false,true)));
  }
  if (wrappedStyles.size) {
    const withWrap = original => {
      const xf = formats[original];
      const start = xf.replace(/<xf\b([^>]*?)(\/?)>/,(_tag,attrs,selfClosing) =>
        '<xf'+attrs.replace(/\sapplyAlignment="[^"]*"/,'')+' applyAlignment="1">'+
        (selfClosing ? '<alignment wrapText="1"/></xf>' : ''));
      if (selfClosingFormat(xf)) return start;
      if (/<alignment\b/.test(start)) {
        return start.replace(/<alignment\b([^>]*?)(\/?)>/,(_tag,attrs,slash) =>
          '<alignment'+attrs.replace(/\swrapText="[^"]*"/,'')+' wrapText="1"'+slash+'>');
      }
      return start.replace(/<extLst\b|<\/xf>/,match => '<alignment wrapText="1"/>'+match);
    };
    await update('xl/styles.xml',source => source.replace(styleBlock,(_all,start,count,open,styles,close) =>
      start+(Number(count)+wrappedStyles.size)+open+styles+[...wrappedStyles.keys()].map(withWrap).join('')+close));
  }
  async function addSheet(name,id,relation,chunks) {
    const part = sheetName(id);
    await update('xl/workbook.xml',source => {
      const nextId = 1+Math.max(...[...source.matchAll(/\bsheetId="(\d+)"/g)].map(match => Number(match[1])));
      return source.replace('</sheets>','<sheet name="'+name+'" sheetId="'+nextId+'" r:id="'+relation+'"/></sheets>');
    });
    await update('xl/_rels/workbook.xml.rels',source => source.replace('</Relationships>',
      '<Relationship Id="'+relation+'" Type="'+relationshipsNS+'/worksheet" Target="worksheets/sheet'+id+'.xml"/></Relationships>'));
    await update('[Content_Types].xml',source => source.replace('</Types>',
      '<Override PartName="/'+part+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'));
    entries.set(part,await zipEntryChunks(chunks));
  }
  const id = company ? 25 : 43;
  if (policeOverflow) await addSheet('BO e BOPM',id+1,'rIdOcorrenciasRDA',policeReportWorksheet(items));
  await addSheet('Lançamentos',id,'rIdLancamentosRDA',detailWorksheet(items));
  return writeZip(entries);
}

const selfClosingFormat = xf => /^<xf\b[^>]*\/>$/.test(xf);

function* policeReportWorksheet(items) {
  const header = ['Companhia','Data','BO e BOPM'];
  const render = (row,n) => '<row r="'+n+'">'+row.map((value,i) => cellXml(column(i)+n,'',value)).join('')+'</row>';
  yield '<worksheet xmlns="'+spreadsheetNS+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'+
    '<cols><col min="1" max="2" width="16" customWidth="1"/><col min="3" max="3" width="120" customWidth="1"/></cols><sheetData>'+render(header,1);
  let line = 1;
  let batch = [];
  const ordered = [...items].sort((a,b) => String(a.company ?? '').localeCompare(String(b.company ?? ''),'pt-BR') ||
    String(a.date ?? '').localeCompare(String(b.date ?? '')));
  for (const item of ordered) {
    for (const record of item.bo || []) {
      const text = policeReportText(record);
      if (text) batch.push(render([item.company ?? '',item.date ?? '',text],++line));
      if (batch.length >= 128) {
        yield batch.join('');
        batch = [];
      }
    }
  }
  if (batch.length) yield batch.join('');
  yield '</sheetData><autoFilter ref="A1:C'+line+'"/></worksheet>';
}

async function transfer(data,transform) {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(transform)).arrayBuffer());
}
const crcTable = Uint32Array.from({length:256},(_,i) => {
  for (let j=0;j<8;j++) i = (i >>> 1) ^ ((i & 1) ? 0xedb88320 : 0);
  return i;
});
function zipEntry(xmlText) {
  return zipEntryChunks([xmlText]);
}

async function zipEntryChunks(chunks) {
  let crc = 0xffffffff;
  let size = 0;
  const iterator = chunks[Symbol.iterator]();
  const source = new ReadableStream({
    pull(controller) {
      const {value,done} = iterator.next();
      if (done) {
        controller.close();
        return;
      }
      const bytes = encoder.encode(value);
      size += bytes.length;
      for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
      controller.enqueue(bytes);
    }
  });
  const data = new Uint8Array(await new Response(source.pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  return {data,size,method:8,crc:(crc^0xffffffff)>>>0};
}
function readZip(bytes) {
  const data = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let end = bytes.length-22;
  while (end >= Math.max(0,bytes.length-65557) && data.getUint32(end,true) !== 0x06054b50) end--;
  if (end < Math.max(0,bytes.length-65557)) throw new Error('Modelo Excel inválido.');
  let offset = data.getUint32(end+16,true);
  const entries = new Map();
  for (let i=0;i<data.getUint16(end+10,true);i++) {
    if (data.getUint32(offset,true) !== 0x02014b50) throw new Error('Índice do modelo inválido.');
    const length=data.getUint16(offset+28,true), local=data.getUint32(offset+42,true);
    const start=local+30+data.getUint16(local+26,true)+data.getUint16(local+28,true);
    const path=decoder.decode(bytes.subarray(offset+46,offset+46+length));
    entries.set(path,{
      data:bytes.subarray(start,start+data.getUint32(offset+20,true)),size:data.getUint32(offset+24,true),
      method:data.getUint16(offset+10,true),crc:data.getUint32(offset+16,true)
    });
    offset += 46+length+data.getUint16(offset+30,true)+data.getUint16(offset+32,true);
  }
  return entries;
}
function writeZip(entries) {
  const local = [], central = [];
  let position = 0, directorySize = 0;
  for (const [path,{data,size,method,crc}] of entries) {
    const name = encoder.encode(path);
    const file = new Uint8Array(30+name.length);
    const directory = new Uint8Array(46+name.length);
    const a = new DataView(file.buffer), b = new DataView(directory.buffer);
    a.setUint32(0,0x04034b50,true); a.setUint16(4,20,true); a.setUint16(6,0x0800,true); a.setUint16(8,method,true);
    a.setUint32(14,crc,true); a.setUint32(18,data.length,true); a.setUint32(22,size,true);
    a.setUint16(26,name.length,true); file.set(name,30);
    b.setUint32(0,0x02014b50,true); b.setUint16(4,20,true); b.setUint16(6,20,true); b.setUint16(8,0x0800,true); b.setUint16(10,method,true);
    b.setUint32(16,crc,true); b.setUint32(20,data.length,true); b.setUint32(24,size,true);
    b.setUint16(28,name.length,true); b.setUint32(42,position,true); directory.set(name,46);
    local.push(file,data); central.push(directory);
    position += file.length+data.length; directorySize += directory.length;
  }
  const end = new Uint8Array(22), e = new DataView(end.buffer), output = new Uint8Array(position+directorySize+end.length);
  e.setUint32(0,0x06054b50,true); e.setUint16(8,central.length,true); e.setUint16(10,central.length,true);
  e.setUint32(12,directorySize,true); e.setUint32(16,position,true);
  let cursor = 0;
  for (const chunk of [...local,...central,end]) { output.set(chunk,cursor); cursor += chunk.length; }
  return output;
}
