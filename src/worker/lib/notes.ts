import { NOTE_VISIBLE_SQL } from './visibility';

/**
 * Trạng thái note với người xem:
 * - `missing`: không có, hoặc người xem không được thấy (pending của người khác)
 * - `hidden`: bị ẩn/xoá/huỷ
 * - `archived`: đã lưu trữ — đọc được, không nhận tim/bình luận
 * - `open`: tương tác được
 */
export async function noteAccess(db: D1Database, noteId: string, deviceId: string) {
  const row = await db
    .prepare(
      `SELECT ${NOTE_VISIBLE_SQL} AS readable, n.status, n.archived_at FROM notes n WHERE n.id = ?2`,
    )
    .bind(deviceId, noteId)
    .first<{ readable: number; status: string; archived_at: number | null }>();
  if (!row) return 'missing';
  if (row.status !== 'visible') return 'hidden';
  if (!row.readable) return 'missing';
  return row.archived_at === null ? 'open' : 'archived';
}

export const NOTE_MISSING = { error: { code: 'not_found', message: 'Không tìm thấy note này' } };
export const NOTE_CLOSED = {
  error: { code: 'note_closed', message: 'Note này không nhận tim hay bình luận nữa' },
};
