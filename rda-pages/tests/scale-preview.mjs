import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';

const [origin,credentials]=process.argv.slice(2);
assert.equal(origin,'https://rda-d1.rda-d1-validacao.pages.dev','Use apenas a prévia isolada.');
assert.ok(credentials,'Informe as credenciais privadas do laboratório.');
const admin=JSON.parse(await readFile(credentials,'utf8'));
const companies=['1ª Cia','2ª Cia','3ª Cia','4ª Cia'];
const ids=new Set();
let cookie='';
async function call(action,payload={},auth=true) {
  const response=await fetch(origin+'/api',{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json',...(auth && cookie ? {Cookie:cookie} : {})},
    body:JSON.stringify({action,...payload}),signal:AbortSignal.timeout(25000)});
  const saved=response.headers.get('Set-Cookie');
  if (saved) cookie=saved.split(';')[0];
  const data=await response.json().catch(()=>null);
  return {status:response.status,retryable:data?.code==='db_busy' || (!data && [502,503,504].includes(response.status)),data};
}

async function send(action,payload,auth) {
  const started=performance.now();
  let retry=0;
  for (;;) {
    let result;
    try { result=await call(action,payload,auth); }
    catch (error) {
      if (retry>0) return {ok:false,retry,code:error.name,ms:Math.round(performance.now()-started)};
    }
    if (result?.data?.ok) {
      ids.add(result.data.launch.id);
      return {ok:true,retry,id:result.data.launch.id,ms:Math.round(performance.now()-started)};
    }
    if (retry>0 || (result && !result.retryable)) {
      return {ok:false,retry,code:result?.data?.code || result?.status || 'network',ms:Math.round(performance.now()-started)};
    }
    retry++;
    await new Promise(resolve=>setTimeout(resolve,1200+Math.random()*1000));
  }
}
async function wave(name,requests){
  const start=performance.now();
  const results=await Promise.all(requests.map(([action,payload,auth])=>send(action,payload,auth)));
  const ms=results.map(r=>r.ms).sort((a,b)=>a-b);
  const report={name,concurrent:requests.length,success:results.filter(row=>row.ok).length,
    retries:results.reduce((sum,row)=>sum+row.retry,0),p95:ms[Math.ceil(ms.length*.95)-1],
    elapsedMs:Math.round(performance.now()-start),
    errors:results.filter(row=>!row.ok).map(row=>row.code)};
  console.log(JSON.stringify(report));
  return {report,results};
}

const login=await call('login',{re:admin.re,password:admin.password});
assert.ok(login.data?.ok && !login.data.user.mustChangePassword,'A conta de teste da prévia precisa estar habilitada.');
const fixtureDate='2026-03-04';
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
const run=Date.now().toString(36).toUpperCase();
const publicSeed=990000+Math.floor(Math.random()*850);
const data=[];
try {
  let staged;
  for(const size of [40,80,160,400]){
    staged=Array.from({length:size},(_,i)=>['submitLaunch',{requestKey:randomUUID(),registro:{
      date:fixtureDate,company:companies[i%4],operation:'RDA',area:'Área fictícia',team:'ADM',shift:'Matutino',
      notes:'TESTE FICTÍCIO DE CARGA '+run,values:{r51:1}}},true]);
    data.push((await wave('autenticado',staged)).report);
  }
  const repeated=await wave('reenvio',staged.slice(0,20).flatMap(item=>[item,item]));
  data.push(repeated.report);
  if(repeated.report.success===40) assert.equal(new Set(repeated.results.map(item=>item.id)).size,20);
  const publicRequests=Array.from({length:120},(_,i)=>['publicSubmitDejemDelegada',{
    correctionCode:randomBytes(32).toString('base64url'),
    registro:{date:today,company:companies[i%4],atividade:'DEJEM',area:'Área fictícia',shift:'Matutino',
      nome:'USUÁRIO FICTÍCIO',re:String(publicSeed+i)+'-0',idEscala:'TESTE CARGA '+run,
      location:'LOCAL FICTÍCIO',startTime:'08:00',endTime:'12:00',values:{r51:1}}
  },false]);
  data.push((await wave('publico',publicRequests)).report);
  assert.equal(ids.size,800);
  for(const row of data) assert.equal(row.success,row.concurrent,row.name);
  const begin=await call('exportMonthlyXlsx',{month:'2026-03',paged:true});
  assert.equal(begin.status,200);
  assert.equal(begin.data.items.length,400);
  assert.ok(begin.data.model && begin.data.next);
  const continuation=await call('exportMonthlyXlsx',{month:'2026-03',paged:true,cursor:begin.data.next,revision:begin.data.revision});
  assert.equal(continuation.status,200);
  assert.ok(continuation.data.items.length>=20 && !continuation.data.model);
  assert.equal(begin.data.filename,'RDA_MENSAL_2026-03.xlsx');
} finally {
  await mkdir('test-results',{recursive:true});
  await writeFile('test-results/escala-previa.json',JSON.stringify({run,results:data},null,2));
  const all=[...ids];
  for(let i=0;i<all.length;i+=40){
    const deleted=await call('deleteLaunches',{ids:all.slice(i,i+40)});
    assert.equal(deleted.data?.count,all.slice(i,i+40).length,'Limpeza dos dados fictícios');
  }
  await call('logout');
}
