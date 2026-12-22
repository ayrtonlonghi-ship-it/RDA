import assert from 'node:assert/strict';
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import test from 'node:test';
import {setTimeout} from 'node:timers/promises';
import {runInNewContext} from 'node:vm';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {passwordHash} from '../server/password.mjs';

test('recuperação envia somente ao e-mail confirmado e consome o código uma vez', async t => {
  const secret = randomBytes(32).toString('hex');
  const origin = 'http://127.0.0.1';
  const mailUrl = 'https://script.google.com/macros/s/fixture/exec';
  const mailbox = [];
  const properties = new Map([['RDA_MAIL_KEY',secret]]);
  const hmac = (key,body) => createHmac('sha256',key).update(body).digest('hex');
  const relay = runInNewContext(await readFile('scripts/recovery-mail.gs','utf8')+'\ndoPost',{
    Utilities:{Charset:{UTF_8:'UTF-8'},computeHmacSha256Signature:(body,key)=>[...Buffer.from(hmac(key,body),'hex')]},
    MailApp:{getRemainingDailyQuota:()=>100,sendEmail:message=>mailbox.push(message)},
    PropertiesService:{getScriptProperties:()=>({
      getProperty:key=>properties.get(key),setProperty:(key,val)=>properties.set(key,val),
      getProperties:()=>Object.fromEntries(properties),deleteProperty:key=>properties.delete(key)
    })},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:json=>({setMimeType:()=>JSON.parse(json)})},
    console
  });
  const callRelay = body => relay({postData:{contents:body}});
  assert.equal(callRelay('{}').sent,false);
  let packet;
  const mf = new Miniflare(convertV4MiniflareOptions({
    scriptPath:'pages-dist/_worker.js',modules:true,compatibilityDate:'2026-06-01',d1Databases:{DB:'recovery-test'},
    bindings:{RDA_RATE_SECRET:secret,RDA_MAIL_KEY:secret,RDA_MAIL_URL:mailUrl},
    outboundService:async request => {
      assert.equal(request.url,mailUrl);
      packet = await request.text();
      return Response.json(callRelay(packet));
    }
  }));
  t.after(()=>mf.dispose());
  const db = await mf.getD1Database('DB');
  for (const file of (await readdir('migrations')).filter(name=>name.endsWith('.sql')).sort()) {
    const migration = (await readFile('migrations/'+file,'utf8')).replace(/^-->.*$/gm,'').trim();
    await db.batch(migration.split(/;\r?\n(?=\s*(?:CREATE|ALTER|INSERT|UPDATE|DROP)\b)/).map(sql=>db.prepare(sql)));
  }
  const re = '900994-0', adminRe = '900995-0';
  const email = 'teste-recuperacao@policiamilitar.sp.gov.br';
  const password = 'SenhaTeste123';
  const newPassword = 'SenhaNova321';
  const id = randomUUID(), adminId = randomUUID(), now = new Date().toISOString();
  for (const [uid,reg,address,role] of [[id,re,email,'Policial'],[adminId,adminRe,'administrador@policiamilitar.sp.gov.br','Administrador']]) {
    await db.prepare(`INSERT INTO officers(id,re,name,email,company,team,role,password_hash,must_change_password,created_at,updated_at)
      VALUES(?,?,?,?,'2ª Cia','ADM',?,?,0,?,?)`).bind(uid,reg,'PESSOA FICTÍCIA',address,role,await passwordHash(password),now,now).run();
  }
  await db.prepare('UPDATE officers SET is_owner=1,is_primary_owner=1 WHERE id=?').bind(adminId).run();
  function client() {
    let cookie = '';
    return async (action, data={}, expected) => {
      const res = await mf.dispatchFetch(origin+'/api',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},
        body:JSON.stringify({action,...data})});
      const body = await res.json();
      if (expected) assert.equal(res.status,expected,JSON.stringify({action,body}));
      if (res.headers.has('Set-Cookie')) cookie=res.headers.get('Set-Cookie').split(';')[0];
      return {status:res.status,body};
    };
  }
  const anon = client(), admin = client(), officer = client();
  const missing = await anon('requestPasswordReset',{re:'900990-0'},200);
  assert.deepEqual(await anon('requestPasswordReset',{re},200),missing);
  assert.equal(mailbox.length,0);
  await officer('login',{re,password},200);
  await officer('confirmRecoveryEmail',{id,email},403);
  await admin('login',{re:adminRe,password},200);
  await admin('confirmRecoveryEmail',{id,email:'outro@policiamilitar.sp.gov.br'},400);
  await admin('confirmRecoveryEmail',{id,email},200);
  assert.deepEqual(await anon('requestPasswordReset',{re,email:'externo@example.com'},200),missing);
  for (let i=0; !mailbox.length && i<25; i++) await setTimeout(100);
  assert.equal(mailbox.length,1);
  assert.equal(mailbox[0].to,email);
  const code = /senha do RDA é ([A-F0-9]{10})/.exec(mailbox[0].body)?.[1];
  assert.ok(code);
  assert.equal(callRelay(packet).sent,false);
  assert.equal(mailbox.length,1);
  assert.notEqual((await db.prepare('SELECT code_hash FROM password_recovery WHERE officer_id=?').bind(id).first()).code_hash,code);
  const reset = {re,code,newPassword,confirmPassword:newPassword};
  await anon('confirmPasswordReset',{...reset,code:'F'.repeat(10)},400);
  const results = await Promise.all([anon('confirmPasswordReset',reset),anon('confirmPasswordReset',reset)]);
  assert.deepEqual(results.map(result=>result.status).sort(),[200,400]);
  await officer('me',{},401);
  await officer('login',{re,password},401);
  await officer('login',{re,password:newPassword},200);
  await officer('saveProfile',{name:'PESSOA FICTÍCIA',email:'novo@policiamilitar.sp.gov.br'},200);
  assert.equal((await officer('me',{},200)).body.user.recoveryEmailConfirmed,false);

  const temporary = 'A1b2c3d4e5f6';
  const batch = [1,2].map(i=>({id:randomUUID(),re:'90098'+i+'-0',name:'Policial fictício '+i,
    email:'importacao'+i+'@policiamilitar.sp.gov.br',company:'2ª Cia',password:temporary,
    warName:'TESTE '+i,rank:'Sd PM',phone:i===1 ? '(81) 8765-1234' : '+55 (55) 3456-1234',role:i===1 ? 'Policial' : 'Administrador'}));
  await officer('importOfficers',{officers:batch},403);
  await admin('importOfficers',{officers:batch},400);
  await admin('importOfficers',{officers:[batch[0],{...batch[1],re:batch[0].re}],confirmEmails:true},400);
  assert.deepEqual((await admin('importOfficers',{officers:batch,confirmEmails:true,confirmAdministrators:true},200)).body.issued,batch.map(row=>row.id));
  assert.deepEqual((await admin('importOfficers',{officers:batch,confirmEmails:true},200)).body.issued,batch.map(row=>row.id));
  assert.deepEqual((await admin('importOfficers',{officers:[{...batch[0],id:randomUUID()}],confirmEmails:true},200)).body.issued,[]);
  assert.deepEqual((await admin('importOfficers',{officers:[{...batch[0],id:randomUUID(),re:'900989-0'}],confirmEmails:true},200)).body.issued,[]);
  const imported = client();
  const {re: importedRe} = batch[0];
  assert.equal((await db.prepare('SELECT password_expires FROM officers WHERE id=?').bind(batch[0].id).first()).password_expires,null);
  const expired = Date.now()-1000;
  await db.prepare('UPDATE officers SET password_expires=? WHERE id=?').bind(expired,batch[0].id).run();
  await imported('login',{re:importedRe,password:temporary},401);
  const firstAccess = (await imported('login',{re:importedRe,password:importedRe},200)).body.user;
  assert.equal(firstAccess.mustChangePassword,true);
  assert.equal(firstAccess.firstAccessPending,true);
  await imported('listLaunches',{month:'2026-12'},403);
  await imported('changePassword',{currentPassword:importedRe,newPassword:importedRe.replace('-','')},400);
  await imported('changePassword',{currentPassword:importedRe,newPassword},200);
  assert.equal((await imported('me',{},200)).body.user.firstAccessPending,false);
  await imported('listLaunches',{month:'2026-12'},200);
  await client()('login',{re:importedRe,password:importedRe},401);
  assert.equal(mailbox.length,1);
  const importedUser = (await imported('login',{re:importedRe,password:newPassword},200)).body.user;
  assert.equal(importedUser.role,'Policial');
  assert.equal(importedUser.name,'POLICIAL FICTÍCIO 1');
  assert.equal(importedUser.warName,'TESTE 1');
  assert.equal(importedUser.rank,'Sd PM');
  assert.equal(importedUser.phone,'558187651234');
  assert.equal((await db.prepare('SELECT phone FROM officers WHERE id=?').bind(batch[1].id).first()).phone,'555534561234');
  assert.equal(importedUser.team,'');
  await admin('saveOfficer',{...batch[0],team:'ADM',role:'Policial'},200);
  assert.equal((await db.prepare('SELECT role FROM officers WHERE id=?').bind(batch[1].id).first()).role,'Policial');
  await officer('saveOfficer',{...batch[1],team:'ADM',role:'Administrador'},403);
  await admin('saveOfficer',{...batch[1],team:'ADM',role:'Administrador'},409);
  await admin('adminResetPassword',{id:batch[1].id,newPassword:temporary},200);
  const expiry = (await db.prepare('SELECT password_expires FROM officers WHERE id=?').bind(batch[1].id).first()).password_expires;
  assert.ok(expiry>Date.now());
  await db.prepare('UPDATE officers SET password_expires=? WHERE id=?').bind(expired,batch[1].id).run();
  await client()('login',{re:batch[1].re,password:temporary},401);
  await db.prepare('UPDATE officers SET password_expires=? WHERE id=?').bind(expiry,batch[1].id).run();
  await admin('saveOfficer',{...batch[1],team:'ADM',role:'Administrador'},200);
  const otherAdmin = client();
  assert.equal((await otherAdmin('login',{re:batch[1].re,password:temporary},200)).body.user.role,'Administrador');
  await otherAdmin('changePassword',{currentPassword:temporary,newPassword},200);
  await otherAdmin('toggleOfficerActive',{id:adminId,active:false},403);
  await otherAdmin('adminResetPassword',{id:adminId,newPassword:temporary},403);
  await otherAdmin('saveOfficer',{...batch[0],team:'ADM',role:'Administrador'},403);
  await otherAdmin('saveOfficer',{...batch[0],team:'ADM',role:'Administrador',isOwner:true},403);
  await admin('saveOfficer',{...batch[1],team:'ADM',role:'Administrador',isOwner:true},200);
  await otherAdmin('me',{},401);
  const coOwner = (await otherAdmin('login',{re:batch[1].re,password:newPassword},200)).body.user;
  assert.equal(coOwner.isOwner,true);
  assert.equal(coOwner.isPrimaryOwner,false);
  assert.equal((await admin('me',{},200)).body.user.isPrimaryOwner,true);
  await otherAdmin('saveOfficer',{...batch[0],team:'ADM',role:'Administrador',isOwner:true},403);
  await admin('saveOfficer',{...batch[1],team:'ADM',role:'Administrador',isOwner:false},200);
  await otherAdmin('me',{},401);
  assert.equal((await otherAdmin('login',{re:batch[1].re,password:newPassword},200)).body.user.isOwner,false);
  assert.equal(importedUser.mustChangePassword,false);
  assert.equal(importedUser.recoveryEmailConfirmed,true);
  await imported('listLaunches',{month:'2026-12'},200);
});
