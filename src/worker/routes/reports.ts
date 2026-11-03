import { Hono } from 'hono';
import type { AppEnv } from '../index';
import { NOTE_MISSING, noteAccess } from '../lib/notes';

/** Số thiết bị báo cáo (chưa xử lý) để note tự ẩn. */
export const REPORTS_TO_HIDE = 3;

const NOTE_ARCHIVED = {
  error: { code: 'note_closed', message: 'Note này đã vào lưu trữ, không báo cáo được nữa' },
};

export const reports = new Hono<AppEnv>().post('/:id/reports', async (c) => {
  const db = c.env.DB;
  const noteId = c.req.param('id');
  const deviceId = c.get('deviceId');
  const now = Date.now();
  const access = await noteAccess(db, noteId, deviceId, now);
  if (access === 'missing' || access === 'hidden') return c.json(NOTE_MISSING, 404);
  if (access === 'archived') return c.json(NOTE_ARCHIVED, 409);

  await db.batch([
    // Mỗi thiết bị một lần mỗi note; báo cáo đã được admin xử lý (khôi phục) thì báo lại được (D23).
    db
      .prepare(
        `INSERT INTO reports (note_id, device_id, created_at) VALUES (?1, ?2, ?3)
         ON CONFLICT (note_id, device_id) DO UPDATE SET created_at = ?3, resolved_at = NULL
           WHERE resolved_at IS NOT NULL`,
      )
      .bind(noteId, deviceId, now),
    // Thông báo ghim của người định danh không tự ẩn (Q6), vẫn vào hàng đợi admin (T26).
    db
      .prepare(
        `UPDATE notes SET status = 'hidden_by_reports'
         WHERE id = ?1 AND status = 'visible'
           AND NOT (author_account_id IS NOT NULL AND COALESCE(pinned_until, 0) > ?2)
           AND (SELECT COUNT(*) FROM reports WHERE note_id = ?1 AND resolved_at IS NULL) >= ?3`,
      )
      .bind(noteId, now, REPORTS_TO_HIDE),
  ]);
  return c.json({ reported: true });
});
