const decoder = new TextDecoder();
const relationshipsNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const monthlyColumns = ['C','D','E','F','G','H'];
const monthlyUnits = [...companies,'EM'];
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
  if (!daily) cells.set('G1','PTT');
  const first = 'C', last = daily ? 'D' : 'H', total = daily ? 'E' : 'I';
  for (const [row] of reportRows) {
    let sum = 0;
    for (const [index,values] of columns.entries()) {
      const col = daily ? ['C','D'][index] : monthlyColumns[index];
      const value = round(values.get(row) || 0);
      sum += value;
      cells.set(col+row,monthlyTotal ? {value,formula:"SUM('01:31'!"+col+row+')'} : value);
    }
    cells.set(total+row,{value:round(sum),formula:'SUM('+first+row+':'+last+row+')'});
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
    const end = new RegExp('(<row r="'+row+'"[^>]*>)([\\s\\S]*?)(</row>)');
    if (!end.test(updated)) throw new Error('Linha ausente no modelo: '+row);
    updated = updated.replace(end,(_all,start,content,close) => {
      const col = address.slice(0,-row.length);
      const next = Array.from(content.matchAll(/<c r="([A-Z]+)\d+"/g))
        .find(match => match[1].length > col.length || (match[1].length === col.length && match[1] > col));
      const index = next?.index ?? content.length;
      return start+content.slice(0,index)+cellXml(address,'',value)+content.slice(index)+close;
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
  if (company) {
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
    const report = reportCells(period,[aggregate(rda),aggregate(operations)],true);
    addPoliceReports(report,company,items);
    await update(sheetName(1),source => patchCells(source,report));
    for (const [index,[operation,total,ids]] of operationSheets.entries()) {
      const selected = items.filter(item => reportOperation(item) === operation &&
        (item.operation !== 'RDA' || item.routingVersion === 1));
      if (selected.length) await update(sheetName(index+2),source => patchCells(source,operationCells(operation,total,ids,selected)));
    }
  } else {
    const [year,month] = period.split('-').map(Number);
    const days = new Date(Date.UTC(year,month,0)).getUTCDate();
    const index = new Map();
    for (const item of items) {
      if (!monthlyUnits.includes(item.company)) throw new Error('Companhia sem coluna no modelo mensal: '+item.company);
      const group = index.get(item.date+'|'+item.company) || [];
      group.push(item);
      index.set(item.date+'|'+item.company,group);
    }
    for (let day=1;day<=31;day++) {
      const date = period+'-'+String(day).padStart(2,'0');
      const totals = monthlyUnits.map(unit => aggregate(index.get(date+'|'+unit) || []));
      await update(sheetName(day+1),source => patchCells(source,reportCells(day <= days ? date : null,totals,false)));
    }
    const totals = monthlyUnits.map(unit => aggregate(items.filter(item => item.company === unit)));
    await update(sheetName(33),source => patchCells(source,reportCells(period,totals,false,true)));
  }
  const id = company ? 25 : 43;
  const part = sheetName(id);
  const relation = 'rIdLancamentosRDA';
  await update('xl/workbook.xml',source => source.replace('</sheets>',
    '<sheet name="Lançamentos" sheetId="'+id+'" r:id="'+relation+'"/></sheets>'));
  await update('xl/_rels/workbook.xml.rels',source => source.replace('</Relationships>',
    '<Relationship Id="'+relation+'" Type="'+relationshipsNS+'/worksheet" Target="worksheets/sheet'+id+'.xml"/></Relationships>'));
  await update('[Content_Types].xml',source => source.replace('</Types>',
    '<Override PartName="/'+part+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'));
  entries.set(part,await zipEntryChunks(detailWorksheet(items)));
  return writeZip(entries);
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
