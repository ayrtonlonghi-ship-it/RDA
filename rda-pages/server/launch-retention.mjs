const retentionMs = 30 * 24 * 60 * 60 * 1000;
const batchSize = 500;

export async function purgeExpiredLaunches(db, now) {
  const cutoff = new Date(now - retentionMs).toISOString();
  let total = 0;
  for (let batch = 0; batch < 10; batch++) {
    const {results} = await db.prepare(`DELETE FROM launches WHERE id IN (
      SELECT id FROM launches WHERE deleted=1 AND deleted_at<=?
      ORDER BY deleted_at LIMIT ?
    ) RETURNING id`).bind(cutoff,batchSize).all();
    total += results.length;
    if (results.length < batchSize) break;
  }
  return total;
}

export default {
  async scheduled(event, env) {
    const count = await purgeExpiredLaunches(env.DB,event.scheduledTime);
    console.log('Lançamentos vencidos removidos',count);
  }
};
