import { ARCHIVE_AFTER_MS } from '../../shared/constants';
import { NOTE_COLUMNS_SQL, NOTE_VISIBLE_SQL, type NoteRow, toViewNote } from './visibility';

// Danh sách note theo trang cho tường và lưu trữ (keyset theo created_at, id; mới nhất trước).
// Tham số SQL: ?1 device_id người xem, ?2 now, ?3/?4 created_at/id của cursor,
// ?5 số dòng lấy, ?6 mốc lưu trữ (now − 14 ngày).

const PAGE_SIZE = 30;

const NOT_PINNED_NOW = '(n.pinned_until IS NULL OR n.pinned_until <= ?2)';
// Lưu trữ = cron đã đánh dấu, hoặc đã quá 14 ngày mà cron chưa chạy (lọc theo thời gian, P0-10).
// Note đang ghim luôn ở trên tường.
const ARCHIVED = `(n.archived_at IS NOT NULL OR n.created_at < ?6) AND ${NOT_PINNED_NOW}`;
const ON_WALL = `n.archived_at IS NULL AND n.created_at >= ?6 AND ${NOT_PINNED_NOW}`;

const BASE_SQL = `SELECT ${NOTE_COLUMNS_SQL} WHERE n.wall_id = 'main' AND ${NOTE_VISIBLE_SQL}`;

// Cursor = base64url("created_at:id") của note cuối trang trước.
const encodeCursor = (row: NoteRow) =>
  btoa(`${row.created_at}:${row.id}`).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function decodeCursor(cursor: string) {
  let text: string;
  try {
    text = atob(cursor.replace(/-/g, '+').replace(/_/g, '/'));
  } catch {
    return null;
  }
  const match = /^(\d{1,15}):([\w-]{1,64})$/.exec(text);
  return match ? { createdAt: Number(match[1]), id: match[2]! } : null;
}

export type Cursor = NonNullable<ReturnType<typeof decodeCursor>>;

export const INVALID_CURSOR = { error: { code: 'invalid_cursor', message: 'Trang không hợp lệ' } };

export async function listNotes(
  db: D1Database,
  deviceId: string,
  where: 'wall' | 'archive',
  cursor: Cursor | null,
  now = Date.now(),
) {
  const { results } = await db
    .prepare(
      `${BASE_SQL} AND ${where === 'wall' ? ON_WALL : ARCHIVED}
         AND (?3 IS NULL OR n.created_at < ?3 OR (n.created_at = ?3 AND n.id < ?4))
       ORDER BY n.created_at DESC, n.id DESC LIMIT ?5`,
    )
    .bind(
      deviceId,
      now,
      cursor?.createdAt ?? null,
      cursor?.id ?? null,
      PAGE_SIZE + 1,
      now - ARCHIVE_AFTER_MS,
    )
    .all<NoteRow>();
  const page = results.slice(0, PAGE_SIZE);
  return {
    notes: page.map((row) => toViewNote(row, now)),
    next_cursor: results.length > PAGE_SIZE ? encodeCursor(page[PAGE_SIZE - 1]!) : null,
  };
}

/** Note đang ghim (mới nhất trước), chỉ ở trang đầu của tường. */
export async function listPinned(db: D1Database, deviceId: string, now = Date.now()) {
  const { results } = await db
    .prepare(`${BASE_SQL} AND n.pinned_until > ?2 ORDER BY n.created_at DESC, n.id DESC`)
    .bind(deviceId, now)
    .all<NoteRow>();
  return results.map((row) => toViewNote(row, now));
}

/**
 * Số note thường mới hơn `ts` trên tường (T16: "Có N note mới"). Không đếm note của chính
 * người xem — note mình vừa đăng đã có sẵn trên màn hình.
 */
export async function countSince(db: D1Database, deviceId: string, ts: number, now = Date.now()) {
  return db
    .prepare(
      `SELECT COUNT(*) AS n FROM notes n
       WHERE n.wall_id = 'main' AND ${NOTE_VISIBLE_SQL} AND ${ON_WALL}
         AND n.device_id != ?1 AND n.created_at > ?3`,
    )
    .bind(deviceId, now, ts, null, null, now - ARCHIVE_AFTER_MS)
    .first<number>('n');
}
