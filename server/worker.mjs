const ADMIN = 'Administrador';
const accounts = {
  '000000-0': {re:'000000-0', name:'Administração de teste', role:ADMIN, team:'ALFA', companhia:'2ª Cia', active:true},
  '000001-0': {re:'000001-0', name:'Policial de teste', role:'Policial', team:'ALFA', companhia:'2ª Cia', active:true}
};
const session = {Administrador:accounts['000000-0'], Policial:accounts['000001-0']};
const downloads = new Set(['exportDayXlsx','exportMonthlyXlsx','exportDayCsv','exportMonthCsv']);
const adminOnly = new Set([...downloads,'listDailySheets','listOfficers','getMonthlyInfo']);
const dayPattern = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const ok = data => ({ok:true,...data});
const error = (erro, code) => ({ok:false, erro, code});
const trim = (value, size=200) => typeof value === 'string' ? value.trim().slice(0,size) : '';
const base64 = bytes => {
  let binary = '';
  for (let offset=0; offset<bytes.length; offset+=8192) binary += String.fromCharCode(...bytes.subarray(offset,offset+8192));
  return btoa(binary);
};
const fromBase64 = source => Uint8Array.from(atob(source), char => char.charCodeAt(0));
const hashToken = async token => base64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))));

function cleanItem(input) {
  const item = {};
  for (const key of ['company','date','shift','team','operation','atividade','nome','re','idEscala','pelotao','location','area','startTime','endTime','osNumber','notes']) {
    item[key] = trim(input[key],key === 'notes' ? 2000 : 200);
  }
  item.values = Object.fromEntries(Object.entries(input.values ?? {}).slice(0,250).filter(([key,value]) => /^\w{1,64}$/.test(key) && Number.isFinite(value) && value >= 0 && value <= 1000000));
  item.bo = Array.isArray(input.bo) ? input.bo.slice(0,50).map(record =>
    Object.fromEntries(['vehicle','ticket','nature','station','bopc'].map(key => [key,trim(record?.[key])]))
  ) : [];
  item.version = Number.isInteger(input.version) ? input.version : 1;
  item.routingVersion = input.routingVersion === 1 ? 1 : undefined;
  return item;
}

async function storeLaunch(db, payload, user) {
  const raw = payload.registro ?? {};
  const launch = cleanItem(raw);
  if (!dayPattern.test(launch.date) || !launch.company || !launch.shift || !(user ? launch.operation && launch.team : launch.atividade && launch.nome && /^\d{6}-[0-9A-Z]$/.test(launch.re) && launch.idEscala)) {
    return error('Preencha os dados obrigatórios do lançamento.');
  }
  const publicKey = user ? null : JSON.stringify([launch.re,launch.idEscala]);
  const target = trim(user ? raw.id : payload.correcao?.id,64);
  if (target) {
    const prior = await db.prepare('SELECT * FROM launches WHERE id=? AND deleted=0').bind(target).first();
    const previous = prior && JSON.parse(prior.data);
    const canEdit = user
      ? prior && (user.role === ADMIN || (prior.re === user.re && Date.now() - Date.parse(previous.createdAt) < 86400000))
      : prior && prior.public_key === publicKey;
    if (!canEdit) return error('Lançamento indisponível para edição.');
    launch.id = prior.id;
    launch.createdAt = previous.createdAt;
    launch.responsavelRe = previous.responsavelRe;
    launch.responsavelNome = previous.responsavelNome;
    launch.protocolo = previous.protocolo;
    if (user && prior.public_key) {
      for (const key of ['re','idEscala','nome','atividade','pelotao']) launch[key] = previous[key];
    }
    await db.prepare('UPDATE launches SET day=?, data=? WHERE id=? AND deleted=0').bind(launch.date,JSON.stringify(launch),target).run();
    return ok({launch,corrigido:true});
  }
  launch.id = crypto.randomUUID();
  launch.createdAt = new Date().toISOString();
  launch.responsavelRe = user?.re ?? launch.re;
  launch.responsavelNome = user?.name ?? launch.nome;
  if (!user) {
    launch.protocolo = 'TESTE-' + launch.id.slice(0,8).toUpperCase();
    launch.operation = launch.atividade;
    launch.team = launch.pelotao || launch.atividade;
  }
  const result = await db.prepare('INSERT OR IGNORE INTO launches(id,day,re,public_key,data) VALUES(?,?,?,?,?)')
    .bind(launch.id,launch.date,launch.responsavelRe,publicKey,JSON.stringify(launch)).run();
  return result.meta.changes ? ok({launch}) : error('Já existe lançamento para esse RE e escala. Use Corrigir meu lançamento.');
}

async function api(p, db) {
  const {action} = p;
  if (action === 'publicFindDejemDelegada') {
    const key = JSON.stringify([trim(p.re),trim(p.idEscala)]);
    const row = await db.prepare('SELECT data FROM launches WHERE public_key=? AND deleted=0').bind(key).first();
    return row ? ok({launch:JSON.parse(row.data)}) : error('Lançamento de teste não encontrado.');
  }
  if (action === 'publicSubmitDejemDelegada') return storeLaunch(db,p,null);
  if (action === 'login') {
    const user = Object.hasOwn(accounts,p.re) ? accounts[p.re] : undefined;
    if (!user || p.password !== 'rda-teste') return error('RE ou senha de teste inválidos.');
    const token = crypto.randomUUID();
    await db.batch([
      db.prepare('DELETE FROM sessions WHERE expires<=?').bind(Date.now()),
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hashToken(token),user.role,Date.now()+28800000)
    ]);
    return ok({user,token});
  }
  if (typeof p.token !== 'string' || p.token.length !== 36) return error('Sessão inválida. Entre novamente.','unauthorized');
  const token = await hashToken(p.token);
  const row = await db.prepare('SELECT role FROM sessions WHERE token=? AND expires>?').bind(token,Date.now()).first();
  if (!row) return error('Sessão expirada. Entre novamente.','unauthorized');
  const user = session[row.role];
  if (adminOnly.has(action) && user.role !== ADMIN) return error('Acesso restrito à administração.');
  if (downloads.has(action)) return exportData(db, p);
  switch(action) {
    case 'me': return ok({user});
    case 'logout': await db.prepare('DELETE FROM sessions WHERE token=?').bind(token).run(); return ok();
    case 'listCompanies': case 'getMonthlyInfo': return ok();
    case 'listOfficers': return ok({officers:Object.values(accounts).map(item => ({...item,id:item.re}))});
    case 'submitLaunch': return storeLaunch(db,p,user);
    case 'deleteLaunch': {
      const result = await db.prepare('UPDATE launches SET deleted=1 WHERE id=? AND deleted=0 AND (?=1 OR re=?)')
        .bind(trim(p.id,64),Number(user.role === ADMIN),user.re).run();
      return result.meta.changes ? ok() : error('Lançamento indisponível para exclusão.');
    }
    case 'listLaunches': {
      const records = await listByPeriod(db,p.month,user.role === ADMIN ? '' : user.re);
      return ok({launches:records});
    }
    case 'listDailySheets': {
      const records = await listByPeriod(db,p.month);
      const counts = new Map();
      for (const item of records) {
        if (!item.deleted && (!p.company || item.company === p.company)) counts.set(item.date,(counts.get(item.date) || 0)+1);
      }
      return ok({days:[...counts].map(([date,totalCount]) => ({date,totalCount}))});
    }
    default: return error('Ação indisponível no laboratório.');
  }
}

async function listByPeriod(db, period, re='') {
  if (!monthPattern.test(period) && !dayPattern.test(period)) return [];
  const query = 'SELECT data, deleted FROM launches WHERE day >= ? AND day < ?';
  const max = period+'~';
  const statement = re
    ? db.prepare(query+' AND re=? ORDER BY day DESC LIMIT 3000').bind(period,max,re)
    : db.prepare(query+' ORDER BY day DESC LIMIT 3000').bind(period,max);
  return (await statement.all()).results.map(row => ({...JSON.parse(row.data),deleted:Boolean(row.deleted)}));
}

export default {
  async fetch(request,env) {
    const url = new URL(request.url);
    if (url.pathname === '/api' && request.method === 'POST') {
      if (request.headers.get('Origin') !== url.origin) return new Response(null,{status:403});
      let reply;
      const started = performance.now();
      try {
        const body = await request.text();
        reply = body.length > 65000 ? error('Lançamento muito grande.') : await api(JSON.parse(body),env.DB);
      } catch (cause) {
        console.error('RDA lab request failed',cause.message);
        reply = error('O banco de testes não concluiu a operação.');
      }
      return Response.json(reply,{headers:{'Cache-Control':'no-store','Server-Timing':'app;dur='+(performance.now()-started).toFixed(1)}});
    }
    const asset = Object.hasOwn(assets,url.pathname) && assets[url.pathname];
    if (!asset || !['GET','HEAD'].includes(request.method)) return new Response('Página não encontrada.',{status:404});
    return new Response(request.method === 'HEAD' ? null : fromBase64(asset[1]),{headers:{'Content-Type':asset[0],'X-Content-Type-Options':'nosniff'}});
  }
};

