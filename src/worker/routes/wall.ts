import { Hono } from 'hono';
import type { AppEnv } from '../index';
import { INVALID_CURSOR, countSince, decodeCursor, listNotes, listPinned } from '../lib/note-pages';

export const wall = new Hono<AppEnv>()
  .get('/', async (c) => {
    const db = c.env.DB;
    const deviceId = c.get('deviceId');
    const now = Date.now();

    const rawCursor = c.req.query('cursor');
    const cursor = rawCursor === undefined ? null : decodeCursor(rawCursor);
    if (rawCursor !== undefined && !cursor) return c.json(INVALID_CURSOR, 400);

    const pinned = cursor ? [] : await listPinned(db, deviceId, now);
    return c.json({ pinned, ...(await listNotes(db, deviceId, 'wall', cursor, now)) });
  })
  .get('/since', async (c) => {
    const ts = c.req.query('ts') ?? '';
    if (!/^\d{1,15}$/.test(ts)) {
      return c.json({ error: { code: 'invalid_ts', message: 'Mốc thời gian không hợp lệ' } }, 400);
    }
    return c.json({ count: await countSince(c.env.DB, c.get('deviceId'), Number(ts)) });
  });
