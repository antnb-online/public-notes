import { ARCHIVE_AFTER_MS } from '../../shared/constants';
import { NOTE_VISIBLE_SQL } from './visibility';

/**
 * Trạng thái note với người xem:
 * - `missing`: không có, hoặc người xem không được thấy (pending của người khác)
 * - `hidden`: bị ẩn/xoá/huỷ
 * - `archived`: đã lưu trữ (hoặc quá 14 ngày, không đang ghim) — đọc được, không nhận tim/bình luận
 * - `open`: tương tác được
 */
export async function noteAccess(
  db: D1Database,
  noteId: string,
  deviceId: string,
  now = Date.now(),
) {
  const row = await db
    .prepare(
      `SELECT ${NOTE_VISIBLE_SQL} AS readable, n.status,
         (n.archived_at IS NOT NULL OR n.created_at < ?3)
           AND (n.pinned_until IS NULL OR n.pinned_until <= ?4) AS archived
       FROM notes n WHERE n.id = ?2`,
    )
    .bind(deviceId, noteId, now - ARCHIVE_AFTER_MS, now)
    .first<{ readable: number; status: string; archived: number }>();
  if (!row) return 'missing';
  if (row.status !== 'visible') return 'hidden';
  if (!row.readable) return 'missing';
  return row.archived ? 'archived' : 'open';
}

export const NOTE_MISSING = { error: { code: 'not_found', message: 'Không tìm thấy note này' } };
export const NOTE_CLOSED = {
  error: { code: 'note_closed', message: 'Note này không nhận tim hay bình luận nữa' },
};
