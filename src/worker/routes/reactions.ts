import { Hono, type Context } from 'hono';
import type { AppEnv } from '../index';
import { NOTE_CLOSED, NOTE_MISSING, noteAccess } from '../lib/notes';

async function toggleHeart(c: Context<AppEnv>, on: boolean) {
  const db = c.env.DB;
  const noteId = c.req.param('id')!;
  const deviceId = c.get('deviceId');
  const access = await noteAccess(db, noteId, deviceId);
  if (access === 'missing') return c.json(NOTE_MISSING, 404);
  if (access !== 'open') return c.json(NOTE_CLOSED, 409);

  const sql = on
    ? "INSERT OR IGNORE INTO reactions (note_id, device_id, type) VALUES (?, ?, 'heart')"
    : "DELETE FROM reactions WHERE note_id = ? AND device_id = ? AND type = 'heart'";
  await db.prepare(sql).bind(noteId, deviceId).run();

  const hearts = await db
    .prepare("SELECT COUNT(*) AS n FROM reactions WHERE note_id = ? AND type = 'heart'")
    .bind(noteId)
    .first<number>('n');
  return c.json({ hearts, hearted_by_me: on });
}

export const reactions = new Hono<AppEnv>()
  .post('/:id/reactions', (c) => toggleHeart(c, true))
  .delete('/:id/reactions', (c) => toggleHeart(c, false));
