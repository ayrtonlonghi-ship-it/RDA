import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {passwordHash} from '../server/password.mjs';
import {purgeExpiredLaunches} from '../server/launch-retention.mjs';
import {assembleWorkbook} from '../pages-dist/workbook.js';

const origin = 'http://127.0.0.1';
const secret = () => randomBytes(24).toString('base64url');
const newCode = () => randomBytes(32).toString('base64url');
const admin = {id:randomUUID(),re:'900999-0',password:secret()};
const volunteer = {re:'900998-0',password:secret()};
const month = '2026-02';
const date = month+'-18';
const base = {vehicle:'GH-99',company:'2ª Cia',date,shift:'Matutino',team:'ADM',operation:'RDA',area:'Área fictícia',values:{r51:2,r111:0.25},
  notes:'=Fórmula de teste',bo:[{nature:'L12',vehicle:'T-FICTÍCIA',ticket:'00013',station:'DP FICTÍCIO',bopc:'BO FICTÍCIO'}]};

test('D1 local, cadastro, autenticação, lançamentos, exportações e trilha de auditoria', async t => {
  const mf = new Miniflare(convertV4MiniflareOptions({scriptPath:'pages-dist/_worker.js',modules:true,compatibilityDate:'2026-06-01',
    d1Databases:{DB:'test'},bindings:{RDA_RATE_SECRET:secret()}}));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  const files = (await readdir('migrations')).filter(name => name.endsWith('.sql')).sort();
  for (const file of files) {
    const migration = (await readFile('migrations/'+file,'utf8')).replace(/^-->.*$/gm,'').trim();
    const statements = migration.split(/;\r?\n(?=\s*(?:CREATE|ALTER|INSERT|UPDATE|DROP)\b)/).filter(Boolean);
    await db.batch(statements.map(statement => db.prepare(statement)));
    if (file.startsWith('0000')) {
      const legacy = {...base,id:randomUUID(),responsavelRe:'900999-0',responsavelNome:'LEGADO FICTÍCIO',
        createdAt:new Date().toISOString(),version:1};
      await db.prepare('INSERT INTO launches(id,day,re,data) VALUES(?,?,?,?)')
        .bind(legacy.id,date,legacy.responsavelRe,JSON.stringify(legacy)).run();
      await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind('legacy','Administrador',Date.now()+3600000).run();
    }
  }
  assert.equal((await db.prepare('PRAGMA foreign_key_check').all()).results.length,0);
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO officers(id,re,name,company,team,email,role,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .bind(admin.id,admin.re,'ADMIN FICTÍCIO','2ª Cia','ADM','admin@policiamilitar.sp.gov.br','Administrador',
      await passwordHash(admin.password),now,now).run();

  function client() {
    let cookie = '';
    return async (action,payload={},status=200,options={}) => {
      const res = await mf.dispatchFetch(origin+'/api',{method:'POST',
        headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie,...options},
        body:JSON.stringify({action,...payload})});
      const body = await res.json();
      assert.equal(res.status,status, JSON.stringify({action,code:body.code,message:body.erro}));
      assert.equal(res.headers.get('Cache-Control'),'no-store');
      const header = res.headers.get('Set-Cookie');
      if (header) {
        assert.match(header,/HttpOnly; Secure; SameSite=Strict/);
        cookie = header.split(';')[0];
      }
      return body;
    };
  }

  const a = client(), b = client(), unauth = client(), second = client();
  await unauth('me',{},401);
  await unauth('me',{},403,{Origin:'http://localhost'});
  await unauth('login',{...admin,password:secret()},401);
  await a('login',admin);
  await a('listOfficers',{},403);
  const finalAdminPassword = secret();
  await a('changePassword',{currentPassword:admin.password,newPassword:finalAdminPassword});
  assert.equal((await a('me')).user.mustChangePassword,false);
  assert.equal((await a('toggleOfficerActive',{id:admin.id,active:false},403)).code,'protected_owner');
  const applicant = {re:'900997-A',password:'Teste123',confirmPassword:'Teste123',name:'joão   fictício',
    email:'cadastro@policiamilitar.sp.gov.br'};
  await unauth('register',{...applicant,password:'Teste12',confirmPassword:'Teste12'},400);
  await unauth('register',{...applicant,email:'externo@example.com'},400);
  await unauth('register',{...applicant,confirmPassword:'Errado12'},400);
  const {registrationCode} = await unauth('register',{...applicant,role:'Administrador',active:true});
  await unauth('register',applicant,409);
  await unauth('login',applicant,401);
  const pending = (await a('listOfficers',{company:'ALL',search:applicant.re})).officers[0];
  assert.equal(pending.name,'JOÃO FICTÍCIO');
  assert.equal(pending.role,'Policial');
  assert.equal(pending.active,false);
  assert.equal(pending.pendingRegistration,true);
  assert.equal((await a('listOfficers',{countOnly:true})).pendingCount,1);
  await a('toggleOfficerActive',{id:pending.id,active:true,registrationCode},400);
  await a('saveOfficer',{...applicant,id:pending.id,role:'Policial',company:'4ª Cia'});
  await a('toggleOfficerActive',{id:pending.id,active:true},400);
  await a('toggleOfficerActive',{id:pending.id,active:true,registrationCode:'X'.repeat(12)},409);
  await a('toggleOfficerActive',{id:pending.id,active:true,registrationCode});
  assert.equal((await a('listOfficers',{countOnly:true})).pendingCount,0);
  const beforeLogin=(await a('listOfficers',{countOnly:true})).neverCount;
  const registered = await client()('login',applicant);
  assert.equal((await a('listOfficers',{countOnly:true})).neverCount,beforeLogin-1);
  assert.equal(registered.user.mustChangePassword,false);
  assert.equal(registered.user.companhia,'4ª Cia');
  const details = {re:volunteer.re,password:volunteer.password,name:'POLICIAL FICTÍCIO',company:'2ª Cia',team:'ADM',
    email:'policial@policiamilitar.sp.gov.br',role:'Policial',rank:'Cb PM',warName:'TESTE',phone:'(11) 90000-0001'};
  await a('saveOfficer',{...details,rank:'Inválida'},400);
  await a('saveOfficer',{...details,phone:'1234'},400);
  await a('saveOfficer',{...details,team:'DEJEM Matutina'},400);
  const {id} = await a('saveOfficer',details);
  await a('saveOfficer',details,409);
  assert.equal((await a('listOfficers',{company:'2ª Cia',team:'ADM',search:'ficticio'})).officers.length,2);

  await b('login',volunteer);
  await b('listLaunches',{month},403);
  const finalVolunteerPassword = secret();
  await b('changePassword',{currentPassword:volunteer.password,newPassword:finalVolunteerPassword});
  await b('saveOfficer',{...details,role:'Administrador',id},403);
  assert.equal((await b('saveProfile',{...details,role:'Administrador'})).user.role,'Policial');
  await b('exportMonthlyXlsx',{month},403);
  await b('listAudit',{},403);
  assert.equal((await b('listLaunches',{month})).total,0);

  const force={company:'2ª Cia',day:'2026-01-21'};
  const other={...force,company:'3ª Cia'};
  const catalog={fleet:[{code:'GH-99',info:'Guincho',active:true}],points:[{code:'CPP 01',info:'Via fictícia',active:true}]};
  await b('forceDay',force,403);
  await b('forceCatalog',force,403);
  await b('saveProfile',{...details,rank:'1º Sgt PM'},403);
  await a('forceCatalog',{...force,save:catalog,version:0});
  await a('forceCatalog',{...force,save:catalog,version:0},409);
  await db.prepare("UPDATE officers SET rank='2º Sgt PM' WHERE re=?").bind(volunteer.re).run();
  await b('forceDay',other,403);
  const team={v:'GH-99',g:'ADM',cpp:'CPP 01',members:[admin.id,(await b('me')).user.id],reg:'12x36',from:'19:00',to:'07:00'};
  const assignment={...force,version:0,brief:'Cuidados',teams:[team]};
  await b('forceSave',{...assignment,brief:'   '},400);
  await b('forceSave',{...assignment,teams:[team,team]},400);
  await b('forceSave',{...assignment,teams:[{...team,members:['invalid']}]},400);
  await b('forceSave',assignment);
  await b('forceSave',assignment,409);
  await b('forceSave',{...assignment,day:'2026-01-22',teams:[{...team,from:'06:30',to:'10:00'}]},400);
  const map=await b('forceDay',force);
  await a('forceDay',force,403);
  await db.prepare('UPDATE officers SET is_owner=1 WHERE id=?').bind(admin.id).run();
  const observed=await a('forceDay',force);
  assert.equal(observed.data.brief,assignment.brief);
  assert.equal(observed.roster,undefined);
  assert.equal((await a('forceHistory',force)).days.length,1);
  assert.equal((await a('forceDay',other)).data.teams.length,0);
  await a('forceSave',{...assignment,version:1},403);
  await db.prepare("UPDATE officers SET rank='Cap PM' WHERE id=?").bind(admin.id).run();
  await a('forceSave',{...assignment,version:1},403);
  await db.prepare("UPDATE officers SET is_owner=0,rank='' WHERE id=?").bind(admin.id).run();
  assert.equal(map.data.teams[0].address,'Via fictícia');
  assert.equal(map.data.teams[0].role,'Guincho');
  assert.equal((await b('forceDay',{...force,stamp:map.stamp})).same,true);
  const mine=await b('myAssignments',force);
  assert.deepEqual(mine.choices,[{id:map.data.teams[0].id,vehicle:'GH-99',from:'19:00',to:'07:00'}]);
  assert.deepEqual((await b('myAssignments',other)).choices,[]);
  await b('submitLaunch',{registro:{...base,vehicle:'T-99999',date:force.day},requestKey:randomUUID()},409);
  await b('submitLaunch',{registro:{...base,vehicle:'',date:force.day},requestKey:randomUUID()},409);
  await b('submitLaunch',{registro:{...base,date:force.day,assignmentId:randomUUID()},requestKey:randomUUID()},409);
  const unscheduled={...base,team:'',date:force.day,company:other.company};
  await b('submitLaunch',{registro:{...unscheduled,vehicle:''},requestKey:randomUUID()},400);
  const manual=(await b('submitLaunch',{registro:{...unscheduled,vehicle:'gh99'},requestKey:randomUUID()})).launch;
  assert.equal(manual.manualVehicle,true);
  const later={...map.data.teams[0],v:'T-12345',vehicles:[{code:'T-12345',info:'Viatura'}]};
  await db.prepare('INSERT INTO force_maps VALUES(?,?,1,?,?,?)').bind(other.company,force.day,JSON.stringify({teams:[later]}),admin.id,'now').run();
  assert.deepEqual((await a('myAssignments',other)).choices.map(c=>c.vehicle),['T-12345']);
  await db.prepare('UPDATE officers SET is_owner=1 WHERE id=?').bind(admin.id).run();
  assert.deepEqual((await a('forceDay',other)).sent,[]);
  await db.prepare('UPDATE force_maps SET data=? WHERE company=? AND day=?').bind(JSON.stringify(map.data),other.company,force.day).run();
  assert.deepEqual((await a('forceDay',other)).sent,[map.data.teams[0].id]);
  await db.prepare('UPDATE officers SET is_owner=0 WHERE id=?').bind(admin.id).run();
  await db.prepare('DELETE FROM force_maps WHERE company=? AND day=?').bind(other.company,force.day).run();
  await db.prepare('DELETE FROM launches WHERE id=?').bind(manual.id).run();
  for(const operation of ['DEJEM','DELEGADA','MECS']){
    const vehicle=operation==='MECS'?'GH-99':'T-12345';
    const registro={...base,team:'',date:force.day,vehicle,operation,location:'Teste',startTime:'01:00',endTime:'02:00'};
    const {launch:extra}=await b('submitLaunch',{registro,requestKey:randomUUID()});
    assert.equal(extra.vehicle,vehicle);
    assert.deepEqual((await b('forceDay',force)).sent,[]);
    await db.prepare('DELETE FROM launches WHERE id=?').bind(extra.id).run();
  }
  const stored=(await b('submitLaunch',{registro:{...base,date:force.day,startTime:'19:00',endTime:'07:00'},requestKey:randomUUID()})).launch;
  assert.deepEqual((await b('forceDay',{...force,stamp:map.stamp})).sent,[map.data.teams[0].id]);
  await db.prepare("UPDATE launches SET data=json_set(data,'$.vehicle','T-99999') WHERE id=?").bind(stored.id).run();
  assert.deepEqual((await b('forceDay',force)).sent,[]);
  await db.prepare("UPDATE launches SET data=json_set(data,'$.vehicle','GH-99') WHERE id=?").bind(stored.id).run();
  await db.prepare('UPDATE launches SET deleted=1 WHERE id=?').bind(stored.id).run();
  assert.deepEqual((await b('forceDay',force)).sent,[]);
  await db.prepare("UPDATE launches SET deleted=0,data=json_set(data,'$.operation','DEJEM') WHERE id=?").bind(stored.id).run();
  assert.deepEqual((await b('forceDay',force)).sent,[]);
  assert.equal((await b('forceHistory',force)).days.length,1);
  await db.prepare("UPDATE officers SET rank='1º Ten PM' WHERE re=?").bind(volunteer.re).run();
  assert.equal((await b('forceDay',other)).data.teams.length,0);
  await db.prepare("UPDATE officers SET rank='Cb PM' WHERE re=?").bind(volunteer.re).run();
  await db.prepare('DELETE FROM launches WHERE id=?').bind(stored.id).run();
  const requestKey = randomUUID();
  async function seedMap(company,day){
    const team={id:randomUUID(),v:'GH-99',members:[{id:admin.id},{id}],from:'05:00',to:'17:00'};
    await db.prepare('INSERT INTO force_maps VALUES(?,?,1,?,?,?)').bind(company,day,JSON.stringify({teams:[team]}),admin.id,'now').run();
  }
  await seedMap(base.company,date);
  await b('submitLaunch',{registro:{...base,area:'   '},requestKey:randomUUID()},400);
  await b('submitLaunch',{registro:{...base,bo:[{nature:'  '}]},requestKey:randomUUID()},400);
  const {launch} = await b('submitLaunch',{registro:base,requestKey});
  assert.equal(launch.values.r8,1);
  await b('submitLaunch',{registro:{...base,team:'DELEGADA MATUTINA'},requestKey:randomUUID()},400);
  assert.equal((await b('submitLaunch',{registro:base,requestKey})).launch.id,launch.id);
  assert.equal(launch.responsavelTelefone,'5511900000001');
  assert.equal((await a('listLaunches',{month})).launches.find(row=>row.id===launch.id).responsavelTelefone,'5511900000001');
  await a('flagLaunchReview',{id:launch.id,version:1,note:'Conferir indicador.'},404);
  await a('submitLaunch',{registro:{...base,operation:'MECS',date,location:'Local fictício',area:'Área fictícia',
    startTime:'08:00',endTime:'12:00',values:{r51:5,op_quantidade:1}},requestKey:randomUUID()});
  await b('submitLaunch',{registro:{...base,date:'2026-02-30'},requestKey:randomUUID()},400);
  await b('submitLaunch',{registro:{...base,date:'2099-01-01'},requestKey:randomUUID()},403);
  assert.equal((await b('listLaunches',{month})).total,1);
  const first = await a('listLaunches',{month,size:1});
  assert.ok(first.next);
  assert.notEqual((await a('listLaunches',{month,size:1,cursor:first.next})).launches[0].id,first.launches[0].id);
  assert.equal((await a('listLaunches',{month,activity:'MECS',search:'Área Fictícia'})).total,1);
  let stats = await a('getLaunchSummary',{month});
  assert.equal(stats.recent.find(row=>row.id===launch.id).responsavelTelefone,'5511900000001');
  assert.equal(stats.groups[0].count,3);
  assert.equal(stats.groups[0].values.r51,9);
  assert.equal((await b('submitLaunch',{registro:{...base,id:launch.id,values:{r51:4}},expectedVersion:1})).launch.responsavelTelefone,
    '5511900000001');
  await b('submitLaunch',{registro:{...base,id:launch.id},expectedVersion:1},409);
  await b('submitLaunch',{registro:{...base,id:launch.id,operation:'MECS'},expectedVersion:2},403);
  assert.equal((await b('deleteLaunches',{ids:[launch.id]})).count,1);
  await b('restoreLaunch',{id:launch.id},403);
  stats = await a('getLaunchSummary',{month});
  assert.equal(stats.groups[0].values.r51,7);
  assert.equal((await a('listLaunches',{month,includeDeleted:true})).total,3);
  await a('restoreLaunch',{id:launch.id});
  assert.equal((await db.prepare('SELECT deleted_at FROM launches WHERE id=?').bind(launch.id).first()).deleted_at,null);
  assert.equal((await a('getLaunchSummary',{month})).groups[0].values.r51,11);
  assert.equal((await a('listDailySheets',{month,company:'2ª Cia'})).days[0].totalCount,3);

  const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
  const pub = {company:'2ª Cia',atividade:'DEJEM',area:'Área fictícia',date:day,shift:'Matutino',location:'TESTE',
    startTime:'08:00',endTime:'12:00',nome:'PESSOA FICTÍCIA',re:'900997-0',idEscala:'ESCALA-TESTE',values:{r51:3}};
  const code = newCode();
  await unauth('publicCheckRe',{re:'123'},400);
  assert.deepEqual(await unauth('publicCheckRe',{re:admin.re.replace('-','')}),{ok:true,loginRequired:true});
  assert.deepEqual(await unauth('publicCheckRe',{re:pub.re}),{ok:true,loginRequired:false});
  for (const atividade of ['DEJEM','DELEGADA']) {
    const blocked = await unauth('publicSubmitDejemDelegada',{registro:{...pub,atividade,re:admin.re},correctionCode:code},403);
    assert.equal(blocked.code,'login_required');
  }
  await unauth('publicSubmitDejemDelegada',{registro:{...pub,area:undefined},correctionCode:code},400);
  const submitted = (await unauth('publicSubmitDejemDelegada',{registro:pub,correctionCode:code})).launch;
  assert.ok(!Object.hasOwn(submitted,'responsavelTelefone'));
  assert.equal(submitted.operation,'RDA');
  assert.equal(submitted.team,'DEJEM Matutina');
  await unauth('publicFindDejemDelegada',pub,404);
  const corrected = (await unauth('publicSubmitDejemDelegada',{registro:{...pub,shift:'Noturno'},correcao:{id:submitted.id},
    expectedVersion:1,correctionCode:code})).launch;
  assert.equal(corrected.operation,'RDA');
  assert.equal(corrected.team,'DEJEM Noturna');
  assert.equal((await unauth('publicFindDejemDelegada',{...pub,correctionCode:code})).launch.version,2);
  const reassigned = await a('submitLaunch',{registro:{...corrected,operation:'MECS',team:'ADM',area:'Área fictícia',
    values:{r51:3,r8:8}},expectedVersion:2});
  assert.equal(reassigned.launch.operation,'MECS');
  assert.equal(reassigned.launch.responsavelRe,submitted.responsavelRe);
  assert.deepEqual(reassigned.launch.values,{r51:3});
  assert.equal((await a('listLaunches',{month:day.slice(0,7),company:pub.company,activity:'MECS'})).launches.some(row=>row.id===submitted.id),true);
  await unauth('publicFindDejemDelegada',{...pub,correctionCode:code},404);

  const daily = await a('exportDayXlsx',{date,company:'2ª Cia'});
  assert.ok((await a('listCompanies')).companies.some(unit=>unit.nome==='EM'));
  await seedMap('EM',date);
  const em = await a('submitLaunch',{registro:{...base,company:'EM',values:{r51:7}},requestKey:randomUUID()});
  await a('submitLaunch',{registro:{...base,company:'EM',operation:'MECS',location:'Local fictício EM',area:'Área fictícia',
    startTime:'08:00',endTime:'12:00',values:{r51:9,op_quantidade:1}},requestKey:randomUUID()});
  assert.equal((await a('listLaunches',{month,company:'EM'})).total,2);
  assert.equal((await a('listDailySheets',{month,company:'ALL'})).days[0].totalCount,5);
  assert.equal((await a('listLaunches',{month,company:'EM',activity:'RDA'})).launches[0].id,em.launch.id);
  assert.match((await a('exportDayCsv',{date,company:'EM'})).csv, /"EM"/);
  const monthly = await a('exportMonthlyXlsx',{month});
  const csv = await a('exportDayCsv',{date,company:'2ª Cia'});
  assert.match(csv.csv,/'=Fórmula de teste/u);
  assert.match((await a('exportMonthCsv',{month,activity:'MECS'})).csv, /"MECS"/);
  await mkdir('test-results',{recursive:true});
  await writeFile('test-results/diaria.xlsx',Buffer.from(daily.base64,'base64'));
  await writeFile('test-results/mensal.xlsx',Buffer.from(monthly.base64,'base64'));
  for (const [company,tag] of [['ALL','btl'],['EM','em'],['1ª Cia','1cia'],['3ª Cia','3cia'],['4ª Cia','4cia'],['PTT','ctt']]) {
    const result = await a('exportDayXlsx',{date,company});
    await writeFile(`test-results/diaria-${tag}.xlsx`,Buffer.from(result.base64,'base64'));
  }
  const crowdedBo = Array.from({length:12},(_,i) => ({...base,bo:Array.from({length:50},(_,n) =>
    ({nature:'L12',ticket:'OCORRÊNCIA-'+(50*i+n)}))}));
  const dailyModel = (await readFile('templates/RDA_MODELO_2CIA.xlsx')).toString('base64');
  await writeFile('test-results/diaria-bo-volume.xlsx',await assembleWorkbook({period:date,company:'2ª Cia',
    items:crowdedBo,model:dailyModel}));

  const service = {...base,company:'2ª Cia',shift:'Matutino'};
  const visibility = [
    {...service,operation:'RDA',values:{r9:2}},
    {...service,operation:'RDA',team:'DEJEM Matutina',routingVersion:1,values:{r9:3}},
    {...service,operation:'DELEGADA',shift:'Noturno',values:{r9:4}},
    {...service,operation:'CAMINHÃO',values:{r57:5,r58:6,r59:7,r45:99}}
  ];
  for (const [unit,key] of [['2ª Cia','2CIA'],['ALL','BTL'],[null,'MENSAL']]) {
    const model = (await readFile('templates/RDA_MODELO_'+key+'.xlsx')).toString('base64');
    const workbook = await assembleWorkbook({period:unit ? date : month,company:unit,items:visibility,model});
    await writeFile('test-results/visibilidade-'+key+'.xlsx',workbook);
  }

  const units = ['1ª Cia','2ª Cia','3ª Cia','4ª Cia','PTT','EM'];
  const trucks = units.map((company,index) => ({
    ...service,company,operation:'CAMINHÃO',
    values:{r51:index+1,r57:index+11,r58:index+21,r59:index+31,r62:index+41,r40:index+51,r32:index+61}
  }));
  const battalionModel = (await readFile('templates/RDA_MODELO_BTL.xlsx')).toString('base64');
  await writeFile('test-results/caminhoes.xlsx',await assembleWorkbook({
    period:date,company:'ALL',items:trucks,model:battalionModel
  }));

  const points = [[20,10,5],[15,8,7],[12,6,4],[18,5,3],[10,2,3],[5,0,0]];
  const services = units.flatMap((company,i) => {
    const [regular,dejem,delegada] = points[i];
    return [
      {...service,company,operation:'RDA',values:{r9:regular-5}},
      {...service,company,operation:'RDA',values:{r9:5}},
      {...service,company,operation:'RDA',team:'DEJEM Matutina',routingVersion:1,values:{r9:dejem}},
      {...service,company,operation:'RDA',team:'DELEGADA MATUTINA',values:{r9:delegada}},
      trucks[i]
    ];
  });
  for (const [company,key] of [['ALL','BTL'],[null,'MENSAL'],['2ª Cia','2CIA']]) {
    const model = (await readFile('templates/RDA_MODELO_'+key+'.xlsx')).toString('base64');
    const items = company === '2ª Cia' ? services.filter(item => item.company === company) : services;
    await writeFile('test-results/pontos-'+key+'.xlsx',await assembleWorkbook({
      period:company ? date : month,company,items,model
    }));
  }

  const cleanupTime = Date.now();
  const cutoff = cleanupTime - 30 * 86400000;
  const old = randomUUID(), recent = randomUUID(), active = randomUUID();
  for (const [fixtureId,deleted,timestamp] of [[old,1,cutoff],[recent,1,cutoff+1],[active,0,cutoff-1]]) {
    await db.prepare('INSERT INTO launches(id,day,re,data,deleted,deleted_at) VALUES(?,?,?,?,?,?)')
      .bind(fixtureId,date,admin.re,JSON.stringify(base),deleted,new Date(timestamp).toISOString()).run();
  }
  assert.equal(await purgeExpiredLaunches(db,cleanupTime),1);
  assert.equal(await purgeExpiredLaunches(db,cleanupTime),0);
  for (const [fixtureId,expected] of [[old,false],[recent,true],[active,true]]) {
    assert.equal(Boolean(await db.prepare('SELECT id FROM launches WHERE id=?').bind(fixtureId).first()),expected);
  }

  const audit = (await a('listAudit')).entries.map(event => event.action);
  for (const action of ['auth.login','launch.create','launch.update','launch.delete','launch.restore','export.exportDayXlsx']) {
    assert.ok(audit.includes(action),action);
  }
  await second('login',{re:volunteer.re,password:finalVolunteerPassword});
  const temporary = secret();
  await a('adminResetPassword',{id,newPassword:temporary});
  await second('me',{},401);
  await b('login',{re:volunteer.re,password:temporary});
  await b('logout');
  await b('me',{},401);
  await a('toggleOfficerActive',{id,active:false});
  await b('login',{re:volunteer.re,password:temporary},401);
  await db.prepare('UPDATE sessions SET expires_at=0 WHERE officer_id=?').bind(admin.id).run();
  await a('me',{},401);
  await db.prepare('UPDATE officers SET active=1,password_expires=0 WHERE id=?').bind(id).run();
  await a('login',{re:admin.re,password:finalAdminPassword});

  await db.prepare(`WITH RECURSIVE seq(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM seq WHERE i<3200)
    INSERT INTO launches(id,day,re,data) SELECT 'bulk-'||i,'2026-01-03','900999-0',
      '{"company":"2ª Cia","operation":"RDA","date":"2026-01-03","values":{"r51":1}}' FROM seq`).run();
  assert.equal((await a('getLaunchSummary',{month:'2026-01'})).groups[0].values.r51,3200);
  assert.equal((await a('listLaunches',{month:'2026-01'})).total,3200);
  const large = await a('exportMonthlyXlsx',{month:'2026-01'});
  await writeFile('test-results/amostra-3200.xlsx',Buffer.from(large.base64,'base64'));

  const employee = client();
  await employee('login',{re:volunteer.re,password:temporary});
  const lastPassword = secret();
  await employee('changePassword',{currentPassword:temporary,newPassword:lastPassword});
  await seedMap('1ª Cia',date);
  await seedMap('3ª Cia',date);
  const coverage = await employee('submitLaunch',{registro:{...base,company:'1ª Cia',bo:[{nature:'A'},{nature:'B'}],values:{r8:9}},requestKey:randomUUID()});
  assert.equal(coverage.launch.values.r8,2);
  assert.equal(coverage.launch.company,'1ª Cia');
  assert.equal((await employee('me')).user.companhia,'2ª Cia');
  const moved = await employee('submitLaunch',{registro:{...base,id:coverage.launch.id,company:'3ª Cia'},expectedVersion:1});
  assert.equal(moved.launch.company,'3ª Cia');
  assert.equal((await a('listLaunches',{month,company:'3ª Cia'})).launches[0].id,coverage.launch.id);
  const operation = await a('submitLaunch',{registro:{...moved.launch,operation:'MECS',location:'Local fictício',
    area:'Área fictícia',startTime:'08:00',endTime:'12:00'},expectedVersion:2});
  assert.equal(operation.launch.operation,'MECS');
  await employee('deleteOfficer',{id:admin.id,confirmationRe:admin.re},403);
  await a('deleteOfficer',{id:admin.id,confirmationRe:admin.re},403);
  await a('deleteOfficer',{id,confirmationRe:admin.re},400);
  const legacyId = randomUUID();
  const legacy = {...base,id:legacyId,responsavelRe:volunteer.re,responsavelNome:'POLICIAL FICTÍCIO',version:1};
  await db.prepare('INSERT INTO launches(id,day,re,data) VALUES(?,?,?,?)')
    .bind(legacy.id,date,volunteer.re,JSON.stringify(legacy)).run();
  await a('confirmRecoveryEmail',{id,email:details.email});
  await db.prepare('INSERT INTO password_recovery VALUES(?,?,?,?)').bind(id,'ticket-ficticio',Date.now(),Date.now()+60000).run();
  await a('deleteOfficer',{id,confirmationRe:volunteer.re});
  await employee('me',{},401);
  await employee('login',{re:volunteer.re,password:lastPassword},401);
  assert.equal((await a('listOfficers',{search:volunteer.re})).officers.length,0);
  await a('toggleOfficerActive',{id,active:true},404);
  assert.equal(await db.prepare('SELECT 1 FROM password_recovery WHERE officer_id=?').bind(id).first(),null);
  const tombstone = await db.prepare('SELECT active,password_hash,email,phone,deleted_at FROM officers WHERE id=?').bind(id).first();
  assert.deepEqual([tombstone.active,tombstone.password_hash,tombstone.email,tombstone.phone],[0,'','','']);
  assert.ok(tombstone.deleted_at);
  assert.equal((await db.prepare('SELECT officer_id FROM launches WHERE id=?').bind(legacyId).first()).officer_id,id);
  assert.equal((await a('listLaunches',{month})).launches.find(row=>row.id===launch.id).responsavelRe,volunteer.re);
  assert.ok((await a('listAudit')).entries.some(event=>event.action==='officer.delete' && event.subject_id===id));
  await a('saveOfficer',details);
  const replacement = client();
  await replacement('login',volunteer);
  await replacement('changePassword',{currentPassword:volunteer.password,newPassword:secret()});
  assert.equal((await replacement('listLaunches',{month})).total,0);
  const range = {start:'2025-12-31',end:'2026-01-03'};
  await unauth('listServiceOrders',range,401);
  await replacement('listServiceOrders',range,403);
  await a('listServiceOrders',range,403);
  await db.prepare("UPDATE officers SET is_owner=1 WHERE id=?").bind(admin.id).run();
  await a('listServiceOrders',{start:range.end,end:range.start},400);
  await seedMap(base.company,range.start);
  const serviceOrder = {...base,date:range.start,operation:'OS - Ordens de Serviço',osNumber:'615/03/26',
    area:'Área fictícia',startTime:'08:00',endTime:'10:00',values:{r61:12}};
  for (const osNumber of ['SEM NÚMERO','680/03','680/03/26 - NATAL','1BPTRAN-680/03/26','21787658']) {
    await a('submitLaunch',{registro:{...serviceOrder,osNumber},requestKey:randomUUID()},400);
  }
  const created = await a('submitLaunch',{registro:{...serviceOrder,osNumber:'6150326'},requestKey:randomUUID()});
  assert.equal(created.launch.osNumber,'615/03/26');
  assert.equal((await a('listLaunches',{month:'2025-12',search:'615/03/26'})).total,1);
  const orders = await a('listServiceOrders',range);
  assert.deepEqual(orders.items.map(item=>item.id),[created.launch.id]);
  await a('deleteLaunch',{id:created.launch.id,expectedVersion:1});
  assert.equal((await a('listServiceOrders',range)).items.length,0);
  const combined = {
    requestKey:randomUUID(),registro:{...base,date:range.start,values:{r61:20,r39:10,r51:5}},
    orders:[{osNumber:'6800325',startTime:'08:00',endTime:'09:00',area:'Área de teste',values:{r61:15,r39:8,r51:3}}]
  };
  const order = combined.orders[0];
  for (const invalid of [{osNumber:'680/03/25'},{osNumber:'erro'},{osNumber:'6820325',values:{r9:4}},{osNumber:'6830325',area:''}]) {
    await a('submitService',{...combined,orders:[order,{...order,...invalid}]},400);
  }
  assert.equal((await db.prepare('SELECT count(*) AS n FROM launches WHERE request_key=?').bind(combined.requestKey).first()).n,0);
  const [one,two] = await Promise.all([a('submitService',combined),a('submitService',combined)]);
  assert.equal(one.launch.id,two.launch.id);
  const saved = (await db.prepare('SELECT data FROM launches WHERE request_key LIKE ? ORDER BY length(request_key)')
    .bind(combined.requestKey+'%').all()).results.map(row=>JSON.parse(row.data));
  assert.equal(saved.length,2);
  assert.equal(saved[1].osNumber,'680/03/25');
  assert.equal(saved[1].bo.length,0);
  assert.equal(saved[1].responsavelRe,saved[0].responsavelRe);
  assert.equal((await a('listServiceOrders',range)).items.length,1);
  for (const [unit,key] of [['2ª Cia','2CIA'],['ALL','BTL'],[null,'MENSAL']]) {
    const model = (await readFile('templates/RDA_MODELO_'+key+'.xlsx')).toString('base64');
    const workbook = await assembleWorkbook({period:unit ? range.start : '2025-12',company:unit,items:saved,model});
    await writeFile('test-results/os-'+key+'.xlsx',workbook);
  }
  const changed = await a('submitLaunch',{registro:{...saved[1],values:{r61:16}},expectedVersion:1});
  assert.equal(changed.launch.values.r61,16);
  await a('deleteLaunches',{ids:saved.map(row=>row.id)});
  const multi = await a('submitService',{...combined,requestKey:randomUUID(),orders:[order,{...order,osNumber:'6810325'}]});
  assert.equal(multi.count,3);
  const both = (await a('listServiceOrders',range)).items;
  assert.equal(both.length,2);
  await a('deleteLaunches',{ids:[multi.launch.id,...both.map(row=>row.id)]});
  await db.prepare(`WITH RECURSIVE seq(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM seq WHERE i<405)
    INSERT INTO launches(id,day,re,data) SELECT 'os-'||i,?,?,? FROM seq`)
    .bind(range.end,admin.re,JSON.stringify({...serviceOrder,date:range.end})).run();
  const firstOrders = await a('listServiceOrders',range);
  assert.equal(firstOrders.items.length,400);
  const nextOrders = {...range,cursor:firstOrders.next,revision:firstOrders.revision};
  assert.equal((await a('listServiceOrders',nextOrders)).items.length,5);
  await db.prepare("UPDATE launches SET deleted=1 WHERE id='os-1'").run();
  await a('listServiceOrders',nextOrders,409);
  const newcomer={...applicant,re:'993201-0',email:'novo@policiamilitar.sp.gov.br'};
  await unauth('register',newcomer);
  const candidate=(await a('listOfficers',{search:newcomer.re})).officers[0];
  await a('saveOfficer',{...newcomer,id:candidate.id,company:'1ª Cia',role:'Policial'});
  const fresh=(await a('listOfficers',{search:newcomer.re})).officers[0];
  const approval={id:fresh.id,active:true,approveWithoutCode:true,expectedUpdatedAt:fresh.updatedAt};
  await a('toggleOfficerActive',approval,403);
  await db.prepare("UPDATE officers SET is_primary_owner=1,rank='Sd PM' WHERE id=?").bind(admin.id).run();
  await a('toggleOfficerActive',{...approval,expectedUpdatedAt:'old'},409);
  await a('toggleOfficerActive',approval);
  const approved=(await a('listOfficers',{search:newcomer.re})).officers[0];
  assert.ok(approved.active&&!approved.pendingRegistration&&!approved.lastAccess&&!approved.recoveryEmailConfirmed);
  assert.ok(await db.prepare("SELECT 1 FROM audit_logs WHERE actor_id=? AND subject_id=? AND action='officer.approve_without_code'").bind(admin.id,fresh.id).first());
  await a('toggleOfficerActive',approval,409);
  const motorDay={...other,day:'2026-01-19'};
  const fleet=['Moto','Moto','Base móvel'].map((info,i)=>({info,code:'F-'+i,active:true}));
  await a('forceCatalog',{...motorDay,save:{fleet,points:[]},version:0});
  const motorRoster=(await a('forceDay',motorDay)).roster;
  assert.ok(Array.isArray(motorRoster));
  const unit={...team,members:[admin.id],cpp:'',role:'Apoio',v:'F-0',extra:['F-1','F-2']};
  const motorSave={...assignment,day:motorDay.day,teams:[unit]};
  await a('forceSave',motorSave,400);
  await a('forceCatalog',{...force,save:{fleet,points:[{code:'CPP 03',info:'Local fictício',active:true}]},version:1});
  await a('forceSave',{...motorSave,teams:[{...unit,extra:['F-0']}]},400);
  await a('forceSave',{...motorSave,teams:[{...unit,role:'CPP'}]},400);
  await a('forceSave',{...motorSave,teams:[{...unit,role:'CPP',cpp:'CPP 03'}]});
  const motorMap=await a('forceDay',motorSave);
  assert.equal(motorMap.data.teams[0].vehicles.length,3);
  assert.equal(motorMap.data.teams[0].vehicles[0].info,'Motocicleta');
  assert.equal(motorMap.data.teams[0].address,'Local fictício');
  assert.equal(motorMap.data.teams[0].role,'CPP');
  const pop={...unit,extra:[],pop:true,v:'POP 01',from:'07:00',to:'10:00'};
  await a('forceSave',{...motorSave,version:1,teams:[unit,pop,{...pop,v:'POP 02',from:'10:00',to:'13:00'}]});
  assert.equal((await a('forceDay',motorSave)).data.teams[2].v,'POP 02');
  const bad = client();
  for (let i=0;i<8;i++) await bad('login',{re:'900996-0',password:secret()},401);
  await bad('login',{re:'900996-0',password:secret()},429);
});

