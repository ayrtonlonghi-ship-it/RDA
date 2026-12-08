function monthFilter(p,user) {
  if (typeof p.month !== 'string' || !monthPattern.test(p.month)) throw new ApiFault('Selecione um mês válido.');
  const tests = ['day>=?','day<?'];
  const args = [p.month,p.month+'~'];
  function test(condition,...values) {
    tests.push(condition);
    args.push(...values);
  }
  if (user && user.role !== ADMIN) test(ownership,user.id,user.re);
  for (const key of ['company','team','date','activity']) {
    const value = trim(p[key]);
    if (!value || value === 'ALL') continue;
    if (key === 'activity') test('(operation=? OR effective_operation=?)',value,value);
    else if (key === 'date') {
      if (!validDate(value)) throw new ApiFault('Data de filtro inválida.');
      test('day=?',value);
    } else test(key+'=?',value);
  }
  const search = searchable(trim(p.search,180));
  if (search) test(`(instr(search_text,?)>0 OR (search_text='' AND instr(lower(
    coalesce(json_extract(data,'$.responsavelNome'),'')||' '||re||' '||coalesce(team,'')||' '||
    coalesce(operation,'')||' '||coalesce(json_extract(data,'$.location'),'')||' '||
    coalesce(json_extract(data,'$.area'),'')||' '||coalesce(json_extract(data,'$.notes'),'')),lower(?))>0))`,search,trim(p.search,180));
  return {where:tests.join(' AND '),args};
}

function launchView(row) {
  const item = JSON.parse(row.data);
  return {...item,deleted:Boolean(row.deleted),id:row.id,responsavelId:row.officer_id,
    updatedAt:row.updated_at || item.updatedAt};
}

async function listLaunches(db,p,user) {
  const {where,args} = monthFilter(p,user);
  const size = Number.isInteger(p.size) ? Math.max(1,Math.min(50,p.size)) : 30;
  const cursor = p.cursor;
  if (cursor && (!validDate(cursor.day) || typeof cursor.id !== 'string' || cursor.id.length > 64)) {
    throw new ApiFault('Página inválida.');
  }
  const onlyActive = p.includeDeleted === true ? '' : ' AND deleted=0';
  const selections = [
    db.prepare(`SELECT id,day,data,deleted,updated_at,officer_id FROM launches WHERE ${where}${onlyActive}
      ${cursor ? ' AND (day,id)<(?,?)' : ''} ORDER BY day DESC,id DESC LIMIT ?`)
      .bind(...args,...(cursor ? [cursor.day,cursor.id] : []),size+1),
    db.prepare(`SELECT count(*) AS count,coalesce(sum(deleted),0) AS removed FROM launches WHERE ${where}${onlyActive}`).bind(...args),
    db.prepare(`SELECT count(*) AS count FROM launches WHERE ${where} AND deleted=1`).bind(...args)
  ];
  const [page,count,removed] = await db.batch(selections);
  const rows = page.results;
  const more = rows.length > size;
  if (more) rows.pop();
  const tail = rows.at(-1);
  return ok({launches:rows.map(launchView),total:count.results[0].count,deletedCount:removed.results[0].count,
    next:more ? {day:tail.day,id:tail.id} : null});
}

async function listDailySheets(db,p) {
  const {where,args} = monthFilter(p);
  const {results} = await db.prepare(`SELECT day AS date,count(*) AS totalCount FROM launches
    WHERE ${where} AND deleted=0 GROUP BY day ORDER BY day DESC`).bind(...args).all();
  return ok({days:results});
}

async function getMonthlyInfo(db,p) {
  const {where,args} = monthFilter(p);
  const info = await db.prepare(`SELECT count(*) AS totalCount,count(DISTINCT day) AS daysCount,max(updated_at) AS updatedAt
    FROM launches WHERE ${where} AND deleted=0`).bind(...args).first();
  return ok({info});
}

async function getLaunchSummary(db,p,user) {
  const {where,args} = monthFilter(p,user);
  const group = p.summary === 'general' ? 'coalesce(effective_operation,\'\')' : 'day';
  const [totals,metricsResult,recent] = await db.batch([
    db.prepare(`SELECT ${group} AS bucket,count(*) AS count FROM launches WHERE ${where} AND deleted=0 GROUP BY 1`).bind(...args),
    db.prepare(`SELECT ${group} AS bucket,j.key AS metric,sum(CAST(j.value AS REAL)) AS total
      FROM launches JOIN json_each(data,'$.values') j WHERE ${where} AND deleted=0 AND j.type IN ('integer','real') GROUP BY 1,2`).bind(...args),
    db.prepare(`SELECT launches.id,day,data,deleted,updated_at,officer_id FROM launches WHERE ${where}
      AND deleted=0 ORDER BY day DESC,launches.id DESC LIMIT 8`).bind(...args)
  ]);
  const groups = new Map(totals.results.map(({bucket,count}) => [bucket,{bucket,count,values:Object.create(null)}]));
  for (const {bucket,metric,total} of metricsResult.results) groups.get(bucket).values[metric] = total;
  return ok({groups:[...groups.values()],recent:recent.results.map(launchView)});
}

const reviewVersion = "coalesce(nullif(CAST(json_extract(l.data,'$.version') AS INTEGER),0),1)";
const reviewTime = `CASE
  WHEN (coalesce(json_extract(l.data,'$.startTime'),'')='') <>
       (coalesce(json_extract(l.data,'$.endTime'),'')='') THEN 'partial'
  WHEN coalesce(json_extract(l.data,'$.startTime'),'')<>'' AND
       json_extract(l.data,'$.startTime')=json_extract(l.data,'$.endTime') THEN 'equal'
  ELSE '' END`;
const reviewBo = `EXISTS(SELECT 1 FROM json_each(l.data,'$.bo') b
  WHERE CASE WHEN b.type='object' THEN trim(coalesce(json_extract(b.value,'$.nature'),''))='' AND
    (coalesce(json_extract(b.value,'$.vehicle'),'')<>'' OR coalesce(json_extract(b.value,'$.ticket'),'')<>''
    OR coalesce(json_extract(b.value,'$.station'),'')<>'' OR coalesce(json_extract(b.value,'$.bopc'),'')<>'')
    ELSE 0 END)`;

async function listLaunchReviews(db,p) {
  if (typeof p.month !== 'string' || !monthPattern.test(p.month)) throw new ApiFault('Selecione um mês válido.');
  const company = companies.includes(p.company) ? p.company : '';
  const cursor = p.cursor;
  if (cursor && (!validDate(cursor.day) || !cursor.day.startsWith(p.month) ||
      typeof cursor.id !== 'string' || !cursor.id || cursor.id.length > 64)) {
    throw new ApiFault('Página inválida.');
  }
  const {results} = await db.prepare(`SELECT l.id,l.day,l.company,l.re,l.effective_operation AS operation,
      json_extract(l.data,'$.responsavelNome') AS name,${reviewVersion} AS version,r.note,r.manual_open AS manual,
      ${reviewTime} AS timeIssue,${reviewBo} AS boIssue,coalesce(owner.phone,by_re.phone,'') AS phone,
      CASE WHEN l.officer_id IS NULL THEN 1 ELSE 0 END AS declared
    FROM launches l LEFT JOIN launch_reviews r ON r.launch_id=l.id
    LEFT JOIN officers owner ON owner.id=l.officer_id
    LEFT JOIN officers by_re ON l.officer_id IS NULL AND by_re.re=l.re AND by_re.active=1
    WHERE l.deleted=0 AND l.day>=? AND l.day<? ${company ? 'AND l.company=?' : ''}
      ${cursor ? 'AND (l.day,l.id)<(?,?)' : ''} AND
      ${p.resolved === true ? 'r.resolved_version='+reviewVersion : `(r.manual_open=1 OR
        (coalesce(r.resolved_version,0)<>${reviewVersion} AND ((${reviewTime})<>'' OR ${reviewBo})))`}
    ORDER BY l.day DESC,l.id DESC LIMIT 31`)
    .bind(p.month,p.month+'~',...(company ? [company] : []),...(cursor ? [cursor.day,cursor.id] : [])).all();
  const more = results.length > 30;
  if (more) results.pop();
  const tail = results.at(-1);
  return ok({reviews:results,next:more ? {day:tail.day,id:tail.id} : null});
}

async function getLaunchForReview(db,id) {
  const row = typeof id === 'string' && id.length <= 64 && await db.prepare(
    'SELECT id,day,data,deleted,updated_at,officer_id FROM launches WHERE id=? AND deleted=0').bind(id).first();
  if (!row) throw new ApiFault('Lançamento indisponível.',404);
  return ok({launch:launchView(row)});
}

async function updateLaunchReview(db,p,user) {
  const id = p.id;
  const resolve = p.action === 'resolveLaunchReview';
  const note = trim(p.note,600);
  if (typeof id !== 'string' || !id || id.length > 64 || !Number.isSafeInteger(p.version) || p.version < 1 ||
      (!resolve && !note)) throw new ApiFault('Informe o lançamento e o motivo da pendência.');
  const now = new Date().toISOString();
  const action = resolve ? 'launch.review.resolve' : 'launch.review.flag';
  const [changed] = await db.batch([
    db.prepare(`INSERT INTO launch_reviews(launch_id,note,manual_open,resolved_version,updated_by,updated_at)
      SELECT l.id,?,?,?, ?,? FROM launches l WHERE l.id=? AND l.deleted=0 AND ${reviewVersion}=?
      ON CONFLICT(launch_id) DO UPDATE SET note=CASE WHEN excluded.manual_open=1 THEN excluded.note ELSE launch_reviews.note END,
        manual_open=excluded.manual_open,resolved_version=excluded.resolved_version,
        updated_by=excluded.updated_by,updated_at=excluded.updated_at RETURNING launch_id`)
      .bind(note,Number(!resolve),resolve ? p.version : null,user.id,now,id,p.version),
    db.prepare(`INSERT INTO audit_logs(actor_id,action,subject_id) SELECT updated_by,?,launch_id FROM launch_reviews
      WHERE launch_id=? AND updated_at=? AND updated_by=?`).bind(action,id,now,user.id)
  ]);
  if (!changed.results.length) throw new ApiFault('O lançamento mudou. Abra a versão atual antes de continuar.',409,'stale_launch');
  return ok();
}
