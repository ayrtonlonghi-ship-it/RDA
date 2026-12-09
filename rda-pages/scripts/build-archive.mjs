import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';

const schema = readFileSync('web/schema.js', 'utf8');
const format = readFileSync('server/export.mjs', 'utf8').split('async function exportData(')[0];
const endpoint = readFileSync('server/sheets-archive.mjs', 'utf8');
mkdirSync('dist', {recursive:true});
writeFileSync('dist/sheets-archive.mjs',
  'const window = {};\n'+schema+
  '\nconst {METRICS:metrics,TOTAIS:metricTotals} = window.RDA_SCHEMA;\n'+format+'\n'+endpoint);
