import { Hono } from 'hono';
import { COMMENT_MAX } from '../../shared/constants';
import { graphemeLength } from '../../shared/text';
import type { ViewComment } from '../../shared/types';
import type { AppEnv } from '../index';
import { BANNED, bannedMatcher } from '../lib/banned-words';
import { NOTE_CLOSED, NOTE_MISSING, noteAccess } from '../lib/notes';

type CommentRow = {
  id: string;
  body: string;
  created_at: number;
  mine: number;
  nickname: string;
  avatar_color: string;
  display_name: string | null;
  active: number | null;
};

// Cùng quy tắc với note: bình luận "Đăng với tên" không kèm biệt danh.
const toViewComment = (row: CommentRow): ViewComment => {
  const named = row.display_name !== null;
  return {
    id: row.id,
    body: row.body,
    created_at: row.created_at,
    nickname: named ? null : row.nickname,
    avatar_color: named ? null : row.avatar_color,
    author: named ? { display_name: row.display_name!, verified: row.active === 1 } : null,
    mine: row.mine === 1,
  };
};

// ?1 = device_id người xem
const SELECT_SQL = `SELECT cm.id, cm.body, cm.created_at, cm.device_id = ?1 AS mine,
    d.nickname, d.avatar_color, a.display_name, a.active
  FROM comments cm
  JOIN devices d ON d.id = cm.device_id
  LEFT JOIN accounts a ON a.id = cm.author_account_id`;

export const comments = new Hono<AppEnv>()
  .get('/:id/comments', async (c) => {
    const noteId = c.req.param('id');
    const deviceId = c.get('deviceId');
    const access = await noteAccess(c.env.DB, noteId, deviceId);
    if (access === 'missing' || access === 'hidden') return c.json(NOTE_MISSING, 404);

    const { results } = await c.env.DB.prepare(
      `${SELECT_SQL} WHERE cm.note_id = ?2 AND cm.status = 'visible' ORDER BY cm.created_at, cm.id`,
    )
      .bind(deviceId, noteId)
      .all<CommentRow>();
    return c.json({ comments: results.map(toViewComment) });
  })
  .post('/:id/comments', async (c) => {
    const noteId = c.req.param('id');
    const deviceId = c.get('deviceId');
    const input = await c.req.json<{ body?: unknown; as_identity?: unknown }>().catch(() => null);
    if (typeof input?.body !== 'string') {
      return c.json(
        { error: { code: 'invalid_request', message: 'Dữ liệu gửi lên không hợp lệ' } },
        400,
      );
    }
    const tooLong = () =>
      c.json(
        { error: { code: 'invalid_length', message: `Bình luận cần 1–${COMMENT_MAX} ký tự` } },
        400,
      );
    if (input.body.length > COMMENT_MAX * 20) return tooLong();
    const body = input.body.normalize('NFC').trim();
    const length = graphemeLength(body);
    if (length === 0 || length > COMMENT_MAX) return tooLong();
    if ((await bannedMatcher(c.env.DB))(body)) return c.json(BANNED, 422);

    const access = await noteAccess(c.env.DB, noteId, deviceId);
    if (access === 'missing') return c.json(NOTE_MISSING, 404);
    if (access !== 'open') return c.json(NOTE_CLOSED, 409);

    // "Đăng với tên" chỉ khi người định danh chủ động chọn; mặc định ẩn danh (D25).
    const authorId = input.as_identity === true ? (c.get('account')?.id ?? null) : null;
    const id = crypto.randomUUID();
    await c.env.DB.prepare(
      `INSERT INTO comments (id, note_id, device_id, author_account_id, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
      .bind(id, noteId, deviceId, authorId, body, Date.now())
      .run();
    const row = await c.env.DB.prepare(`${SELECT_SQL} WHERE cm.id = ?2`)
      .bind(deviceId, id)
      .first<CommentRow>();
    return c.json(toViewComment(row!), 201);
  });
