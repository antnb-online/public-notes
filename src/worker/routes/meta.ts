import { Hono } from 'hono';
import type { AppEnv } from '../index';
import { ttlCache } from '../lib/ttl-cache';

// Banner câu hỏi tuần và bộ đếm "X tờ · Y người đã góp mặt" (T30, P0-11).

const CACHE_MS = 5 * 60 * 1000;

/**
 * X = note mọi người đều thấy (tường + lưu trữ); Y = số thiết bị đã đăng note hoặc bình luận,
 * toàn thời gian (Q9 mặc định). Cache 5 phút vì đếm toàn bảng.
 */
export const metaStats = ttlCache(CACHE_MS, async (db: D1Database) => {
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM notes
          WHERE status = 'visible' AND image_status IN ('none', 'approved', 'rejected')) AS notes,
         (SELECT COUNT(*) FROM (SELECT device_id FROM notes UNION SELECT device_id FROM comments))
           AS contributors`,
    )
    .first<{ notes: number; contributors: number }>();
  return row!;
});

export const meta = new Hono<AppEnv>().get('/', async (c) => {
  const db = c.env.DB;
  // Câu hỏi không cache: bảng nhỏ, và câu admin vừa đặt hiện ngay.
  const [prompt, stats] = await Promise.all([
    db
      .prepare(
        'SELECT text FROM weekly_prompt WHERE active_from <= ? ORDER BY active_from DESC LIMIT 1',
      )
      .bind(Date.now())
      .first<string>('text'),
    metaStats(db),
  ]);
  return c.json({ prompt, stats });
});
