const downloads = new Set(['exportDayXlsx','exportMonthlyXlsx','exportDayCsv','exportMonthCsv']);
const adminOnly = new Set([...downloads,'listDailySheets','listOfficers','getMonthlyInfo','getLaunchSummary',
  'saveOfficer','importOfficers','toggleOfficerActive','deleteOfficer','adminResetPassword','confirmRecoveryEmail','restoreLaunch','listAudit']);
const staffActions = new Set(['logout','changePassword','saveProfile','listOfficers','saveOfficer','importOfficers','toggleOfficerActive',
  'deleteOfficer','adminResetPassword','confirmRecoveryEmail']);
const dayPattern = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const ok = data => ({ok:true,...data});
const error = (erro, code) => ({ok:false, erro, code});
const trim = (value, size=200) => typeof value === 'string' ? value.trim().slice(0,size) : '';
const searchable = value => value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

class ApiFault extends Error {
  constructor(message, status=400, code='invalid_request') {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const hashToken = async token => base64(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(token))));

async function api(p, db, request, env, headers, ctx) {
  const {action} = p;
  if (action === 'login') return login(db,p,request,env,headers);
  if (action === 'requestPasswordReset') return requestPasswordRecovery(db,p,request,env,ctx);
  if (action === 'confirmPasswordReset') return confirmPasswordRecovery(db,p,request,env);
  if (action === 'register') return registerOfficer(db,p,request,env);
  if (action === 'publicCheckRe') {
    await limit(db,request,env,'public-check-ip',40,15);
    const re = normalizeRe(p.re);
    if (!RE.test(re)) throw new ApiFault('Informe o RE completo com dígito.');
    return ok({loginRequired:await publicLoginRequired(db,re)});
  }
  if (action === 'publicFindDejemDelegada' || action === 'publicSubmitDejemDelegada') {
    if (action === 'publicFindDejemDelegada') {
      await limit(db,request,env,'public-find-ip',60,15);
      return findPublic(db,p);
    }
    await limit(db,request,env,'public-submit-ip',500,15);
    const re = normalizeRe(p.registro?.re);
    if (RE.test(re)) await limit(db,request,env,'public-submit-re',12,15,re);
    return storeLaunch(db,p,null);
  }
  const auth = await authenticate(db,request);
  const {user} = auth;
  if (action === 'me') return ok({user});
  if ((user.mustChangePassword || user.firstAccessPending) && !['logout','changePassword'].includes(action)) {
    throw new ApiFault('Altere sua senha temporária para acessar o sistema.',403,'password_change_required');
  }
  if(action==='myAssignments')return ok({choices:await myAssignments(db,user.id,p.company,p.day)});
  if (['forceDay','forceSave','forceCatalog','forceHistory'].includes(action)) return forceAction(db,p,user);
  if (adminOnly.has(action) && user.role !== ADMIN) throw new ApiFault('Acesso restrito à administração.',403,'forbidden');
  if (staffActions.has(action)) return officerAction(db,p,auth,headers);
  if (downloads.has(action)) {
    const result = await exportData(db,p);
    if (!result.ok) throw new ApiFault(result.erro);
    if (!p.paged || !p.cursor) await audit(db,user.id,'export.'+action,p.date || p.month).run();
    return result;
  }
  switch(action) {
    case 'listServiceOrders':
      if (!user.isOwner) throw new ApiFault('Acesso exclusivo dos proprietários.',403,'forbidden');
      return listServiceOrders(db,p);
    case 'listCompanies': return ok({companies:companies.map(nome => ({nome}))});
    case 'getMonthlyInfo': return getMonthlyInfo(db,p);
    case 'submitService': return storeService(db,p,user);
    case 'submitLaunch': return storeLaunch(db,p,user);
    case 'deleteLaunch': case 'restoreLaunch': case 'deleteLaunches': return setLaunchDeleted(db,p,user);
    case 'listLaunches': return listLaunches(db,p,user);
    case 'getLaunchSummary': return getLaunchSummary(db,p,user);
    case 'listDailySheets': return listDailySheets(db,p);
    case 'listAudit': {
      const cursor = Number.isSafeInteger(p.before) && p.before > 0 ? p.before : Number.MAX_SAFE_INTEGER;
      const {results} = await db.prepare(`SELECT a.id,a.occurred_at,a.action,a.subject_id,
        CASE WHEN o.deleted_at IS NULL THEN o.re ELSE 'Cadastro excluído' END AS actor
        FROM audit_logs a LEFT JOIN officers o ON a.actor_id=o.id WHERE a.id<? ORDER BY a.id DESC LIMIT 51`)
        .bind(cursor).all();
      const more = results.length > 50;
      if (more) results.pop();
      return ok({entries:results,next:more ? results.at(-1).id : null});
    }
    default: throw new ApiFault('Ação não reconhecida.',404);
  }
}

const securityHeaders = {
  'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY',
  'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
};

async function readPayload(request) {
  const declared = Number(request.headers.get('Content-Length'));
  if (declared > 65000) throw new ApiFault('Solicitação muito grande.',413);
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') ?? '')) {
    throw new ApiFault('Envie a solicitação em JSON.',415);
  }
  if (!request.body) throw new ApiFault('Solicitação inválida.');
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let body = '';
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    received += value.length;
    if (received > 65000) {
      await reader.cancel();
      throw new ApiFault('Solicitação muito grande.',413);
    }
    body += decoder.decode(value,{stream:true});
  }
  try {
    const payload = JSON.parse(body+decoder.decode());
    if (!payload || typeof payload.action !== 'string') throw new Error();
    return payload;
  } catch {
    throw new ApiFault('Solicitação inválida.');
  }
}

export default {
  async fetch(request,env,ctx) {
    const url = new URL(request.url);
    const headers = new Headers({...securityHeaders,'Cache-Control':'no-store'});
    if (url.pathname !== '/api') {
      if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers});
      return env.ASSETS.fetch(request);
    }
    try {
      if (request.method !== 'POST') {
        headers.set('Allow','POST');
        throw new ApiFault('Método não permitido.',405);
      }
      if (request.headers.get('Origin') !== url.origin) throw new ApiFault('Origem não autorizada.',403);
      if (!env.DB) throw new ApiFault('Banco D1 ainda não configurado.',503);
      const payload = await readPayload(request);
      const reply = await api(payload,env.DB,request,env,headers,ctx);
      return Response.json(reply,{headers});
    } catch (cause) {
      if (cause instanceof ApiFault) return Response.json(error(cause.message,cause.code),{status:cause.status,headers});
      if (String(cause.message).includes('last_admin')) {
        return Response.json(error('Mantenha pelo menos um administrador ativo.','last_admin'),{status:409,headers});
      }
      if (String(cause.message).includes('protected_owner')) {
        return Response.json(error('O perfil deste proprietário está protegido.','protected_owner'),{status:409,headers});
      }
      if (String(cause.message).includes('officer_deleted')) {
        return Response.json(error('Cadastro não encontrado.','officer_deleted'),{status:404,headers});
      }
      if (String(cause.message).includes('UNIQUE constraint failed: officers.re')) {
        return Response.json(error('Já existe cadastro com esse RE.','duplicate_re'),{status:409,headers});
      }
      if (String(cause.message).includes('UNIQUE constraint failed: officers.recovery_email')) {
        return Response.json(error('Este e-mail já está confirmado em outro cadastro.','duplicate_recovery_email'),{status:409,headers});
      }
      if (/overloaded|SQLITE_BUSY|too many concurrent/i.test(String(cause.message))) {
        headers.set('Retry-After','2');
        return Response.json(error('Banco ocupado. O envio pode ser repetido com segurança.','db_busy'),{status:503,headers});
      }
      console.error('Operação RDA interrompida',cause.name);
      return Response.json(error('O sistema não concluiu a operação.','internal_error'),{status:500,headers});
    }
  }
};
