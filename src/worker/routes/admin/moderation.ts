import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../index';
import { audit } from '../../lib/audit';

// Ẩn/xoá ngay trên tường (T27). Xoá là xoá mềm (giữ dòng cho audit); ảnh thì xoá khỏi KV.

const notFound = (what: string) => ({
  error: { code: 'not_found', message: `Không tìm thấy ${what}, có thể đã bị ẩn hoặc xoá` },
});

type Ctx = Context<AppEnv>;

/** Chạy `update` cùng audit trong một batch; không đổi dòng nào → 404, không ghi audit. */
async function moderate(
  c: Ctx,
  update: D1PreparedStatement,
  action: string,
  targetType: 'note' | 'comment' | 'image',
  targetId: string,
  what: string,
) {
  const db = c.env.DB;
  const [result] = await db.batch([
    update,
    audit(db, c.get('account')!.id, action, targetType, targetId, { onlyIfChanged: true }),
  ]);
  return result!.meta.changes > 0 ? null : c.json(notFound(what), 404);
}

export const adminModeration = new Hono<AppEnv>()
  .post('/notes/:id/hide', async (c) => {
    const id = c.req.param('id');
    const update = c.env.DB.prepare(
      "UPDATE notes SET status = 'hidden_by_admin' WHERE id = ? AND status = 'visible'",
    ).bind(id);
    return (await moderate(c, update, 'hide', 'note', id, 'note')) ?? c.json({ ok: true });
  })
  .post('/notes/:id/delete', async (c) => {
    const id = c.req.param('id');
    const imageKey = await c.env.DB.prepare('SELECT image_key FROM notes WHERE id = ?')
      .bind(id)
      .first<string | null>('image_key');
    const update = c.env.DB.prepare(
      `UPDATE notes SET status = 'deleted'
       WHERE id = ? AND status IN ('visible', 'hidden_by_admin', 'hidden_by_reports')`,
    ).bind(id);
    const failed = await moderate(c, update, 'delete', 'note', id, 'note');
    if (failed) return failed;
    if (imageKey) await c.env.IMAGES.delete(imageKey);
    return c.json({ ok: true });
  })
  .post('/notes/:id/image/delete', async (c) => {
    const id = c.req.param('id');
    const imageKey = await c.env.DB.prepare(
      "SELECT image_key FROM notes WHERE id = ? AND image_status IN ('pending', 'approved')",
    )
      .bind(id)
      .first<string | null>('image_key');
    if (!imageKey) return c.json(notFound('ảnh'), 404);
    // Như từ chối ảnh (Q4): note còn chữ thì giữ, chỉ có ảnh thì huỷ.
    const update = c.env.DB.prepare(
      `UPDATE notes SET image_status = 'rejected',
         status = CASE WHEN body = '' THEN 'cancelled' ELSE status END
       WHERE id = ? AND image_status IN ('pending', 'approved')`,
    ).bind(id);
    const failed = await moderate(c, update, 'delete', 'image', imageKey, 'ảnh');
    if (failed) return failed;
    await c.env.IMAGES.delete(imageKey);
    return c.json({ ok: true });
  })
  .post('/comments/:id/hide', async (c) => {
    const id = c.req.param('id');
    const update = c.env.DB.prepare(
      "UPDATE comments SET status = 'hidden_by_admin' WHERE id = ? AND status = 'visible'",
    ).bind(id);
    return (await moderate(c, update, 'hide', 'comment', id, 'bình luận')) ?? c.json({ ok: true });
  })
  .post('/comments/:id/delete', async (c) => {
    const id = c.req.param('id');
    const update = c.env.DB.prepare(
      "UPDATE comments SET status = 'deleted' WHERE id = ? AND status IN ('visible', 'hidden_by_admin')",
    ).bind(id);
    return (
      (await moderate(c, update, 'delete', 'comment', id, 'bình luận')) ?? c.json({ ok: true })
    );
  });
