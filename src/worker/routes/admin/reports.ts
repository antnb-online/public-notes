import { Hono } from 'hono';
import type { AppEnv } from '../../index';
import { audit } from '../../lib/audit';

/**
 * Note trong hàng đợi báo cáo (`n`, `?1` = now): bị tự ẩn, hoặc thông báo ghim còn hạn
 * có báo cáo chưa xử lý (ghim không tự ẩn — Q6).
 */
export const REPORT_QUEUE_SQL = `(n.status = 'hidden_by_reports'
  OR (n.status = 'visible' AND n.pinned_until > ?1
      AND EXISTS (SELECT 1 FROM reports r WHERE r.note_id = n.id AND r.resolved_at IS NULL)))`;

type QueueRow = {
  id: string;
  body: string;
  created_at: number;
  status: string;
  pinned_until: number | null;
  image_key: string | null;
  image_status: string;
  nickname: string;
  display_name: string | null;
  reports: number;
};

const NOT_IN_QUEUE = { error: { code: 'not_found', message: 'Note này không còn trong hàng đợi' } };

const inQueue = async (db: D1Database, id: string, now: number) =>
  !!(await db
    .prepare(`SELECT 1 FROM notes n WHERE n.id = ?2 AND ${REPORT_QUEUE_SQL}`)
    .bind(now, id)
    .first());

// Chỉ trả biệt danh / tên hiển thị, không trả device_id.
export const adminReports = new Hono<AppEnv>()
  .get('/', async (c) => {
    const now = Date.now();
    const { results } = await c.env.DB.prepare(
      `SELECT n.id, n.body, n.created_at, n.status, n.pinned_until, n.image_key, n.image_status,
         d.nickname, a.display_name,
         (SELECT COUNT(*) FROM reports r WHERE r.note_id = n.id AND r.resolved_at IS NULL)
           AS reports
       FROM notes n
       JOIN devices d ON d.id = n.device_id
       LEFT JOIN accounts a ON a.id = n.author_account_id
       WHERE ${REPORT_QUEUE_SQL}
       ORDER BY n.created_at DESC, n.id DESC
       LIMIT 100`,
    )
      .bind(now)
      .all<QueueRow>();
    return c.json({
      notes: results.map((r) => ({
        id: r.id,
        body: r.body,
        created_at: r.created_at,
        author: r.display_name ?? r.nickname,
        pinned: r.status === 'visible',
        reports: r.reports,
        image_url:
          r.image_key && r.image_status !== 'rejected' ? `/api/images/${r.image_key}` : null,
      })),
    });
  })
  .post('/:id/restore', async (c) => {
    const db = c.env.DB;
    const id = c.req.param('id');
    const now = Date.now();
    if (!(await inQueue(db, id, now))) return c.json(NOT_IN_QUEUE, 404);
    // Báo cáo cũ đánh dấu đã xử lý nên không làm note ẩn lại (T19, D23).
    await db.batch([
      db
        .prepare(
          "UPDATE notes SET status = 'visible' WHERE id = ? AND status = 'hidden_by_reports'",
        )
        .bind(id),
      db
        .prepare('UPDATE reports SET resolved_at = ? WHERE note_id = ? AND resolved_at IS NULL')
        .bind(now, id),
      audit(db, c.get('account')!.id, 'restore', 'note', id),
    ]);
    return c.json({ ok: true });
  })
  .post('/:id/delete', async (c) => {
    const db = c.env.DB;
    const id = c.req.param('id');
    const now = Date.now();
    if (!(await inQueue(db, id, now))) return c.json(NOT_IN_QUEUE, 404);
    const imageKey = await db
      .prepare('SELECT image_key FROM notes WHERE id = ?')
      .bind(id)
      .first<string | null>('image_key');
    // Xoá mềm: giữ dòng để audit/thống kê, không ai thấy nữa.
    await db.batch([
      db.prepare("UPDATE notes SET status = 'deleted' WHERE id = ?").bind(id),
      db
        .prepare('UPDATE reports SET resolved_at = ? WHERE note_id = ? AND resolved_at IS NULL')
        .bind(now, id),
      audit(db, c.get('account')!.id, 'delete', 'note', id),
    ]);
    if (imageKey) await c.env.IMAGES.delete(imageKey);
    return c.json({ ok: true });
  });
