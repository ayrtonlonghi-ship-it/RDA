import {assembleWorkbook,assembleCsv} from './workbook.js?v=d1-escala';

self.addEventListener('message', async ({data}) => {
  try {
    const workbook = await (data.format === 'csv' ? assembleCsv(data) : assembleWorkbook(data));
    self.postMessage({workbook},[workbook.buffer]);
  } catch (error) {
    const message = error.message === 'Limite de linhas de uma aba do Excel excedido.'
      ? error.message : 'O navegador não conseguiu montar o arquivo.';
    self.postMessage({error:message});
  }
});
