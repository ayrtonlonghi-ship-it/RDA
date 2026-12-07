import {mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const context = {window:{}};
runInNewContext(readFileSync('web/schema.js','utf8'),context);
const {METRICS,TOTAIS,COMPANHIAS} = context.window.RDA_SCHEMA;
const mime = {html:'text/html; charset=utf-8', css:'text/css; charset=utf-8', js:'text/javascript; charset=utf-8', webp:'image/webp'};
const assets = {};
for (const name of readdirSync('web', {recursive:true})) {
  const type = mime[name.split('.').at(-1)];
  if (type) assets['/'+name] = [type, readFileSync('web/'+name).toString('base64')];
}
const templates = Object.fromEntries(readdirSync('templates').map(name => [
  name.slice('RDA_MODELO_'.length,-'.xlsx'.length),readFileSync('templates/'+name).toString('base64')
]));
assets['/'] = assets['/index.html'];
mkdirSync('dist/server', {recursive:true});
writeFileSync('dist/server/index.js', 'const assets = '+JSON.stringify(assets)+';\nconst templates = '+JSON.stringify(templates)+';\n'+'const metrics = '+JSON.stringify(METRICS)+';\nconst metricTotals = '+JSON.stringify(TOTAIS)+';\nconst companies = '+JSON.stringify(COMPANHIAS)+';\n'+readFileSync('server/worker.mjs','utf8')+'\n'+readFileSync('server/export.mjs','utf8')+'\n'+readFileSync('server/template.mjs','utf8'));
