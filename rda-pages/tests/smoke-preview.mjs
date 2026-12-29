import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';

import {assembleWorkbook} from '../pages-dist/workbook.js';

const [origin, credentials] = process.argv.slice(2);
if (!origin || !credentials || !origin.startsWith('https://') ||
    !new URL(origin).hostname.endsWith('.rda-d1-validacao.pages.dev')) throw new Error('Informe a URL da prévia isolada e o arquivo privado.');

let cookie = '';
const account = JSON.parse(await readFile(credentials,'utf8'));
async function api(action,data={},expected=200) {
  const start = performance.now();
  const res = await fetch(origin+'/api',{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},
    body:JSON.stringify({action,...data})});
  const header = res.headers.get('Set-Cookie');
  if (header) cookie = header.split(';')[0];
  const reply = await res.json().catch(() => ({}));
  console.log(action,res.status,Math.round(performance.now()-start)+' ms');
  assert.equal(res.status,expected,JSON.stringify({action,code:reply.code,message:reply.erro}));
  return reply;
}

await api('me',{},401);
const {user} = await api('login',{re:account.re,password:account.password});
if (user.mustChangePassword) {
  // Preserve the preview account for the owner after the smoke test.
  const password = randomBytes(24).toString('base64url');
  await api('changePassword',{currentPassword:account.password,newPassword:password});
  await writeFile(credentials,JSON.stringify({re:account.re,password},null,2),{mode:0o600});
}
const date = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
const month = date.slice(0,7);
const company = '2ª Cia';
const {launch} = await api('submitLaunch',{requestKey:randomUUID(),
  registro:{date,company,team:'ADM',operation:'RDA',area:'Área fictícia',shift:'Matutino',values:{r51:3},notes:'Validação com dado fictício'}});
try {
  assert.ok((await api('listLaunches',{month})).launches.some(row => row.id === launch.id));
  assert.ok((await api('getLaunchSummary',{month})).groups.some(group => group.values.r51 >= 3));
  await api('exportDayCsv',{date,company});
  await api('exportMonthCsv',{month});
  const daily = await api('exportDayXlsx',{date,company,clientBuild:true});
  const monthly = await api('exportMonthlyXlsx',{month,clientBuild:true});
  await mkdir('test-results',{recursive:true});
  await writeFile('test-results/preview-diaria.xlsx',await assembleWorkbook(daily));
  await writeFile('test-results/preview-mensal.xlsx',await assembleWorkbook(monthly));
} finally {
  await api('deleteLaunch',{id:launch.id});
  await api('logout');
}
await api('me',{},401);

