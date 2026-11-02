import { Hono } from 'hono';
import type { AppEnv } from '../index';
import { NOTE_COLUMNS_SQL, NOTE_VISIBLE_SQL, type NoteRow, toViewNote } from '../lib/visibility';

const PAGE_SIZE = 30;

// Cursor = base64url("created_at:id") của note cuối trang trước.
const encodeCursor = (row: NoteRow) =>
  btoa(`${row.created_at}:${row.id}`).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function decodeCursor(cursor: string) {
  let text: string;
  try {
    text = atob(cursor.replace(/-/g, '+').replace(/_/g, '/'));
  } catch {
    return null;
  }
  const match = /^(\d{1,15}):([\w-]{1,64})$/.exec(text);
  return match ? { createdAt: Number(match[1]), id: match[2]! } : null;
}

// ?1 = device_id người xem, ?2 = now
const BASE_SQL = `SELECT ${NOTE_COLUMNS_SQL}
  WHERE n.wall_id = 'main' AND n.archived_at IS NULL AND ${NOTE_VISIBLE_SQL}`;

export const wall = new Hono<AppEnv>().get('/', async (c) => {
  const db = c.env.DB;
  const deviceId = c.get('deviceId');
  const now = Date.now();

  const rawCursor = c.req.query('cursor');
  const cursor = rawCursor === undefined ? null : decodeCursor(rawCursor);
  if (rawCursor !== undefined && !cursor) {
    return c.json({ error: { code: 'invalid_cursor', message: 'Trang không hợp lệ' } }, 400);
  }

  const pinned = cursor
    ? []
    : (
        await db
          .prepare(`${BASE_SQL} AND n.pinned_until > ?2 ORDER BY n.created_at DESC, n.id DESC`)
          .bind(deviceId, now)
          .all<NoteRow>()
      ).results;

  // ?3, ?4 = created_at, id của cursor (NULL ở trang đầu)
  const { results } = await db
    .prepare(
      `${BASE_SQL} AND (n.pinned_until IS NULL OR n.pinned_until <= ?2)
         AND (?3 IS NULL OR n.created_at < ?3 OR (n.created_at = ?3 AND n.id < ?4))
       ORDER BY n.created_at DESC, n.id DESC LIMIT ?5`,
    )
    .bind(deviceId, now, cursor?.createdAt ?? null, cursor?.id ?? null, PAGE_SIZE + 1)
    .all<NoteRow>();
  const page = results.slice(0, PAGE_SIZE);

  return c.json({
    pinned: pinned.map((row) => toViewNote(row, now)),
    notes: page.map((row) => toViewNote(row, now)),
    next_cursor: results.length > PAGE_SIZE ? encodeCursor(page[PAGE_SIZE - 1]!) : null,
  });
});
