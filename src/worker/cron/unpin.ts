import type { CronJob } from './index';

/** Gỡ ghim thông báo đã hết hạn và chuyển vào lưu trữ (PRD P0-8). */
export async function unpinExpired(db: D1Database, now = Date.now()) {
  const { meta } = await db
    .prepare(
      `UPDATE notes SET pinned_until = NULL, archived_at = COALESCE(archived_at, ?1)
       WHERE pinned_until IS NOT NULL AND pinned_until <= ?1`,
    )
    .bind(now)
    .run();
  return meta.changes;
}

export const unpinJob: CronJob = {
  name: 'gỡ ghim hết hạn',
  run: async (env) => {
    const count = await unpinExpired(env.DB);
    console.log(`cron: đã gỡ ghim ${count} note`);
  },
};
