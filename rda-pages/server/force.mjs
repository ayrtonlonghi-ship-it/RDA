// The catalog and each company/day have independent optimistic revisions.
const forceCatalogKey = '@catalog';
const forceRoles = ['Apoio','Revezamento','Saturação','CPP'];
const forceRegimes = ['12x36','5x2','Dejem','Delegada','Intermediário'];
function forceText(value,max,optional=false){
  const s=typeof value==='string'?value.trim():'';
  if ((!s&&!optional)||s.length>max||/[\x00-\x1f]/.test(s)) throw new ApiFault('Confira os campos e o tamanho dos textos do mapa.');
  return s;
}
function cleanCatalog(raw){
  const result={};
  for(const type of ['fleet','points']){
    const list=raw?.[type], seen=new Set();
    if(!Array.isArray(list)) throw new ApiFault('Cadastro inválido.');
    result[type]=list.map(entry=>{
      const code=forceText(entry?.code,24).toUpperCase(), info=forceText(entry?.info,200);
      const key=code.replace(/[^A-Z0-9]/g,'');
      if(!key||seen.has(key)||typeof entry.active!=='boolean'||(type==='fleet'?
        !['Guincho','Viatura','Moto','Motocicleta','Base móvel'].includes(info):!/^CPP (?:0[1-9]|[1-9]\d{1,4})$/.test(code)))
        throw new ApiFault('Confira prefixos, tipos e números de CPP. Não repita códigos.');
      seen.add(key);
      return {code,info:type==='fleet'&&info==='Moto'?'Motocicleta':info,active:entry.active};
    });
  }
  return result;
}
async function forceRead(db,company,day){
  const row=await db.prepare('SELECT version,data FROM force_maps WHERE company=? AND day=?').bind(company,day).first();
  const data=row?JSON.parse(row.data):day===forceCatalogKey?{fleet:[],points:[]}:{brief:'',teams:[]};
  for(const v of data.fleet||[])if(v.info==='Moto')v.info='Motocicleta';
  for(const t of data.teams||[]){
    for(const v of t.vehicles||[])if(v.info==='Moto')v.info='Motocicleta';
    if(t.role==='Policiamento de Trânsito'&&t.cpp)t.role='CPP';
  }
  return {version:row?.version||0,data};
}
async function forceWrite(db,user,company,day,data,version){
  if(!Number.isSafeInteger(version)||version<0)throw new ApiFault('Versão inválida.');
  const res=await db.prepare(`INSERT INTO force_maps(company,day,version,data,updated_by,updated_at)
    SELECT ?,?,1,?,?,? WHERE ?=0 OR EXISTS(SELECT 1 FROM force_maps WHERE company=? AND day=?)
    ON CONFLICT(company,day) DO UPDATE SET version=force_maps.version+1,data=excluded.data,
    updated_by=excluded.updated_by,updated_at=excluded.updated_at WHERE force_maps.version=?`)
    .bind(company,day,JSON.stringify(data),user.id,new Date().toISOString(),version,company,day,version).run();
  if(!res.meta.changes)throw new ApiFault('Outra pessoa alterou estes dados. Atualize a tela antes de salvar novamente.',409);
  return ok({version:version+1});
}
async function forceRoster(db,company){
  return (await db.prepare(`SELECT id,re,rank,name,war_name AS warName,phone FROM officers
    WHERE company=? AND active=1 AND deleted_at IS NULL ORDER BY name`).bind(company).all()).results;
}
function forceRange(x){
  const a=Number(x.from.replace(':','')),b=Number(x.to.replace(':',''));
  return [a,b+(b<=a?2400:0)];
}
function forceOverlap(x,y){
  const [a,b]=forceRange(x),[c,d]=forceRange(y);
  return a<d&&c<b;
}
function forceVehicles(t){
  if(!t?.v||t.pop)return [];
  return t.vehicles||[{code:t.v,info:t.tow?'Guincho':'Viatura'}];
}
function sameResource(a,b){
  if(a.pop||b.pop)return Boolean(a.pop&&b.pop&&a.v===b.v);
  return forceVehicles(a).some(x=>forceVehicles(b).some(y=>x.code===y.code));
}
function cleanForceDay(p,roster,catalog,old){
  const brief=typeof p.brief==='string'?p.brief.trim():'';
  if(!brief||brief.length>4000)throw new ApiFault('Preencha a preleção do dia com até 4.000 caracteres.');
  if(!Array.isArray(p.teams)||p.teams.length>150)throw new ApiFault('Confira o número de equipes.');
  const teams=[],byId=new Map(roster.map(o=>[o.id,o]));
  for(const item of p.teams){
    if(!item||!Array.isArray(item.members)||!item.members.length||new Set(item.members).size!==item.members.length)
      throw new ApiFault('Informe os integrantes sem repetir policiais.');
    const prior=old.teams.find(t=>t.id===item.id);
    const x={id:prior?.id||crypto.randomUUID(),g:forceText(item.g,48),reg:item.reg,from:item.from,to:item.to,os:forceText(item.os,240,true)};
    if(teams.some(t=>t.id===x.id)||!forceRegimes.includes(x.reg)||typeof x.from!=='string'||typeof x.to!=='string'||
      !validTime.test(x.from)||!validTime.test(x.to)||x.from===x.to)throw new ApiFault('Confira o regime e os horários.');
    x.members=item.members.map(id=>{
      const officer=byId.get(id)||prior?.members.find(m=>m.id===id);
      if(!officer)throw new ApiFault('Selecione policiais ativos da companhia.');
      const {re,rank,name,warName}=officer;
      return {id,re,rank,name,warName};
    });
    x.v='';x.role='Serviço de Dia';x.cpp='';x.address='';
    if(x.g!=='Sv Dia'){
      if(item.pop===true){
        if(!/^POP (?:0[1-9]|[1-9]\d{1,2})$/.test(forceText(item.v,7)))
          throw new ApiFault('Informe o número do POP de 1 a 999.');
        x.v=item.v;x.pop=true;
        x.role=/Sgt PM$/i.test(x.members[0].rank)?'CGP':'Patrulhamento Ostensivo a Pé';
      }else{
        const extra=item.extra??[];
        if(!Array.isArray(extra)||extra.length>149)throw new ApiFault('Confira os veículos da equipe.');
        const codes=[item.v,...extra];
        if(new Set(codes).size!==codes.length)throw new ApiFault('Não repita veículos na equipe.');
        x.vehicles=codes.map(code=>{
          const vehicle=catalog.fleet.find(t=>t.code===code&&t.active)||forceVehicles(prior).find(t=>t.code===code);
          if(!vehicle)throw new ApiFault('Selecione um veículo ativo da companhia.');
          return {code:vehicle.code,info:vehicle.info};
        });
        x.v=item.v;x.tow=x.vehicles[0].info==='Guincho';
        if(/Sgt PM$/i.test(x.members[0].rank))x.role='CGP';
        else if(x.tow)x.role='Guincho';
        else if(item.role==='Policiamento de Trânsito'&&item.cpp)x.role='CPP';
        else if(item.role==='Policiamento de Trânsito'&&prior?.role===item.role)x.role=item.role;
        else if(forceRoles.includes(item.role))x.role=item.role;
        else throw new ApiFault('Selecione a função da equipe.');
      }
      if(x.role==='CPP'&&!item.cpp)throw new ApiFault('Selecione o número do CPP de visibilidade.');
      if(item.cpp){
        const point=catalog.points.find(t=>t.code===item.cpp&&t.active);
        if(!point&&item.cpp!==prior?.cpp)throw new ApiFault('Selecione um CPP ativo da companhia.');
        x.cpp=item.cpp;x.address=prior?.cpp===item.cpp&&!item.refreshPoint?prior.address:point?.info||prior.address;
      }
    }
    if(teams.some(t=>forceOverlap(t,x)&&(sameResource(t,x)||t.members.some(m=>item.members.includes(m.id)))))
      throw new ApiFault('Conflito de horário para o veículo, POP ou policial.');
    teams.push(x);
  }
  return {brief,teams};
}
// A single RDA can settle only one crew. Ambiguous shifts stay pending.
function matchesServiceHours(team,start,end){
  if(forceOverlap(team,{from:start,to:end}))return true;
  // A separate operation may start after midnight during an overnight service.
  return team.to<team.from&&start<team.to&&end>start;
}
// Return only the signed-in officer's resources. No names, contacts or other teams.
async function myAssignments(db,id,company,day){
  if(!companies.includes(company)||!validDate(day))throw new ApiFault('Confira a companhia e a data.');
  const {data}=await forceRead(db,company,day);
  return data.teams.filter(t=>t.members.some(m=>m.id===id)).flatMap(t=>{
    const codes=t.pop?[t.v]:t.g==='Sv Dia'?['SERVIÇO DE DIA']:forceVehicles(t).map(v=>v.code);
    return codes.map(vehicle=>({id:t.id,vehicle,from:t.from,to:t.to}));
  });
}
async function validateAssignment(db,id,launch,raw,previous){
  if(['DEJEM','DELEGADA'].includes(launch.operation)){
    if(!launch.vehicle)throw new ApiFault('Informe a viatura do serviço.');
    return;
  }
  if(previous&&!previous.manualVehicle&&!previous.assignmentId&&previous.company===launch.company&&previous.date===launch.date&&
      previous.vehicle===launch.vehicle&&previous.operation===launch.operation)return;
  const choices=await myAssignments(db,id,launch.company,launch.date);
  if(!choices.length&&!raw.assignmentId){
    if(!launch.vehicle)throw new ApiFault('Informe a viatura ou o POP do serviço.');
    launch.manualVehicle=true;
    return;
  }
  const matches=choices.filter(c=>c.vehicle===launch.vehicle&&(!raw.assignmentId||c.id===raw.assignmentId));
  if(matches.length!==1)throw new ApiFault('Escala ou viatura divergente. Volte a Serviço e atualize o Mapa Força.',409);
  const team=matches[0];
  if(launch.startTime&&launch.endTime&&launch.startTime!==launch.endTime&&
     !matchesServiceHours(team,launch.startTime,launch.endTime))
    throw new ApiFault('O horário informado está fora da escala selecionada.');
  launch.assignmentId=team.id;
}

async function forceStatus(db,company,day,teams){
  const sent=new Set();
  if(!teams.length)return [];
  const {results}=await db.prepare(`SELECT officer_id AS officer,json_extract(data,'$.team') AS team,json_extract(data,'$.vehicle') AS vehicle,json_extract(data,'$.assignmentId') AS assignment,
    json_extract(data,'$.startTime') AS start,json_extract(data,'$.endTime') AS finish
    FROM launches WHERE company=? AND deleted=0 AND day=? AND public_key IS NULL
    AND json_extract(data,'$.operation')='RDA'`).bind(company,day).all();
  for(const r of results){
    if(!r.officer||publicTeamActivity(r.team))continue;
    let matches=teams.filter(t=>t.v&&t.members.some(m=>m.id===r.officer));
    if(r.start&&r.finish&&r.start!==r.finish)matches=matches.filter(t=>matchesServiceHours(t,r.start,r.finish));
    if(r.assignment)matches=matches.filter(t=>t.id===r.assignment);
    if(r.vehicle){
      const key=s=>s.toUpperCase().replace(/[^A-Z0-9]/g,'');
      matches=matches.filter(t=>[t.v,...forceVehicles(t).map(v=>v.code)].some(v=>r.assignment?v===r.vehicle:key(v)===key(r.vehicle)));
    }
    if(matches.length>1&&r.team)matches=matches.filter(t=>t.g===r.team);
    if(matches.length===1)sent.add(matches[0].id);
  }
  return [...sent];
}
async function forceAction(db,p,user){
  const company=p.company,admin=p.action==='forceCatalog',day=p.day;
  const officer=schema.POSTOS_PM.slice(0,6).includes(user.rank);
  const sergeant=schema.POSTOS_PM.slice(7,10).includes(user.rank);
  if(!companies.includes(company)||(admin?user.role!==ADMIN||(!user.isOwner&&company!==user.companhia):
    !user.isOwner&&!officer&&!(sergeant&&company===user.companhia)))throw new ApiFault('Sem acesso a esta companhia ou função.',403);
  if(admin){
    if(p.save)return forceWrite(db,user,company,forceCatalogKey,cleanCatalog(p.save),p.version);
    return ok(await forceRead(db,company,forceCatalogKey));
  }
  if(user.isOwner && !user.isPrimaryOwner && p.action==='forceSave')throw new ApiFault('Proprietários têm acesso somente para consulta ao Mapa Força.',403);
  if(!validDate(day))throw new ApiFault('Data de serviço inválida.');
  if(p.action==='forceHistory'){
    const mo=day.slice(0,7);
    const {results}=await db.prepare('SELECT day,data FROM force_maps WHERE company=? AND day BETWEEN ? AND ? ORDER BY day DESC')
      .bind(company,mo+'-01',mo+'-31').all();
    return ok({days:results.map(r=>({day:r.day,teams:JSON.parse(r.data).teams}))});
  }
  const rev=await db.prepare(`SELECT coalesce((SELECT version FROM force_maps WHERE company=? AND day=?),0) AS v,
    coalesce((SELECT revision FROM export_revisions WHERE period=?),0) AS r,
    coalesce((SELECT version FROM force_maps WHERE company=? AND day=?),0) AS c`)
    .bind(company,day,day,company,forceCatalogKey).first();
  const stamp=[rev.v,rev.r,rev.c].join('.');
  if(p.action==='forceDay'&&stamp===p.stamp)return ok({same:true});
  if(user.isOwner&&!user.isPrimaryOwner){
    const current=await forceRead(db,company,day);
    return ok({...current,stamp,sent:await forceStatus(db,company,day,current.data.teams)});
  }
  const [current,catalog,roster]=await Promise.all([forceRead(db,company,day),forceRead(db,company,forceCatalogKey),forceRoster(db,company)]);
  if(p.action==='forceSave'){
    const data=cleanForceDay(p,roster,catalog.data,current.data);
    // Adjacent dates may share a night shift. Treat end times as exclusive.
    const adjacent=await db.prepare("SELECT day,data FROM force_maps WHERE company=? AND day IN (date(?,'-1 day'),date(?,'+1 day'))")
      .bind(company,day,day).all();
    for(const row of adjacent.results){
      const other=JSON.parse(row.data);
      const before=row.day<day?other.teams:data.teams, after=row.day<day?data.teams:other.teams;
      for(const night of before.filter(t=>t.to<t.from)){
        if(after.some(t=>t.from<night.to&&(sameResource(t,night)||night.members.some(m=>t.members.some(o=>o.id===m.id)))))
          throw new ApiFault('Conflito com serviço que atravessa a meia-noite. Confira os horários do dia '+row.day+'.');
      }
    }
    return forceWrite(db,user,company,day,data,p.version);
  }
  const sent=await forceStatus(db,company,day,current.data.teams);
  const pending=new Set(current.data.teams.filter(t=>t.v&&!sent.includes(t.id)).map(t=>t.members[0].id));
  return ok({...current,stamp,sent,catalog:catalog.data,roster:roster.map(({phone,...o})=>pending.has(o.id)?{...o,phone}:o)});
}
