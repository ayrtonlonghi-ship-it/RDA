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
    if (key === 'activity') test('effective_operation=?',value);
    else if (key === 'date') {
      if (!validDate(value)) throw new ApiFault('Data de filtro inválida.');
      test('day=?',value);
    } else test(key+'=?',value);
  }
  const search = searchable(trim(p.search,180));
  if (search) test(`(instr(search_text,?)>0 OR instr(lower(coalesce(json_extract(data,'$.osNumber'),'')),?)>0 OR (search_text='' AND instr(lower(
    coalesce(json_extract(data,'$.responsavelNome'),'')||' '||re||' '||coalesce(team,'')||' '||coalesce(json_extract(data,'$.vehicle'),'')||' '||
    coalesce(operation,'')||' '||coalesce(json_extract(data,'$.location'),'')||' '||
    coalesce(json_extract(data,'$.area'),'')||' '||coalesce(json_extract(data,'$.notes'),'')),lower(?))>0))`,search,search,trim(p.search,180));
  return {where:tests.join(' AND '),args};
}

const launchContact = `coalesce((
  SELECT officer.phone FROM officers officer WHERE officer.id=launches.officer_id
    OR (launches.officer_id IS NULL AND officer.re=launches.re AND officer.active=1
      AND (launches.public_key IS NULL OR officer.name=trim(json_extract(launches.data,'$.responsavelNome')) COLLATE NOCASE))
),'') AS contact_phone`;
const launchViewFields = 'launches.id,day,data,deleted,updated_at,officer_id,'+launchContact;

function launchView(row) {
  const item = JSON.parse(row.data);
  return {...item,deleted:Boolean(row.deleted),id:row.id,responsavelId:row.officer_id,
    updatedAt:row.updated_at || item.updatedAt,responsavelTelefone:row.contact_phone};
}

async function authenticatedLaunchView(db,id) {
  return launchView(await db.prepare('SELECT '+launchViewFields+' FROM launches WHERE id=?').bind(id).first());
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
    db.prepare(`SELECT ${launchViewFields} FROM launches WHERE ${where}${onlyActive}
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
    db.prepare(`SELECT ${launchViewFields} FROM launches WHERE ${where}
      AND deleted=0 ORDER BY day DESC,launches.id DESC LIMIT 8`).bind(...args)
  ]);
  const groups = new Map(totals.results.map(({bucket,count}) => [bucket,{bucket,count,values:Object.create(null)}]));
  for (const {bucket,metric,total} of metricsResult.results) groups.get(bucket).values[metric] = total;
  return ok({groups:[...groups.values()],recent:recent.results.map(launchView)});
}
