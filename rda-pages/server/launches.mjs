const publicTeams = {
  DEJEM:{Matutino:'DEJEM Matutina',Vespertino:'DEJEM Vespertina',Noturno:'DEJEM Noturna'},
  DELEGADA:{Matutino:'DELEGADA MATUTINA',Vespertino:'DELEGADA VESPERTINA',Noturno:'DELEGADA NOTURNA'}
};
const publicTeamActivity = team => /^(DEJEM|DELEGADA)\b/i.exec(team || '')?.[1].toUpperCase();
const boKeys = ['vehicle','ticket','nature','station','bopc'];
const validTime = /^([01]\d|2[0-3]):[0-5]\d$/;
const periodFormatter = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'});
const launchSearch = launch => searchable([launch.responsavelNome,launch.responsavelRe,launch.team,launch.vehicle,
  launch.operation,launch.location,launch.area,launch.notes].join(' '));
const ownership = '(officer_id=? OR (officer_id IS NULL AND public_key IS NULL AND re=?))';

function validDate(value) {
  if (typeof value !== 'string' || !dayPattern.test(value)) return false;
  const date = new Date(value+'T12:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0,10) === value;
}

function cleanLaunch(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ApiFault('Informe os dados do lançamento.');
  const item = {};
  for (const key of ['company','date','shift','team','operation','atividade','nome','idEscala','pelotao',
    'location','area','startTime','endTime','osNumber','notes']) {
    item[key] = trim(raw[key],key === 'notes' ? 8000 : 200);
  }
  item.vehicle = trim(raw.vehicle,120).toUpperCase();
  if (!item.area) throw new ApiFault('Informe o batalhão de área / CPA.');
  item.re = normalizeRe(raw.re);
  item.idEscala = item.idEscala.toUpperCase();
  if (!validDate(item.date) || !companies.includes(item.company) || !schema.TURNOS.includes(item.shift)) {
    throw new ApiFault('Verifique a data, a companhia e o turno.');
  }
  if ([item.startTime,item.endTime].some(time => time && !validTime.test(time))) throw new ApiFault('Horário inválido.');
  const supplied = raw.values ?? {};
  if (typeof supplied !== 'object' || Array.isArray(supplied)) throw new ApiFault('Indicadores inválidos.');
  item.values = {};
  for (const [key,value] of Object.entries(supplied)) {
    if (!Object.hasOwn(metrics,key) || !Number.isFinite(value) || value < 0 || value > 1000000 ||
        (String(metrics[key].step ?? 1) === '1' && !Number.isInteger(value))) {
      throw new ApiFault('Valor inválido em um dos indicadores.');
    }
    if (value) item.values[key] = value;
  }
  if (raw.bo !== undefined && (!Array.isArray(raw.bo) || raw.bo.length > 50)) throw new ApiFault('Limite de 50 ocorrências por lançamento.');
  item.bo = (raw.bo ?? []).map(record => Object.fromEntries(boKeys.map(key => [key,trim(record?.[key],500)])));
  return item;
}

function normalizePublic(launch) {
  const team = Object.hasOwn(publicTeams,launch.atividade) && publicTeams[launch.atividade][launch.shift];
  const today = periodFormatter.format(Date.now());
  const yesterday = periodFormatter.format(Date.now()-86400000);
  if (!team || launch.nome.length < 5 || !RE.test(launch.re) || !/^[\dA-Z.\-\/_ ]{1,40}$/.test(launch.idEscala) ||
      !launch.location || !launch.startTime || !launch.endTime || ![today,yesterday].includes(launch.date)) {
    throw new ApiFault('Verifique os dados obrigatórios. O envio público aceita serviços de hoje ou de ontem.');
  }
  const legal = new Set(['r9','r15','r16','r48','r49','r51','r52','r54',
    ...consecutiveMetrics(30,35),...consecutiveMetrics(38,45),...consecutiveMetrics(61,65),
    ...consecutiveMetrics(89,91),...consecutiveMetrics(93,104),...consecutiveMetrics(106,113),'r114kg','r114un','r115','r116']);
  if (Object.keys(launch.values).some(id => !legal.has(id))) throw new ApiFault('Indicador incompatível com o formulário público.');
  launch.operation = 'RDA';
  launch.team = team;
  launch.origem = 'SEM_LOGIN';
  launch.routingVersion = 1;
}

function checkInternal(launch,user,previous) {
  if (user.role !== ADMIN && launch.date > periodFormatter.format(Date.now())) {
    throw new ApiFault('Somente administradores podem lançar datas futuras.',403);
  }
  const cfg = Object.hasOwn(schema.ATIVIDADES,launch.operation) && schema.ATIVIDADES[launch.operation];
  if (!cfg || (launch.team
      ? !schema.equipesDaCompanhia(launch.company).includes(launch.team) && launch.team !== previous?.team
      : !launch.vehicle && (!previous || Boolean(previous.vehicle)))) {
    throw new ApiFault('Confira a atividade e a viatura do serviço.');
  }
  if (launch.bo.length && schema.indicadoresEditaveis(launch.operation,launch.team).has('r8')) {
    if (launch.bo.some(record => !boKeys.some(key => record[key]))) {
      throw new ApiFault('Preencha ou remova os BOs / BOPMs em branco.');
    }
    launch.values.r8 = launch.bo.length;
  }
  if (cfg.hasOsNumber) {
    launch.osNumber = schema.numeroOS(launch.osNumber);
    if (!launch.osNumber) throw new ApiFault('Informe a OS no formato XXX/XX/XX. Coloque a descrição em Observações.');
  }
  if (launch.operation !== 'RDA' && !cfg.requiresShift3 &&
      (!(cfg.hasOsNumber ? launch.osNumber : launch.location) || !launch.startTime || !launch.endTime)) {
    throw new ApiFault('Preencha a identificação, a área e os horários da operação.');
  }
  if (launch.operation === 'RDA' && /^(DEJEM|DELEGADA)\b/i.test(launch.team)) launch.routingVersion = 1;
}

const correctionUnavailable = () => new ApiFault('Lançamento indisponível. Confira o RE, a escala e o código, ou procure a administração.',404);
const registeredOfficerSql = 'SELECT 1 FROM officers WHERE re=? AND deleted_at IS NULL';
async function publicLoginRequired(db,re) {
  return Boolean(await db.prepare(registeredOfficerSql).bind(re).first());
}
const publicKeyOf = (re,scale) => JSON.stringify([re,scale]);

async function publicIdentity(p) {
  if (typeof p.correctionCode !== 'string' || !SECRET.test(p.correctionCode)) throw correctionUnavailable();
  return {
    key:publicKeyOf(normalizeRe(p.re),trim(p.idEscala,40).toUpperCase()),
    hash:await hashToken(p.correctionCode)
  };
}

async function findPublic(db,p) {
  const credentials = await publicIdentity(p);
  const row = await db.prepare(`SELECT data FROM launches WHERE public_key=? AND correction_hash=?
    AND correction_expires>? AND deleted=0`).bind(credentials.key,credentials.hash,Date.now()).first();
  if (!row) throw correctionUnavailable();
  return ok({launch:JSON.parse(row.data)});
}

async function storeLaunch(db,p,user) {
  const raw = p.registro;
  const launch = cleanLaunch(raw);
  const now = Date.now();
  const dateTime = new Date(now).toISOString();
  const target = user ? raw.id : p.correcao?.id;
  if (target && (typeof target !== 'string' || !UUID.test(target))) throw new ApiFault('O identificador do lançamento é inválido.');
  let credentials;
  if (!user) {
    normalizePublic(launch);
    credentials = await publicIdentity({...launch,correctionCode:p.correctionCode});
  }
  if (target) {
    const prior = await db.prepare('SELECT * FROM launches WHERE id=? AND deleted=0').bind(target).first();
    const previous = prior && JSON.parse(prior.data);
    let reclassified = false;
    if (!user) {
      if (!prior || prior.public_key !== credentials.key || prior.correction_hash !== credentials.hash ||
          !(prior.correction_expires > now)) throw correctionUnavailable();
    } else {
      const owner = prior?.officer_id === user.id ||
        (prior?.officer_id === null && !prior?.public_key && prior?.re === user.re);
      if (!prior || (user.role !== ADMIN && (!owner || !(now-Date.parse(previous.createdAt)<86400000)))) {
        throw new ApiFault('Lançamento indisponível para edição.',404);
      }
      if (user.role !== ADMIN && (launch.operation !== previous.operation ||
          (publicTeamActivity(launch.team) && launch.team !== previous.team))) {
        throw new ApiFault('Somente administradores podem alterar o tipo de atividade.',403);
      }
      if (prior.public_key) {
        for (const key of ['re','idEscala','nome','atividade','pelotao','origem']) {
          launch[key] = previous[key];
        }
      }
      reclassified = launch.operation !== previous.operation ||
        (launch.operation === 'RDA' && publicTeamActivity(launch.team) !== publicTeamActivity(previous.team));
      if (reclassified && publicTeamActivity(launch.team) && launch.operation !== 'RDA') {
        throw new ApiFault('Selecione a equipe da nova atividade.');
      }
      checkInternal(launch,user,reclassified ? null : previous);
      if(!prior.public_key){
        if(user.role!==ADMIN)await validateAssignment(db,user.id,launch,raw,previous);
        else if(previous.manualVehicle)launch.manualVehicle=true;
        else if(previous.assignmentId && previous.vehicle===launch.vehicle && previous.date===launch.date && previous.company===launch.company)
          launch.assignmentId=previous.assignmentId;
      }
      if (reclassified) {
        const allowed = schema.indicadoresEditaveis(launch.operation,launch.team);
        launch.values = Object.fromEntries(Object.entries(launch.values).filter(([id])=>allowed.has(id)));
        if (!schema.ATIVIDADES[launch.operation].hasOsNumber) launch.osNumber = '';
      } else if (prior.public_key && launch.operation === 'RDA' && publicTeamActivity(launch.team)) {
        launch.team = publicTeams[publicTeamActivity(launch.team)]?.[launch.shift] || launch.team;
        launch.routingVersion = previous.routingVersion ?? launch.routingVersion;
      }
    }
    const version = Number(previous.version) || 1;
    if (p.expectedVersion !== version) throw new ApiFault('O lançamento mudou. Abra a versão atual antes de corrigir.',409,'stale_launch');
    Object.assign(launch,{
      id:prior.id, createdAt:previous.createdAt, updatedAt:dateTime, updatedBy:user?.id ?? null,
      responsavelRe:previous.responsavelRe, responsavelNome:previous.responsavelNome, protocolo:previous.protocolo,
      version:version+1
    });
    const result = await db.prepare(`UPDATE launches SET day=?,data=?,updated_at=?,updated_by=?,search_text=?,
      correction_expires=CASE WHEN ?=1 THEN 0 ELSE correction_expires END
      WHERE id=? AND deleted=0 AND data=? AND (?=1 OR correction_expires>?)`)
      .bind(launch.date,JSON.stringify(launch),dateTime,user?.id ?? null,launchSearch(launch),
        Number(reclassified && Boolean(prior.public_key)),target,prior.data,Number(Boolean(user)),now).run();
    if (!result.meta.changes) throw new ApiFault('O lançamento mudou. Abra a versão atual antes de corrigir.',409,'stale_launch');
    return ok({launch:user ? await authenticatedLaunchView(db,target) : launch,corrigido:true});
  }

  const requestKey = p.requestKey;
  if (user) {
    checkInternal(launch,user);
    await validateAssignment(db,user.id,launch,raw);
    if (typeof requestKey !== 'string' || !UUID.test(requestKey)) throw new ApiFault('Identificador de envio inválido.');
    for (const key of ['re','idEscala','nome','atividade','pelotao']) delete launch[key];
  }
  launch.id = crypto.randomUUID();
  launch.createdAt = dateTime;
  launch.updatedAt = dateTime;
  launch.responsavelRe = user?.re ?? launch.re;
  launch.responsavelNome = user?.name ?? launch.nome;
  launch.version = 1;
  if (!user) launch.protocolo = 'RDA-'+launch.id.slice(0,8).toUpperCase();
  const result = await db.prepare(`INSERT INTO launches(id,day,re,public_key,data,officer_id,updated_at,updated_by,
      correction_hash,correction_expires,request_key,search_text)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ?=1 OR NOT EXISTS (${registeredOfficerSql})
      ON CONFLICT DO NOTHING`)
    .bind(launch.id,launch.date,launch.responsavelRe,credentials?.key ?? null,JSON.stringify(launch),user?.id ?? null,
      dateTime,user?.id ?? null,credentials?.hash ?? null,credentials ? now+48*3600000 : null,
      user ? requestKey : null,launchSearch(launch),Number(Boolean(user)),launch.responsavelRe).run();
  if (result.meta.changes) return ok({launch:user ? {...launch,responsavelTelefone:user.phone || ''} : launch});
  if (!user) {
    const replay = await db.prepare('SELECT data FROM launches WHERE public_key=? AND correction_hash=? AND correction_expires>? AND deleted=0')
      .bind(credentials.key,credentials.hash,now).first();
    if (replay) return ok({launch:JSON.parse(replay.data)});
    if (await publicLoginRequired(db,launch.re)) {
      throw new ApiFault('Este RE já possui cadastro no RDA. Entre no sistema para lançar o serviço.',403,'login_required');
    }
    throw new ApiFault('O envio não pôde ser confirmado. Se já o registrou, use o código de correção ou procure a administração.',409);
  }
  const replay = await db.prepare(`SELECT ${launchViewFields} FROM launches WHERE officer_id=? AND request_key=?`).bind(user.id,requestKey).first();
  if (replay) return ok({launch:launchView(replay)});
  throw new ApiFault('Não foi possível confirmar o lançamento.',409);
}

async function setLaunchDeleted(db,p,user) {
  const restoring = p.action === 'restoreLaunch';
  const ids = p.action === 'deleteLaunches' ? p.ids : [p.id];
  if (!Array.isArray(ids) || !ids.length || ids.length > 50 || ids.some(id => typeof id !== 'string' || !UUID.test(id))) {
    throw new ApiFault('Selecione de 1 a 50 lançamentos válidos.');
  }
  const desired = Number(!restoring);
  const owned = user.role !== ADMIN ? " AND "+ownership+" AND julianday(json_extract(data,'$.createdAt'))>julianday(?)" : '';
  const args = user.role !== ADMIN ? [user.id,user.re,new Date(Date.now()-86400000).toISOString()] : [];
  const now = new Date().toISOString();
  const {results} = await db.prepare(`UPDATE launches SET deleted=?,updated_at=?,updated_by=?
    WHERE deleted<>? AND id IN (${ids.map(() => '?').join(',')})${owned} RETURNING id`)
    .bind(desired,now,user.id,desired,...ids,...args).all();
  if (!results.length) throw new ApiFault('Lançamento indisponível para esta operação.',404);
  return ok({count:results.length});
}

// One statement for the entire shift. Each row remains a normal, independently editable launch.
async function storeService(db,p,user) {
  const base = cleanLaunch(p.registro);
  if (p.registro.id || base.operation !== 'RDA' || publicTeamActivity(base.team) ||
      typeof p.requestKey !== 'string' || !UUID.test(p.requestKey) ||
      !Array.isArray(p.orders) || !p.orders.length) throw new ApiFault('Confira o serviço e as ordens informadas.');
  checkInternal(base,user);
  await validateAssignment(db,user.id,base,p.registro);
  for (const key of ['re','idEscala','nome','atividade','pelotao']) delete base[key];
  base.osNumber = '';
  const operation = 'OS - Ordens de Serviço';
  const allowed = schema.indicadoresEditaveis(operation,base.team);
  const seen = new Set();
  const rows = [base];
  for (const order of p.orders) {
    const {company,date,shift,vehicle,team} = base;
    const item = cleanLaunch({company,date,shift,vehicle,team,operation,area:order?.area,
      startTime:order?.startTime,endTime:order?.endTime,osNumber:order?.osNumber,values:order?.values});
    checkInternal(item,user);
    item.assignmentId=base.assignmentId;
    if(base.manualVehicle)item.manualVehicle=true;
    if (seen.has(item.osNumber)) throw new ApiFault('OS repetida. Agrupe os resultados da mesma ordem.');
    if (Object.keys(item.values).some(id=>!allowed.has(id))) throw new ApiFault('Indicador incompatível com a OS.');
    seen.add(item.osNumber);
    rows.push(item);
  }
  const fingerprint = await hashToken(JSON.stringify(rows));
  const now = new Date().toISOString();
  const entries = rows.map((row,i)=>{
    Object.assign(row,{id:crypto.randomUUID(),createdAt:now,updatedAt:now,version:1,
      responsavelRe:user.re,responsavelNome:user.name});
    return {data:JSON.stringify(row),search:launchSearch(row),id:row.id,
      key:i ? p.requestKey+':'+i+':'+fingerprint : p.requestKey};
  });
  const result = await db.prepare(`INSERT INTO launches(id,day,re,data,officer_id,updated_at,updated_by,request_key,search_text)
    SELECT json_extract(value,'$.id'),?,?,json_extract(value,'$.data'),?,?,?,
      json_extract(value,'$.key'),json_extract(value,'$.search') FROM json_each(?)
    WHERE NOT EXISTS (SELECT 1 FROM launches WHERE officer_id=? AND request_key=?)`)
    .bind(base.date,user.re,user.id,now,user.id,JSON.stringify(entries),user.id,p.requestKey).run();
  if (result.meta.changes) return ok({launch:{...base,responsavelTelefone:user.phone || ''},count:rows.length});
  const prior = await db.prepare('SELECT data FROM launches WHERE officer_id=? AND request_key=?')
    .bind(user.id,entries[1].key).first();
  if (!prior) throw new ApiFault('Já houve outro envio. Confira Lançamentos antes de enviar novamente.',409);
  const replay = await db.prepare('SELECT data FROM launches WHERE officer_id=? AND request_key=?').bind(user.id,p.requestKey).first();
  if (!replay) throw new ApiFault('Confira o envio em Lançamentos.',409);
  return ok({launch:JSON.parse(replay.data),count:rows.length});
}
