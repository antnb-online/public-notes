import { ARCHIVE_AFTER_MS } from '../../shared/constants';
import type { CronJob } from './index';

/** Đánh dấu lưu trữ note thường quá 14 ngày (note đang ghim thì chưa). */
export async function archiveOldNotes(db: D1Database, now = Date.now()) {
  const { meta } = await db
    .prepare(
      `UPDATE notes SET archived_at = ?1
       WHERE archived_at IS NULL AND created_at < ?2
         AND (pinned_until IS NULL OR pinned_until <= ?1)`,
    )
    .bind(now, now - ARCHIVE_AFTER_MS)
    .run();
  return meta.changes;
}

export const archiveJob: CronJob = {
  name: 'lưu trữ note cũ',
  run: async (env) => {
    const count = await archiveOldNotes(env.DB);
    console.log(`cron: đã lưu trữ ${count} note`);
  },
};
