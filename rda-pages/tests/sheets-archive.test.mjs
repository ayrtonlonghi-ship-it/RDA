import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

test('cópia para o Google protege a leitura e repete o período após correções', async t => {
  const key = randomBytes(32).toString('hex');
  const mf = new Miniflare(convertV4MiniflareOptions({
    scriptPath:'dist/sheets-archive.mjs',modules:true,compatibilityDate:'2026-06-01',
    bindings:{RDA_ARCHIVE_KEY:key},d1Databases:{DB:'archive-fixture'}
  }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  await db.prepare('CREATE TABLE launches (id TEXT PRIMARY KEY, day TEXT, deleted INTEGER, data TEXT)').run();
  const revisions = await readFile('migrations/0002_export_revision.sql','utf8');
  await db.batch(revisions.trim().split(/;\r?\n(?=CREATE)/).map(sql => db.prepare(sql)));
  const snapshots = await readFile('migrations/0008_archive_snapshots.sql','utf8');
  await db.batch(snapshots.trim().split(/;\r?\n(?=\s*CREATE)/).map(sql => db.prepare(sql)));
  await db.prepare(`WITH RECURSIVE fixture(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM fixture WHERE i<401)
    INSERT INTO launches SELECT printf('teste-%04d',i),'2026-12-01',0,
      json_object('id',printf('teste-%04d',i),'date','2026-12-01','company','1ª Cia','values',json_object('r51',1))
    FROM fixture`).run();
  const call = (path, token = key, method = 'GET') => mf.dispatchFetch('https://archive.example'+path,{
    method,
    headers:token ? {Authorization:'Bearer '+token} : {}
  });
  assert.equal((await call('/months','')).status,401);
  assert.equal((await call('/months','a'.repeat(64))).status,401);
  const [entry] = await (await call('/months')).json();
  assert.deepEqual(entry,{month:'2026-12',revision:401});
  const path = '/rows?month=2026-12&revision=401';
  const first = await (await call(path)).json();
  assert.equal(first.headers.length,119);
  assert.equal(first.headers.at(-1),'BO/BOPM');
  assert.equal(first.rows.length,200);
  const second = await (await call(path+'&'+new URLSearchParams(first.next))).json();
  const third = await (await call(path+'&'+new URLSearchParams(second.next))).json();
  assert.equal(third.next,null);
  assert.equal(new Set([...first.rows,...second.rows,...third.rows].map(row => row[17])).size,401);
  await db.prepare("UPDATE launches SET deleted=1 WHERE id='teste-0001'").run();
  assert.equal((await call(path)).status,409);
  const refreshed = await (await call(path.replace('401','402'))).json();
  assert.equal(refreshed.rows[0][17],'teste-0002');

  assert.equal((await call('/snapshot?month=2026-12','', 'POST')).status,401);
  const start = () => call('/snapshot?month=2026-12', key, 'POST').then(res=>res.json());
  const snapshot = await start();
  assert.equal(snapshot.revision,402);
  const stablePath = '/rows?token='+snapshot.token;
  const stableFirst = await (await call(stablePath)).json();
  await db.prepare("UPDATE launches SET deleted=1 WHERE id='teste-0401'").run();
  assert.deepEqual(await start(),snapshot);
  const stableSecond = await (await call(stablePath+'&'+new URLSearchParams(stableFirst.next))).json();
  assert.deepEqual(stableSecond.headers,stableFirst.headers);
  assert.equal(stableSecond.rows.at(-1)[17],'teste-0401');
  assert.equal((await call('/finish?token='+snapshot.token,key,'POST')).status,200);
  assert.equal((await call(stablePath)).status,409);
  assert.equal((await start()).revision,403);
});
