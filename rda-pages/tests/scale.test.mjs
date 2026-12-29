import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {passwordHash} from '../server/password.mjs';
import {assembleWorkbook,assembleCsv} from '../pages-dist/workbook.js';

const origin = 'http://127.0.0.1';
const companies = ['1ª Cia','2ª Cia','3ª Cia','4ª Cia'];
const now = new Date().toISOString();
const secret = (size=24) => randomBytes(size).toString('base64url');

test('pico de quatro companhias, correções e fechamento de 15 mil registros', async t => {
  const mf = new Miniflare(convertV4MiniflareOptions({scriptPath:'pages-dist/_worker.js',modules:true,
    compatibilityDate:'2026-06-01',d1Databases:{DB:'test-scale'},bindings:{RDA_RATE_SECRET:secret()}}));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  for (const file of (await readdir('migrations')).filter(name => name.endsWith('.sql')).sort()) {
    const sql = (await readFile('migrations/'+file,'utf8')).replace(/^-->.*$/gm,'').trim();
    await db.batch(sql.split(/;\r?\n(?=\s*(?:CREATE|ALTER|INSERT|UPDATE|DROP)\b)/).map(part => db.prepare(part)));
  }
  async function createUser(index,role,company) {
    const user = {id:randomUUID(),re:'99'+String(index).padStart(4,'0')+'-0',password:secret()};
    await db.prepare(`INSERT INTO officers(id,re,name,company,team,email,role,password_hash,created_at,updated_at,must_change_password)
      VALUES(?,?,?,?,?,?,?,?,?,?,0)`).bind(user.id,user.re,'USUÁRIO FICTÍCIO',company,'ADM',
        'ficticio'+index+'@policiamilitar.sp.gov.br',role,await passwordHash(user.password),now,now).run();
    return user;
  }

  function client() {
    let cookie = '';
    return async (action,data={},expected=200)=>{
      const res = await mf.dispatchFetch(origin+'/api',{method:'POST',
        headers:{Cookie:cookie,'Content-Type':'application/json',Origin:origin},
        body:JSON.stringify({action,...data})});
      const raw = await res.text();
      let reply;
      try { reply=JSON.parse(raw); } catch { throw new Error(action+' retornou HTTP '+res.status); }
      assert.equal(res.status,expected,action+' '+reply.code);
      const issued = res.headers.get('Set-Cookie');
      if (issued) cookie = issued.split(';')[0];
      return reply;
    };
  }

  const admin = client(), publicClient = client();
  await admin('login',await createUser(0,'Administrador',companies[0]));
  const officers = [];
  for (const [i,company] of companies.entries()) {
    const api = client();
    await api('login',await createUser(i+1,'Policial',company));
    officers.push(api);
  }
  const arriving = [];
  for (let i=0; i<40; i++) arriving.push(await createUser(i+10,'Policial',companies[i%4]));
  const logins = await Promise.all(arriving.map(user=>client()('login',user)));
  assert.equal(logins.length,40);
  assert.ok(logins.every(reply=>reply.user.role==='Policial'));
  await officers[0]('exportMonthlyXlsx',{month:'2026-03',paged:true},403);
  const date = '2026-03-05';
  const base = {date,operation:'RDA',area:'Área fictícia',team:'ADM',shift:'Matutino',values:{r51:2,r52:1},notes:'VOLUME FICTÍCIO'};
  const requests=companies.flatMap((company,n)=>Array.from({length:100},(_,index)=>({
    api:officers[n], requestKey:randomUUID(), registro:{...base,company,notes:base.notes+' '+index}
  })));
  const send = ({api,...data})=>api('submitLaunch',data);
  const peak = [];
  for (const concurrency of [40,80,120,160]) {
    const start = performance.now();
    const offset=peak.reduce((sum,x)=>sum+x.concurrent,0);
    const elapsed = [];
    await Promise.all(requests.slice(offset,offset+concurrency).map(async request=>{
      const began=performance.now();
      await send(request);
      elapsed.push(performance.now()-began);
    }));
    elapsed.sort((a,b)=>a-b);
    peak.push({concurrent:concurrency,success:elapsed.length,milliseconds:Math.round(performance.now()-start),
      p95:Math.round(elapsed[Math.ceil(.95*elapsed.length)-1])});
  }
  const duplicates = await Promise.all(requests.slice(0,20).flatMap(req=>[send(req),send(req)]));
  assert.equal(new Set(duplicates.map(r=>r.launch.id)).size,20);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM launches WHERE day='2026-03-05'").first()).n,400);
  const stats=await admin('getLaunchSummary',{month:'2026-03',date});
  assert.equal(stats.groups[0].values.r51,800);
  assert.equal(stats.groups[0].values.r52,400);

  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
  const pubBase={date:today,team:'ADM',nome:'PESSOA FICTÍCIA',atividade:'DEJEM',area:'Área fictícia',idEscala:'TESTE',
    shift:'Matutino',location:'LOCAL FICTÍCIO',startTime:'08:00',endTime:'12:00',values:{r51:1}};
  const publicBurst = Array.from({length:160},(_,i)=>({
    registro:{...pubBase,company:companies[i%4],re:String(980000+i)+'-0'},correctionCode:secret(32)
  }));
  const beganPublic=performance.now();
  const result = await Promise.all(publicBurst.map(item=>publicClient('publicSubmitDejemDelegada',item)));
  assert.equal(new Set(result.map(r=>r.launch.id)).size,160);
  const publicMs=Math.round(performance.now()-beganPublic);
  const target=publicBurst[0];
  const saved=await publicClient('publicFindDejemDelegada',{...target.registro,correctionCode:target.correctionCode});
  assert.equal(saved.launch.id,result[0].launch.id);
  for (let i=0;i<11;i++) {
    const replay=await publicClient('publicSubmitDejemDelegada',target);
    assert.equal(replay.launch.id,saved.launch.id);
  }
  await publicClient('publicSubmitDejemDelegada',target,429);

  const month='2026-04';
  await db.prepare(`WITH RECURSIVE vals(i) AS (VALUES(0) UNION ALL SELECT i+1 FROM vals WHERE i<14999),
    rows(id,day,company,excluded) AS (
      SELECT printf('ficticio-%05d',i),printf('2026-04-%02d',(i/500)+1),
        CASE (i/100)%5 WHEN 0 THEN '1ª Cia' WHEN 1 THEN '2ª Cia' WHEN 2 THEN '3ª Cia' WHEN 3 THEN '4ª Cia' ELSE 'PTT' END,
        0 FROM vals
    )
    INSERT INTO launches(id,day,re,data,deleted)
    SELECT id,day,'999000-0',json_object('id',id,'date',day,'company',company,'shift','Matutino','team','ADM',
      'operation','RDA','responsavelNome','FICTÍCIO','responsavelRe','999000-0','notes','dados fictícios',
      'values',json_object('r51',2,'r52',1,'r111',0.25)),excluded FROM rows`).run();
  const old = await admin('exportMonthlyXlsx',{month,paged:true});
  assert.ok(old.next);
  await send({...requests[0],requestKey:randomUUID()});
  const still = await admin('exportMonthlyXlsx',{month,paged:true,cursor:old.next,revision:old.revision});
  assert.equal(still.revision,old.revision);
  await db.prepare("UPDATE launches SET data=json_set(data,'$.notes','ALTERADO') WHERE id='ficticio-00000'").run();
  assert.equal((await admin('exportMonthlyXlsx',{month,paged:true,cursor:old.next,revision:old.revision},409)).code,'export_changed');
  const auditStart=(await db.prepare("SELECT count(*) AS n FROM audit_logs WHERE action='export.exportMonthlyXlsx'").first()).n;
  const exportStart=performance.now();
  async function loadPages(action,params) {
    const first=await admin(action,{...params,paged:true});
    let cursor=first.next;
    let pages=1;
    while (cursor) {
      const page=await admin(action,{...params,paged:true,cursor,revision:first.revision});
      assert.equal(page.model,undefined);
      assert.ok(page.items.length <= 400);
      first.items.push(...page.items);
      cursor=page.next;
      pages++;
    }
    return {first,pages};
  }
  const {first,pages} = await loadPages('exportMonthlyXlsx',{month});
  const queryMs=Math.round(performance.now()-exportStart);
  assert.equal(pages,38);
  assert.equal(first.items.length,15000);
  assert.equal(new Set(first.items.map(row=>row.id)).size,15000);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM audit_logs WHERE action='export.exportMonthlyXlsx'").first()).n,auditStart+1);
  assert.equal((await admin('getMonthlyInfo',{month})).info.totalCount,15000);
  const startFiles=performance.now();
  const xlsx = await assembleWorkbook(first);
  const {first:csvData} = await loadPages('exportMonthCsv',{month});
  const csv = await assembleCsv(csvData);
  const filesMs=Math.round(performance.now()-startFiles);
  assert.equal(new TextDecoder().decode(csv).trimEnd().split('\n').length,15001);
  const dir='test-results';
  await mkdir(dir,{recursive:true});
  await writeFile(dir+'/escala-15000.xlsx',xlsx);
  await writeFile(dir+'/escala-15000.csv',csv);
  await writeFile(dir+'/escala-medicoes.json',JSON.stringify({
    authenticated:peak,retries:40,uniqueAuthenticated:400,public:{concurrent:160,success:160,milliseconds:publicMs,sharedIp:true},
    export:{rows:15000,pages,queryMs,filesMs,xlsxBytes:xlsx.length,csvBytes:csv.length}
  },null,2));
  t.diagnostic(JSON.stringify({peak,publicMs,pages,queryMs,filesMs}));
});

