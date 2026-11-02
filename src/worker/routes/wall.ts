import { Hono } from 'hono';
import type { AppEnv } from '../index';
import { INVALID_CURSOR, decodeCursor, listNotes, listPinned } from '../lib/note-pages';

export const wall = new Hono<AppEnv>().get('/', async (c) => {
  const db = c.env.DB;
  const deviceId = c.get('deviceId');
  const now = Date.now();

  const rawCursor = c.req.query('cursor');
  const cursor = rawCursor === undefined ? null : decodeCursor(rawCursor);
  if (rawCursor !== undefined && !cursor) return c.json(INVALID_CURSOR, 400);

  const pinned = cursor ? [] : await listPinned(db, deviceId, now);
  return c.json({ pinned, ...(await listNotes(db, deviceId, 'wall', cursor, now)) });
});
