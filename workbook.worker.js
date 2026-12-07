import {assembleWorkbook} from './workbook.js';

self.addEventListener('message', async ({data}) => {
  try {
    const workbook = await assembleWorkbook(data);
    self.postMessage({workbook},[workbook.buffer]);
  } catch {
    self.postMessage({error:'O navegador não conseguiu montar a planilha.'});
  }
});
