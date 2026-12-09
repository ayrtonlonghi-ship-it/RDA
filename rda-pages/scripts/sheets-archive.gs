const RDA_TIME_ZONE = 'America/Sao_Paulo';
const RDA_DAILY = 'copiaDiaria';
const RDA_RETRY = 'continuarCopia';

function instalarCopia() {
  const props = PropertiesService.getScriptProperties();
  consultarRda_('/months');
  if (!props.getProperty('RDA_FOLDER')) {
    props.setProperty('RDA_FOLDER', DriveApp.createFolder('RDA — Cópias mensais').getId());
  }
  agendarCopiaDiaria_();
  executarCopia_();
}

function copiaDiaria() {
  agendarCopiaDiaria_();
  PropertiesService.getScriptProperties().deleteProperty('RDA_FAILURES');
  executarCopia_();
}

function continuarCopia() {
  executarCopia_();
}

function agendarCopiaDiaria_() {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 3600000);
  const target = date => Utilities.parseDate(
    Utilities.formatDate(date, RDA_TIME_ZONE, 'yyyy-MM-dd') + ' 21:00',
    RDA_TIME_ZONE, 'yyyy-MM-dd HH:mm');
  const todayAtNine = target(now);
  const next = todayAtNine.getTime() - now.getTime() > 60000 ? todayAtNine : target(tomorrow);
  const old = ScriptApp.getProjectTriggers().filter(trigger => trigger.getHandlerFunction() === RDA_DAILY);
  ScriptApp.newTrigger(RDA_DAILY).timeBased().at(next).create();
  old.forEach(trigger => ScriptApp.deleteTrigger(trigger));
}

function consultarRda_(path, query = {}, method = 'get') {
  const props = PropertiesService.getScriptProperties();
  const endpoint = props.getProperty('RDA_ENDPOINT');
  const secret = props.getProperty('RDA_ARCHIVE_KEY');
  if (!/^https:\/\/rda-arquivo\.[a-z0-9-]+\.workers\.dev$/.test(endpoint || '') || !/^[a-f0-9]{64}$/.test(secret || '')) {
    throw new Error('Configure o endereço e a chave da cópia do RDA.');
  }
  const params = Object.entries(query).map(([key, value]) => key + '=' + encodeURIComponent(value)).join('&');
  const result = UrlFetchApp.fetch(endpoint + path + (params ? '?' + params : ''), {
    method,
    headers: {Authorization: 'Bearer ' + secret},
    followRedirects: false,
    muteHttpExceptions: true
  });
  if (result.getResponseCode() === 409) return null;
  if (result.getResponseCode() !== 200) throw new Error('Consulta ao RDA falhou (HTTP ' + result.getResponseCode() + ').');
  return JSON.parse(result.getContentText());
}

function abrirArquivo_(props, month) {
  const folder = DriveApp.getFolderById(props.getProperty('RDA_FOLDER'));
  const name = 'RDA_MENSAL_' + month;
  const files = folder.getFilesByName(name);
  if (files.hasNext()) return SpreadsheetApp.openById(files.next().getId());
  const book = SpreadsheetApp.create(name);
  DriveApp.getFileById(book.getId()).moveTo(folder);
  book.getSheets()[0].setName('Lançamentos');
  return book;
}

function textoLiteral_(value) {
  return typeof value === 'string' && value !== '' ? "'" + value : value;
}

function prepararAba_(book, revision, width) {
  const pending = book.getSheetByName('_Copia');
  if (pending) book.deleteSheet(pending);
  const sheet = book.insertSheet('_Copia');
  sheet.addDeveloperMetadata('RDA_REVISAO', String(revision));
  sheet.setFrozenRows(1);
  if (sheet.getMaxColumns() < width) sheet.insertColumnsAfter(sheet.getMaxColumns(),width-sheet.getMaxColumns());
  if (sheet.getMaxColumns() > width) sheet.deleteColumns(width+1,sheet.getMaxColumns()-width);
  sheet.hideSheet();
  return sheet;
}

function executarCopia_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  const props = PropertiesService.getScriptProperties();
  const deadline = Date.now() + 225000;
  try {
    const retry = ScriptApp.getProjectTriggers().filter(trigger => trigger.getHandlerFunction() === RDA_RETRY);
    const failures = Number(props.getProperty('RDA_FAILURES') || 0);
    if (failures < 3) ScriptApp.newTrigger(RDA_RETRY).timeBased().after(8 * 60000).create();
    retry.forEach(trigger => ScriptApp.deleteTrigger(trigger));
    const months = consultarRda_('/months');
    for (const {month, revision} of months) {
      if (props.getProperty('revision:' + month) === String(revision)) continue;
      const book = abrirArquivo_(props, month);
      const stateKey = 'pending:' + month;
      let state = JSON.parse(props.getProperty(stateKey) || 'null');
      let sheet = book.getSheetByName('_Copia');
      const version = book.getSheetByName('Lançamentos')?.getDeveloperMetadata()
        .find(entry => entry.getKey() === 'RDA_REVISAO')?.getValue();
      if (version === String(revision)) {
        const previous = book.getSheetByName('_Anterior');
        if (previous) book.deleteSheet(previous);
        props.setProperty('revision:' + month, String(revision));
        if (state?.token) consultarRda_('/finish', {token:state.token}, 'post');
        props.deleteProperty(stateKey);
        continue;
      }
      if (!state?.token) {
        const snapshot = consultarRda_('/snapshot', {month}, 'post');
        state = {token:snapshot.token, revision:snapshot.revision, row:2, cursor:null};
        props.setProperty(stateKey, JSON.stringify(state));
      }
      if (state.cursor && !sheet) {
        state.cursor = null;
        state.row = 2;
      }
      for (;;) {
        const query = {token:state.token};
        if (state.cursor) Object.assign(query, state.cursor);
        const page = consultarRda_('/rows', query);
        if (!page) {
          props.deleteProperty(stateKey);
          return;
        }
        if (!state.cursor) {
          if (!book.getSheetByName('Lançamentos') && book.getSheetByName('_Anterior')) {
            book.getSheetByName('_Anterior').setName('Lançamentos');
          }
          sheet = prepararAba_(book, state.revision, page.headers.length);
          sheet.getRange(1,1,1,page.headers.length).setValues([page.headers]).setFontWeight('bold');
          state.headers = page.headers;
        }
        if (JSON.stringify(page.headers) !== JSON.stringify(state.headers)) {
          throw new Error('O cabeçalho da exportação mudou durante a cópia.');
        }
        if (page.rows.length) {
          const missing = state.row + page.rows.length - 1 - sheet.getMaxRows();
          if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(),missing);
          sheet.getRange(state.row,1,page.rows.length,state.headers.length)
            .setValues(page.rows.map(row => row.map(textoLiteral_)));
        }
        SpreadsheetApp.flush();
        if (!page.next) {
          const current = book.getSheetByName('Lançamentos');
          const previous = book.getSheetByName('_Anterior');
          if (current && previous) book.deleteSheet(previous);
          if (current) current.setName('_Anterior');
          sheet.showSheet().setName('Lançamentos');
          const old = book.getSheetByName('_Anterior');
          if (old) book.deleteSheet(old);
          SpreadsheetApp.flush();
          consultarRda_('/finish', {token:state.token}, 'post');
          props.setProperty('revision:' + month,String(state.revision));
          props.deleteProperty(stateKey);
          if (state.revision !== revision) return;
          break;
        }
        state.row += page.rows.length;
        state.cursor = page.next;
        props.setProperty(stateKey, JSON.stringify(state));
        if (Date.now() > deadline) {
          props.deleteProperty('RDA_FAILURES');
          return;
        }
      }
      if (Date.now() > deadline) return;
    }
    props.deleteProperty('RDA_FAILURES');
    props.setProperty('RDA_LAST_SUCCESS',new Date().toISOString());
    ScriptApp.getProjectTriggers().filter(trigger => trigger.getHandlerFunction() === RDA_RETRY)
      .forEach(trigger => ScriptApp.deleteTrigger(trigger));
  } catch (error) {
    props.setProperty('RDA_FAILURES',String(Number(props.getProperty('RDA_FAILURES') || 0) + 1));
    throw error;
  } finally {
    lock.releaseLock();
  }
}
