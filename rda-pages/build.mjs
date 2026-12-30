import {cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';

const lab = process.argv.includes('--laboratorio');
if (lab) execFileSync(process.env.RDA_PYTHON || 'python', ['scripts/lab-models.py'], {stdio:'inherit'});
const templateDirectory = lab ? 'private/modelos-laboratorio' : 'templates';

const templates = Object.fromEntries(readdirSync(templateDirectory).filter(name => name.endsWith('.xlsx')).map(name => [
  name.slice('RDA_MODELO_'.length,-'.xlsx'.length),readFileSync(templateDirectory+'/'+name).toString('base64')
]));
const shared = readFileSync('web/schema.js','utf8');
const modules = ['worker','force','password','auth','recovery','launches','queries','export','template','daily-template'];
const schemaSource = 'const schema = (() => { const window = {};\n'+shared+'\nreturn window.RDA_SCHEMA; })();\n'+
  'const {METRICS:metrics,TOTAIS:metricTotals,COMPANHIAS:companies} = schema;\n';
const source = name => readFileSync('server/'+name+'.mjs','utf8').replace(/^export (?=(?:async )?function )/gm,'');
const bundle = 'const templates = '+JSON.stringify(templates)+';\n'+schemaSource+modules.map(source).join('\n');
const workbook = schemaSource+
  "const encoder = new TextEncoder();\nconst fromBase64 = source => Uint8Array.from(atob(source), char => char.charCodeAt(0));\n"+
  ['export','template','daily-template'].map(source).join('\n')+'\nexport {assembleWorkbook,assembleCsv};\n';
mkdirSync('pages-dist', {recursive:true});
cpSync('web','pages-dist',{recursive:true});
if (lab) {
  const file = 'pages-dist/index.html';
  const banner = '<div class="rda-demo-notice">Laboratório RDA · Use somente dados fictícios</div>';
  writeFileSync(file,readFileSync(file,'utf8').replace('<body>','<body>'+banner));
}
writeFileSync('pages-dist/_worker.js',bundle);
writeFileSync('pages-dist/workbook.js',workbook);
writeFileSync('pages-dist/_routes.json',JSON.stringify({version:1,include:['/api'],exclude:[]}));
console.log('Worker: '+Buffer.byteLength(bundle)+' bytes; gzip: '+gzipSync(bundle).length+' bytes.');

const deployment = {
  commit: process.env.CF_PAGES_COMMIT_SHA || null,
  branch: process.env.CF_PAGES_BRANCH || null
};
writeFileSync('pages-dist/release.json',JSON.stringify(deployment));
