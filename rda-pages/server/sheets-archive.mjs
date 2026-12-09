const monthKey = /^\d{4}-(?:0[1-9]|1[0-2])$/;
const dayKey = /^\d{4}-\d{2}-\d{2}$/;
const snapshotKey = /^[a-f0-9-]{36}$/;
const response = (value, status = 200) =>
  Response.json(value, {status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});

async function authorized(request, secret) {
  const header = request.headers.get('Authorization') || '';
  if (!secret || !/^Bearer [a-f0-9]{64}$/.test(header)) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  const message = enc.encode('rda-sheets-archive');
  const proof = await crypto.subtle.sign('HMAC',key,message);
  const supplied = await crypto.subtle.importKey('raw',enc.encode(header.slice(7)),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  return crypto.subtle.verify('HMAC',supplied,proof,message);
}

async function startSnapshot(db, month) {
  const token = crypto.randomUUID();
  const now = Date.now();
  const [, , , result] = await db.batch([
    db.prepare('DELETE FROM archive_runs WHERE expires_at<=?').bind(now),
    db.prepare(`INSERT INTO archive_runs(month,token,revision,expires_at)
      VALUES(?,?,coalesce((SELECT revision FROM export_revisions WHERE period=?),0),?)
      ON CONFLICT(month) DO NOTHING`).bind(month,token,month,now+2*60*60000),
    db.prepare(`INSERT INTO archive_rows(token,day,id,data)
      SELECT ?,day,id,data FROM launches WHERE deleted=0 AND day BETWEEN ? AND ?
      AND EXISTS(SELECT 1 FROM archive_runs WHERE token=?)`).bind(token,month+'-01',month+'-31',token),
    db.prepare('SELECT token,revision FROM archive_runs WHERE month=?').bind(month)
  ]);
  return response(result.results[0]);
}

async function readSnapshot(db, url, token) {
  const day = url.searchParams.get('day');
  const id = url.searchParams.get('id');
  if (!snapshotKey.test(token) || ((day !== null || id !== null) && (!dayKey.test(day || '') || !id || id.length > 128))) {
    return response({error:'invalid_request'},400);
  }
  const [run,page] = await db.batch([
    db.prepare('SELECT revision FROM archive_runs WHERE token=? AND expires_at>?').bind(token,Date.now()),
    db.prepare('SELECT day,id,data FROM archive_rows WHERE token=?'+
      (day ? ' AND (day,id)>(?,?)' : '')+' ORDER BY day,id LIMIT 201').bind(token,...(day ? [day,id] : []))
  ]);
  if (!run.results.length) return response({error:'snapshot_expired'},409);
  const records = page.results;
  const more = records.length > 200;
  if (more) records.pop();
  const tail = records.at(-1);
  const items = records.map(row => JSON.parse(row.data));
  const [headers,...rows] = detailRows(items,metricIds);
  headers.push('Indicadores legados');
  rows.forEach((row,index) => {
    const extra = Object.entries(items[index].values || {}).filter(([key])=>!Object.hasOwn(metrics,key));
    row.push(extra.length ? JSON.stringify(Object.fromEntries(extra)) : '');
  });
  return response({headers,rows,next:more ? {day:tail.day,id:tail.id} : null});
}

export default {
  async fetch(request, env) {
    if (!await authorized(request,env.RDA_ARCHIVE_KEY)) {
      return response({error:'unauthorized'},401);
    }
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/snapshot') {
      const month = url.searchParams.get('month');
      if (!monthKey.test(month || '')) return response({error:'invalid_request'},400);
      return startSnapshot(env.DB,month);
    }
    if (request.method === 'POST' && url.pathname === '/finish') {
      const token = url.searchParams.get('token');
      if (!snapshotKey.test(token || '')) return response({error:'invalid_request'},400);
      await env.DB.prepare('DELETE FROM archive_runs WHERE token=?').bind(token).run();
      return response({ok:true});
    }
    if (request.method !== 'GET') return response({error:'method_not_allowed'},405);
    if (url.pathname === '/months') {
      const {results} = await env.DB.prepare(`
        SELECT period AS month, MAX(revision) AS revision FROM (
          SELECT period,revision FROM export_revisions WHERE length(period)=7
          UNION ALL
          SELECT substr(day,1,7) AS period,0 FROM launches GROUP BY substr(day,1,7)
        ) GROUP BY period ORDER BY period
      `).all();
      return response(results.filter(row => monthKey.test(row.month)));
    }
    if (url.pathname !== '/rows') return response({error:'not_found'},404);
    const snapshot = url.searchParams.get('token');
    if (snapshot !== null) return readSnapshot(env.DB,url,snapshot);
    const month = url.searchParams.get('month');
    const revision = url.searchParams.get('revision');
    const day = url.searchParams.get('day');
    const id = url.searchParams.get('id');
    if (!monthKey.test(month || '') || !/^\d{1,16}$/.test(revision || '') ||
        ((day !== null || id !== null) && (!dayKey.test(day || '') || !day.startsWith(month+'-') || !id || id.length > 128))) {
      return response({error:'invalid_request'},400);
    }
    const scan = env.DB.prepare(
      'SELECT day,id,data FROM launches WHERE deleted=0 AND day BETWEEN ? AND ?'+
      (day ? ' AND (day,id)>(?,?)' : '')+' ORDER BY day,id LIMIT 201'
    ).bind(month+'-01',month+'-31',...(day ? [day,id] : []));
    const [version,page] = await env.DB.batch([
      env.DB.prepare('SELECT revision FROM export_revisions WHERE period=?').bind(month),scan
    ]);
    if ((version.results[0]?.revision ?? 0) !== Number(revision)) return response({error:'revision_changed'},409);
    const records = page.results;
    const more = records.length > 200;
    if (more) records.pop();
    const tail = records.at(-1);
    const [headers,...rows] = detailRows(records.map(row => JSON.parse(row.data)));
    return response({headers,rows,next:more ? {day:tail.day,id:tail.id} : null});
  }
};
