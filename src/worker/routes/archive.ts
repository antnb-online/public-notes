import { Hono } from 'hono';
import type { AppEnv } from '../index';
import { INVALID_CURSOR, decodeCursor, listNotes } from '../lib/note-pages';

export const archive = new Hono<AppEnv>().get('/', async (c) => {
  const rawCursor = c.req.query('cursor');
  const cursor = rawCursor === undefined ? null : decodeCursor(rawCursor);
  if (rawCursor !== undefined && !cursor) return c.json(INVALID_CURSOR, 400);
  return c.json(await listNotes(c.env.DB, c.get('deviceId'), 'archive', cursor));
});
