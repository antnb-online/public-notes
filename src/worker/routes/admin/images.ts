import { Hono } from 'hono';
import type { AppEnv } from '../../index';
import { audit } from '../../lib/audit';

type PendingRow = {
  note_id: string;
  key: string;
  body: string;
  created_at: number;
  nickname: string;
  display_name: string | null;
};

const NOT_PENDING = {
  error: { code: 'not_found', message: 'Ảnh này không còn chờ duyệt' },
};

const isPending = async (db: D1Database, key: string) =>
  !!(await db
    .prepare(
      "SELECT 1 FROM notes WHERE image_key = ? AND image_status = 'pending' AND status = 'visible'",
    )
    .bind(key)
    .first());

// Hàng đợi ảnh chờ duyệt (note ẩn danh có ảnh). Chỉ trả biệt danh, không trả device_id.
export const adminImages = new Hono<AppEnv>()
  .get('/', async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT n.id AS note_id, n.image_key AS key, n.body, n.created_at, d.nickname, a.display_name
       FROM notes n
       JOIN devices d ON d.id = n.device_id
       LEFT JOIN accounts a ON a.id = n.author_account_id
       WHERE n.image_status = 'pending' AND n.status = 'visible'
       ORDER BY n.created_at, n.id
       LIMIT 100`,
    ).all<PendingRow>();
    return c.json({
      images: results.map((r) => ({
        key: r.key,
        note_id: r.note_id,
        body: r.body,
        created_at: r.created_at,
        author: r.display_name ?? r.nickname,
        url: `/api/images/${r.key}`,
      })),
    });
  })
  .post('/:key/approve', async (c) => {
    const db = c.env.DB;
    const key = c.req.param('key');
    if (!(await isPending(db, key))) return c.json(NOT_PENDING, 404);
    await db.batch([
      db
        .prepare(
          "UPDATE notes SET image_status = 'approved' WHERE image_key = ? AND image_status = 'pending'",
        )
        .bind(key),
      audit(db, c.get('account')!.id, 'approve', 'image', key),
    ]);
    return c.json({ ok: true });
  })
  .post('/:key/reject', async (c) => {
    const db = c.env.DB;
    const key = c.req.param('key');
    if (!(await isPending(db, key))) return c.json(NOT_PENDING, 404);

    // Q4: note vẫn đăng phần chữ; note chỉ có ảnh thì huỷ.
    await db.batch([
      db
        .prepare(
          `UPDATE notes SET image_status = 'rejected',
             status = CASE WHEN body = '' THEN 'cancelled' ELSE status END
           WHERE image_key = ? AND image_status = 'pending'`,
        )
        .bind(key),
      audit(db, c.get('account')!.id, 'reject', 'image', key),
    ]);
    await c.env.IMAGES.delete(key);
    return c.json({ ok: true });
  });
