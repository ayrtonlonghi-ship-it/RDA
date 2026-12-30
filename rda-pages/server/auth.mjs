const SESSION_TIME = 8 * 60 * 60 * 1000;
const TEMP_TIME = 48 * 60 * 60 * 1000;
const ADMIN = 'Administrador';
const USER = 'Policial';
const RE = /^\d{6}-[0-9A-Z]$/;
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
const SECRET = /^[\w-]{43}$/;
const EMAIL = /^[^\s@]+@policiamilitar\.sp\.gov\.br$/i;
const authCookie = '__Host-rda-session';
const normalizeRe = value => trim(value, 40).toUpperCase().replace(/^(\d{6})([0-9A-Z])$/, '$1-$2');
const cookieHeader = (value, age) => `${authCookie}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
const officerFields = 'id,re,name,war_name,rank,company,team,email,phone,role,active,created_at,updated_at,last_access,must_change_password,recovery_email,is_owner,is_primary_owner,initial_re_password,registration_hash IS NOT NULL AS pending_registration';

function officerView(row) {
  return {
    id:row.id, re:row.re, name:row.name, warName:row.war_name, rank:row.rank, companhia:row.company,
    team:row.team, email:row.email, phone:row.phone, role:row.role, active:Boolean(row.active),
    isOwner:Boolean(row.is_owner), isPrimaryOwner:Boolean(row.is_primary_owner), firstAccessPending:Boolean(row.initial_re_password),
    mustChangePassword:Boolean(row.must_change_password), pendingRegistration:Boolean(row.pending_registration),
    recoveryEmailConfirmed:Boolean(row.recovery_email), createdAt:row.created_at,
    updatedAt:row.updated_at, lastAccess:row.last_access
  };
}

function audit(db, actor, action, subject=null) {
  return db.prepare('INSERT INTO audit_logs(actor_id,action,subject_id) VALUES(?,?,?)')
    .bind(actor,action,subject);
}

async function fingerprint(request, env, value) {
  const secret = env.RDA_RATE_SECRET;
  if (!secret && !['localhost','127.0.0.1'].includes(new URL(request.url).hostname)) {
    throw new ApiFault('Proteção de acesso ainda não configurada.',503);
  }
  const key = await crypto.subtle.importKey('raw',encoder.encode(secret || 'rda local only'),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return base64(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(value))));
}

async function limit(db, request, env, scope, max, minutes, subject) {
  const now = Date.now();
  const windowStart = Math.floor(now/(minutes*60000)) * minutes*60000;
  const fp = await fingerprint(request,env,subject ?? request.headers.get('CF-Connecting-IP') ?? 'local');
  const row = await db.prepare(`
    INSERT INTO rate_limits VALUES(?,?,?,1)
    ON CONFLICT(scope,fingerprint) DO UPDATE SET
      attempts=CASE WHEN window_start=excluded.window_start THEN min(attempts+1,?) ELSE 1 END,
      window_start=excluded.window_start
    RETURNING attempts
  `).bind(scope,fp,windowStart,max+1).first();
  if (row.attempts > max) throw new ApiFault('Muitas tentativas. Aguarde e tente novamente.',429);
  return fp;
}

async function login(db,p,request,env,headers) {
  const re = normalizeRe(p.re);
  const now = Date.now();
  await limit(db,request,env,'login-ip',600,15);
  const loginFingerprint = await limit(db,request,env,'login-re',8,15,RE.test(re) ? re : 'invalid');
  const row = RE.test(re) ? await db.prepare('SELECT * FROM officers WHERE re=?').bind(re).first() : null;
  const password = row?.initial_re_password ? normalizeRe(p.password) : p.password;
  const verified = await matchesPassword(password,row?.password_hash);
  if (!verified || !row.active || (!row.initial_re_password && row.password_expires && row.password_expires <= now)) {
    throw new ApiFault('RE ou senha inválidos. Se necessário, procure a administração.',401,'invalid_login');
  }
  if (row.initial_re_password && row.role !== USER) {
    throw new ApiFault('Use Esqueci minha senha para definir a senha deste cadastro.',403);
  }
  const token = randomSecret();
  const tokenHash = await hashToken(token);
  const lastAccess = new Date(now).toISOString();
  const [session] = await db.batch([
    db.prepare(`INSERT INTO sessions(token_hash,officer_id,created_at,expires_at)
      SELECT ?,id,?,? FROM officers WHERE id=? AND active=1 AND password_hash=?`)
      .bind(tokenHash,now,now+SESSION_TIME,row.id,row.password_hash),
    db.prepare('UPDATE officers SET last_access=? WHERE id=? AND EXISTS(SELECT 1 FROM sessions WHERE token_hash=?)')
      .bind(lastAccess,row.id,tokenHash),
    db.prepare(`INSERT INTO audit_logs(actor_id,action,subject_id)
      SELECT officer_id,'auth.login',officer_id FROM sessions WHERE token_hash=?`).bind(tokenHash),
    db.prepare('DELETE FROM sessions WHERE expires_at<?').bind(now-7*86400000),
    db.prepare('DELETE FROM rate_limits WHERE window_start<?').bind(now-86400000)
  ]);
  if (!session.meta.changes) throw new ApiFault('RE ou senha inválidos. Se necessário, procure a administração.',401,'invalid_login');
  await db.prepare("DELETE FROM rate_limits WHERE scope='login-re' AND fingerprint=?").bind(loginFingerprint).run();
  headers.set('Set-Cookie',cookieHeader(token,SESSION_TIME/1000));
  return ok({user:officerView({...row,last_access:lastAccess})});
}

async function authenticate(db,request) {
  const raw = request.headers.get('Cookie')?.split(';').map(pair => pair.trim().split('='))
    .find(([name]) => name === authCookie)?.[1];
  if (SECRET.test(raw ?? '')) {
    const token = await hashToken(raw);
    const row = await db.prepare(`SELECT officers.* FROM sessions JOIN officers ON officers.id=sessions.officer_id
      WHERE token_hash=? AND revoked_at IS NULL AND expires_at>? AND officers.active=1`).bind(token,Date.now()).first();
    if (row) return {row,user:officerView(row),token};
  }
  throw new ApiFault('Sessão expirada. Entre novamente.',401,'unauthorized');
}

function officerPhone(value) {
  if (value === undefined) return null;
  const phone = schema.normalizarTelefone(value);
  if (phone === null) throw new ApiFault('Informe um telefone com DDD e 8 ou 9 dígitos após o DDD.');
  return phone;
}

function validOfficer(p,{self=false,previousRank='',allowUnassignedTeam=false}={}) {
  const person = {
    name:trim(p.name,160).replace(/\s+/g,' ').toLocaleUpperCase('pt-BR'), email:trim(p.email,160).toLowerCase(),
    warName:trim(p.warName,80), rank:trim(p.rank,80), phone:officerPhone(p.phone)
  };
  if (person.name.length < 5 || !EMAIL.test(person.email)) {
    throw new ApiFault('Informe o nome completo e o e-mail institucional.');
  }
  if (person.rank && person.rank !== previousRank && !schema.POSTOS_PM.includes(person.rank)) {
    throw new ApiFault('Selecione um posto ou uma graduação da lista.');
  }
  if (self) return person;
  Object.assign(person,{re:normalizeRe(p.re),company:trim(p.company),team:trim(p.team),role:p.role});
  const teamValid = schema.equipesDaCompanhia(person.company).includes(person.team) || !person.team;
  if (!RE.test(person.re) || !companies.includes(person.company) ||
      !teamValid || ![ADMIN,USER].includes(person.role)) {
    throw new ApiFault(allowUnassignedTeam ? 'Verifique o RE e a companhia.' : 'Verifique o RE, a companhia e o perfil.');
  }
  return person;
}

const passwordRule = 'A senha deve ter pelo menos 8 caracteres e no máximo 512 bytes.';
const revoke = (db,id,except='') => db.prepare('UPDATE sessions SET revoked_at=? WHERE officer_id=? AND revoked_at IS NULL AND token_hash<>?')
  .bind(Date.now(),id,except);

async function registerOfficer(db,p,request,env) {
  await limit(db,request,env,'register-ip',120,15);
  const re = normalizeRe(p.re);
  if (!RE.test(re)) throw new ApiFault('Informe o RE com dígito.');
  await limit(db,request,env,'register-re',5,15,re);
  const {name,email,phone} = validOfficer({name:p.name,email:p.email,phone:p.phone},{self:true});
  if (!validPassword(p.password)) throw new ApiFault(passwordRule);
  if (p.password !== p.confirmPassword) throw new ApiFault('As senhas não conferem.');
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const registrationCode = randomSecret().slice(0,12);
  await db.batch([
    db.prepare(`INSERT INTO officers(id,re,name,company,team,email,role,active,password_hash,
      must_change_password,created_at,updated_at,registration_hash,phone)
      VALUES(?,?,?,'','',?,'Policial',0,?,0,?,?,?,?)`)
      .bind(id,re,name,email,await passwordHash(p.password),now,now,await hashToken(registrationCode),phone ?? ''),
    audit(db,null,'officer.register',id)
  ]);
  return ok({registrationCode});
}

async function importOfficers(db,p,actor) {
  if (p.confirmEmails !== true) throw new ApiFault('Confirme os e-mails institucionais antes de importar.');
  if (!Array.isArray(p.officers) || !p.officers.length || p.officers.length > 15) {
    throw new ApiFault('Importe de 1 a 15 cadastros por envio.');
  }
  const records = p.officers.map((entry,index) => {
    try {
      if (!UUID.test(entry?.id ?? '')) throw new ApiFault('Identificador de cadastro inválido.');
      return {...validOfficer({...entry,role:USER,team:''},{allowUnassignedTeam:true}),id:entry.id};
    } catch (cause) {
      if (cause instanceof ApiFault) throw new ApiFault(`Registro ${index+1}. ${cause.message}`);
      throw cause;
    }
  });
  if (new Set(records.map(person => person.re)).size !== records.length ||
      new Set(records.map(person => person.id)).size !== records.length) {
    throw new ApiFault('A lista contém REs ou cadastros repetidos.');
  }
  const now = new Date().toISOString();
  const statements = await Promise.all(records.map(async person => {
    const hash = await passwordHash(person.re);
    return [
      db.prepare(`INSERT INTO officers(id,re,name,war_name,rank,company,team,email,role,password_hash,
        created_at,updated_at,recovery_email,phone,initial_re_password)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,1) ON CONFLICT DO NOTHING RETURNING id`)
        .bind(person.id,person.re,person.name,person.warName,person.rank,person.company,person.team,person.email,person.role,
          hash,now,now,person.email,person.phone ?? ''),
      db.prepare(`INSERT INTO audit_logs(actor_id,action,subject_id) SELECT ?,'officer.import',id
        FROM officers WHERE id=? AND password_hash=?`).bind(actor,person.id,hash)
    ];
  }));
  const result = await db.batch(statements.flat());
  const missing = records.filter((_,index)=>!result[2*index].results.length);
  const retries = missing.length ? (await db.prepare(`SELECT id,re,email FROM officers
    WHERE id IN (${missing.map(()=>'?').join(',')}) AND initial_re_password=1 AND active=1`)
    .bind(...missing.map(person=>person.id)).all()).results.filter(row =>
      missing.some(person=>person.id===row.id && person.re===row.re && person.email===row.email)).map(row=>row.id) : [];
  const acknowledged = new Set(retries);
  const issued = records.filter((person,index)=>result[2*index].results.length || acknowledged.has(person.id)).map(person=>person.id);
  return ok({issued});
}

async function deleteOfficer(db,p,user,target,now) {
  if (target.id === user.id) throw new ApiFault('Use outro administrador para excluir este cadastro.',403);
  if (normalizeRe(p.confirmationRe) !== target.re) throw new ApiFault('Digite o RE do cadastro para confirmar a exclusão.');
  const [result] = await db.batch([
    db.prepare(`UPDATE officers SET re='excluido:'||id,name='Cadastro excluído',war_name='',rank='',
      company='',team='',email='',phone='',active=0,role='Policial',password_hash='',
      must_change_password=0,password_expires=NULL,recovery_email=NULL,registration_hash=NULL,initial_re_password=0,
      last_access=NULL,updated_at=?,deleted_at=? WHERE id=? AND re=? AND role=? AND deleted_at IS NULL RETURNING id`)
      .bind(now,now,target.id,target.re,target.role),
    db.prepare(`UPDATE launches SET officer_id=? WHERE re=? AND officer_id IS NULL AND public_key IS NULL
      AND EXISTS(SELECT 1 FROM officers WHERE id=? AND deleted_at=?)`).bind(target.id,target.re,target.id,now),
    db.prepare(`DELETE FROM sessions WHERE officer_id=? AND EXISTS(SELECT 1 FROM officers WHERE id=? AND deleted_at=?)`)
      .bind(target.id,target.id,now),
    db.prepare(`INSERT INTO audit_logs(actor_id,action,subject_id)
      SELECT ?,'officer.delete',id FROM officers WHERE id=? AND deleted_at=?`).bind(user.id,target.id,now)
  ]);
  if (!result.results.length) throw new ApiFault('O cadastro foi alterado. Atualize a lista e tente novamente.',409);
  return ok();
}

async function officerAction(db,p,auth,headers) {
  const {user,row,token} = auth;
  const now = new Date().toISOString();
  const {action,id} = p;
  if (action === 'logout') {
    await db.batch([db.prepare('UPDATE sessions SET revoked_at=? WHERE token_hash=?').bind(Date.now(),token),
      audit(db,user.id,'auth.logout',user.id)]);
    headers.set('Set-Cookie',cookieHeader('',0));
    return ok();
  }
  if (action === 'changePassword') {
    if (!validPassword(p.newPassword)) throw new ApiFault(passwordRule);
    const currentPassword = row.initial_re_password ? normalizeRe(p.currentPassword) : p.currentPassword;
    if (!(await matchesPassword(currentPassword,row.password_hash))) throw new ApiFault('Senha atual inválida.');
    if (row.initial_re_password && normalizeRe(p.newPassword) === user.re) {
      throw new ApiFault('Escolha uma senha diferente do seu RE.');
    }
    if (p.newPassword === currentPassword) throw new ApiFault('Escolha uma senha diferente da anterior.');
    const newHash = await passwordHash(p.newPassword);
    const [result] = await db.batch([
      db.prepare(`UPDATE officers SET password_hash=?,must_change_password=0,password_expires=NULL,updated_at=?,initial_re_password=0
        WHERE id=? AND password_hash=? AND active=1`).bind(newHash,now,user.id,row.password_hash),
      db.prepare(`UPDATE sessions SET revoked_at=? WHERE officer_id=? AND token_hash<>? AND revoked_at IS NULL
        AND EXISTS(SELECT 1 FROM officers WHERE id=? AND password_hash=?)`).bind(Date.now(),user.id,token,user.id,newHash),
      db.prepare(`INSERT INTO audit_logs(actor_id,action,subject_id)
        SELECT id,'officer.password.change',id FROM officers WHERE id=? AND password_hash=?`).bind(user.id,newHash)
    ]);
    if (!result.meta.changes) throw new ApiFault('A senha mudou durante a operação. Entre novamente.',409);
    return ok();
  }
  if (action === 'saveProfile') {
    if (p.rank !== undefined && p.rank !== row.rank) throw new ApiFault('Somente a administração pode alterar o posto ou graduação.',403);
    const person = validOfficer({...p,rank:row.rank},{self:true,previousRank:row.rank});
    await db.batch([
      db.prepare('UPDATE officers SET name=?,war_name=?,email=?,phone=coalesce(?,phone),updated_at=? WHERE id=?')
        .bind(person.name,person.warName,person.email,person.phone,now,user.id),
      audit(db,user.id,'officer.profile',user.id)
    ]);
    return ok({user:officerView(await db.prepare('SELECT '+officerFields+' FROM officers WHERE id=?').bind(user.id).first())});
  }
  if (action === 'listOfficers') {
    const counts=await db.prepare(`SELECT
      count(CASE WHEN active=0 AND registration_hash IS NOT NULL THEN 1 END) AS pendingCount,
      count(CASE WHEN active=1 AND coalesce(last_access,'')='' THEN 1 END) AS neverCount
      FROM officers WHERE deleted_at IS NULL`).first();
    if(p.countOnly)return ok(counts);
    const company = p.company === 'ALL' ? '' : trim(p.company);
    const team = trim(p.team), query = searchable(trim(p.search,160));
    const {results} = await db.prepare(`SELECT ${officerFields} FROM officers WHERE deleted_at IS NULL AND (?='' OR company=?) AND (?='' OR team=?)
      ORDER BY name,re`).bind(company,company,team,team).all();
    return ok({...counts,officers:results.filter(row => searchable(row.name+' '+row.re).includes(query)).map(officerView)});
  }
  if (action === 'importOfficers') return importOfficers(db,p,user.id);
  if (action === 'saveOfficer') {
    const target = id ? await getOfficer(db,id) : null;
    const person = validOfficer(p,{previousRank:target?.rank});
    if (p.isOwner !== undefined && typeof p.isOwner !== 'boolean') throw new ApiFault('Perfil de proprietário inválido.');
    const nextOwner = p.isOwner ?? Boolean(target?.is_owner);
    const ownerChanged = nextOwner !== Boolean(target?.is_owner);
    if ((!user.isOwner && (target?.role === ADMIN || person.role === ADMIN)) ||
        (target?.is_owner && (person.re !== target.re || (target.id !== user.id && !user.isPrimaryOwner))) ||
        (target?.is_primary_owner && !nextOwner) || (ownerChanged && !user.isPrimaryOwner)) {
      throw new ApiFault('Somente o proprietário pode gerenciar administradores.',403,'protected_owner');
    }
    if (nextOwner && (person.role !== ADMIN || (ownerChanged && (!target?.active || target.must_change_password)))) {
      throw new ApiFault('Selecione um cadastro ativo com senha pessoal para conceder o perfil Proprietário.',409);
    }
    if (target?.initial_re_password && person.role === ADMIN) {
      throw new ApiFault('O policial precisa trocar a senha inicial antes de receber acesso de administrador.',409);
    }
    if (!id) {
      if (!validPassword(p.password)) throw new ApiFault(passwordRule);
      const newId = crypto.randomUUID();
      await db.batch([
        db.prepare(`INSERT INTO officers(id,re,name,war_name,rank,company,team,email,role,password_hash,password_expires,created_at,updated_at,phone)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(newId,person.re,person.name,person.warName,person.rank,person.company,
            person.team,person.email,person.role,await passwordHash(p.password),Date.now()+TEMP_TIME,now,now,person.phone ?? ''),
        audit(db,user.id,'officer.create',newId)
      ]);
      return ok({id:newId});
    }
    if (target.re !== person.re) {
      // On first RE change, associate earlier rows with the stable officer ID.
      // A previous RE must remain reserved once it has public or legacy history.
      const existing = await db.prepare('SELECT 1 FROM launches WHERE re=? AND (officer_id IS NULL OR officer_id<>?) LIMIT 1')
        .bind(person.re,id).first();
      if (existing) throw new ApiFault('O novo RE possui histórico sem vínculo com este cadastro.',409);
    }
    const newInitialHash = target.initial_re_password && person.re !== target.re ? await passwordHash(person.re) : null;
    const changes = [
      db.prepare(`UPDATE officers SET name=?,re=?,war_name=?,rank=?,company=?,team=coalesce(?,team),email=?,role=?,phone=coalesce(?,phone),
        password_hash=coalesce(?,password_hash),updated_at=?,is_owner=?
        WHERE id=? AND updated_at=? AND role=? AND is_owner=? RETURNING id`)
        .bind(person.name,person.re,person.warName,person.rank,person.company,p.team===undefined?null:person.team,person.email,person.role,person.phone,
          newInitialHash,now,Number(nextOwner),id,target.updated_at,target.role,target.is_owner),
      db.prepare(`INSERT INTO audit_logs(actor_id,action,subject_id)
        SELECT ?,'officer.update',id FROM officers WHERE id=? AND updated_at=?`).bind(user.id,id,now)
    ];
    if (target.re !== person.re) {
      changes.push(db.prepare(`UPDATE launches SET officer_id=? WHERE officer_id IS NULL AND re=? AND public_key IS NULL
        AND EXISTS(SELECT 1 FROM officers WHERE id=? AND updated_at=?)`).bind(id,target.re,id,now));
    }
    if (target.re !== person.re || target.role !== person.role || target.company !== person.company || ownerChanged) {
      changes.push(db.prepare(`UPDATE sessions SET revoked_at=? WHERE officer_id=? AND revoked_at IS NULL
        AND EXISTS(SELECT 1 FROM officers WHERE id=? AND updated_at=?)`).bind(Date.now(),id,id,now));
    }
    if (target.role !== person.role || ownerChanged) changes.push(db.prepare(`INSERT INTO audit_logs(actor_id,action,subject_id)
      SELECT ?,'officer.permissions',id FROM officers WHERE id=? AND updated_at=?`).bind(user.id,id,now));
    const [saved] = await db.batch(changes);
    if (!saved.results.length) throw new ApiFault('O cadastro foi alterado. Atualize a lista e tente novamente.',409);
    return ok({id});
  }
  const target = await getOfficer(db,id);
  if ((target.is_owner && (target.id !== user.id || action === 'toggleOfficerActive' || action === 'deleteOfficer')) ||
      (target.role === ADMIN && !user.isOwner)) {
    throw new ApiFault('Somente o proprietário pode gerenciar administradores.',403,'protected_owner');
  }
  if (action === 'deleteOfficer') return deleteOfficer(db,p,user,target,now);
  if (action === 'confirmRecoveryEmail') {
    const email = trim(p.email,160).toLowerCase();
    if (!target.active || !EMAIL.test(email) || email !== target.email) {
      throw new ApiFault('Use o e-mail institucional atual de um cadastro ativo.');
    }
    const [change] = await db.batch([
      db.prepare('UPDATE officers SET recovery_email=?,updated_at=? WHERE id=? AND email=? AND active=1 AND role=?')
        .bind(email,now,id,email,target.role),
      db.prepare(`INSERT INTO audit_logs(actor_id,action,subject_id)
        SELECT ?,'officer.recovery_email.confirm',id FROM officers WHERE id=? AND recovery_email=? AND updated_at=?`)
        .bind(user.id,id,email,now)
    ]);
    if (!change.meta.changes) throw new ApiFault('O cadastro foi alterado. Confira o e-mail novamente.',409);
    return ok();
  }
  if (action === 'toggleOfficerActive') {
    if (typeof p.active !== 'boolean') throw new ApiFault('Informe se o acesso deve ficar ativo.');
    const direct = p.approveWithoutCode === true;
    if(direct){
      if(!user.isPrimaryOwner || !user.isOwner || user.role!==ADMIN)
        throw new ApiFault('A aprovação sem código é exclusiva do proprietário principal.',403);
      if(!p.active || target.active || !target.pending_registration || p.expectedUpdatedAt!==target.updated_at)
        throw new ApiFault('Cadastro alterado. Atualize a lista e confira os dados novamente.',409);
    }
    let registrationProof = '';
    if (p.active) {
      if (!companies.includes(target.company)) {
        throw new ApiFault('Defina a companhia no cadastro antes de ativar.');
      }
      if (target.pending_registration && !direct) {
        if (!/^[\w-]{12}$/.test(p.registrationCode ?? '')) {
          throw new ApiFault('Informe o código de cadastro recebido pelo policial.');
        }
        registrationProof = await hashToken(p.registrationCode);
      }
    }
    const [change] = await db.batch([
      db.prepare(`UPDATE officers SET active=?,updated_at=?,registration_hash=CASE WHEN ?=1 THEN NULL ELSE registration_hash END
        WHERE id=? AND updated_at=? AND active<>? AND (?=0 OR registration_hash IS NULL OR registration_hash=? OR ?=1)`)
        .bind(Number(p.active),now,Number(p.active),id,target.updated_at,Number(p.active),Number(p.active),registrationProof,Number(direct)),
      db.prepare(`UPDATE sessions SET revoked_at=? WHERE officer_id=? AND revoked_at IS NULL
        AND EXISTS(SELECT 1 FROM officers WHERE id=? AND updated_at=? AND active=?)`)
        .bind(Date.now(),id,id,now,Number(p.active)),
      db.prepare(`INSERT INTO audit_logs(actor_id,action,subject_id)
        SELECT ?,?,id FROM officers WHERE id=? AND updated_at=? AND active=?`)
        .bind(user.id,direct ? 'officer.approve_without_code' : p.active ? 'officer.activate' : 'officer.deactivate',id,now,Number(p.active))
    ]);
    if (!change.meta.changes) throw new ApiFault('Código inválido ou cadastro alterado. Confira e tente novamente.',409);
    return ok();
  }
  if (!validPassword(p.newPassword)) throw new ApiFault(passwordRule);
  const hash = await passwordHash(p.newPassword);
  const [reset] = await db.batch([
    db.prepare(`UPDATE officers SET password_hash=?,must_change_password=1,password_expires=?,updated_at=?,
      registration_hash=NULL,initial_re_password=0 WHERE id=? AND role=? AND updated_at=? RETURNING id`)
      .bind(hash,Date.now()+TEMP_TIME,now,id,target.role,target.updated_at),
    db.prepare(`UPDATE sessions SET revoked_at=? WHERE officer_id=? AND revoked_at IS NULL
      AND EXISTS(SELECT 1 FROM officers WHERE id=? AND password_hash=?)`).bind(Date.now(),id,id,hash),
    db.prepare(`INSERT INTO audit_logs(actor_id,action,subject_id) SELECT ?,'officer.password.reset',id
      FROM officers WHERE id=? AND password_hash=?`).bind(user.id,id,hash)
  ]);
  if (!reset.results.length) throw new ApiFault('O cadastro foi alterado. Atualize a lista e tente novamente.',409);
  return ok();
}

async function getOfficer(db,id) {
  const row = UUID.test(id ?? '') && await db.prepare('SELECT '+officerFields+' FROM officers WHERE id=? AND deleted_at IS NULL').bind(id).first();
  if (!row) throw new ApiFault('Cadastro não encontrado.',404);
  return row;
}
