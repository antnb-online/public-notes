import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { createAccount, login } from '../helpers/accounts';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';
import { insertAccount, insertNote } from '../helpers/notes';

type Headers = Record<string, string>;
type Comment = {
  id: string;
  body: string;
  created_at: number;
  nickname: string | null;
  avatar_color: string | null;
  author: { display_name: string; verified: boolean } | null;
  mine: boolean;
};

const call = (method: string, path: string, headers: Headers, body?: unknown) =>
  exports.default.fetch(`${ORIGIN}/api/notes/${path}`, {
    method,
    headers: body === undefined ? headers : { ...headers, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const heart = (id: string, headers: Headers) => call('POST', `${id}/reactions`, headers);
const unheart = (id: string, headers: Headers) => call('DELETE', `${id}/reactions`, headers);
const comment = (id: string, headers: Headers, body: unknown) =>
  call('POST', `${id}/comments`, headers, body);
const listComments = (id: string, headers: Headers) => call('GET', `${id}/comments`, headers);

const heartRows = (id: string) =>
  env.DB.prepare('SELECT COUNT(*) AS n FROM reactions WHERE note_id = ?')
    .bind(id)
    .first<number>('n');

describe('thả tim', () => {
  it('POST thả tim, DELETE bỏ tim, trả tổng mới', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const other = await deviceHeaders();
    const id = await insertNote(deviceId);

    const res = await heart(id, headers);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ hearts: 1, hearted_by_me: true });
    expect(await (await heart(id, other.headers)).json()).toEqual({
      hearts: 2,
      hearted_by_me: true,
    });
    expect(await (await unheart(id, headers)).json()).toEqual({ hearts: 1, hearted_by_me: false });
    // Bỏ tim khi chưa thả: không lỗi
    expect(await (await unheart(id, headers)).json()).toEqual({ hearts: 1, hearted_by_me: false });
  });

  it('20 POST song song → 1 dòng', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const id = await insertNote(deviceId);
    const statuses = await Promise.all(
      Array.from({ length: 20 }, () => heart(id, headers).then((r) => r.status)),
    );
    expect(new Set(statuses)).toEqual(new Set([200]));
    expect(await heartRows(id)).toBe(1);
  });

  it('note lưu trữ hoặc bị ẩn → 409; không có hoặc pending của người khác → 404', async () => {
    const owner = await deviceHeaders();
    const other = await deviceHeaders();
    const archived = await insertNote(owner.deviceId, { archived_at: Date.now() });
    const hidden = await insertNote(owner.deviceId, { status: 'hidden_by_reports' });
    const pending = await insertNote(owner.deviceId, {
      image_key: 'k',
      image_status: 'pending',
    });

    for (const id of [archived, hidden]) {
      const res = await heart(id, other.headers);
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ error: { code: 'note_closed' } });
      expect((await unheart(id, other.headers)).status).toBe(409);
    }
    expect((await heart('khong-co', other.headers)).status).toBe(404);
    expect((await heart(pending, other.headers)).status).toBe(404);
    expect((await heart(pending, owner.headers)).status).toBe(200);
  });

  it('thiếu Origin → 403', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const id = await insertNote(deviceId);
    expect((await heart(id, { Cookie: headers.Cookie! })).status).toBe(403);
  });
});

describe('bình luận', () => {
  it('POST 1–200 grapheme, cắt khoảng trắng, NFC; GET cũ → mới', async () => {
    const owner = await deviceHeaders();
    const fan = await deviceHeaders();
    const id = await insertNote(owner.deviceId);

    expect((await comment(id, fan.headers, { body: '   ' })).status).toBe(400);
    expect((await comment(id, fan.headers, { body: 'a'.repeat(201) })).status).toBe(400);
    expect((await comment(id, fan.headers, { body: 5 })).status).toBe(400);
    const first = await comment(id, fan.headers, { body: ' 👍🏽 hay quá ' });
    expect(first.status).toBe(201);
    const created = (await first.json()) as Comment;
    expect(created).toMatchObject({ body: '👍🏽 hay quá', mine: true, author: null });
    expect(created.nickname).toBeTruthy();
    expect((await comment(id, owner.headers, { body: 'a'.repeat(200) })).status).toBe(201);
    expect((await comment(id, owner.headers, { body: 'Việt' })).status).toBe(201);

    const res = await listComments(id, fan.headers);
    expect(res.status).toBe(200);
    const { comments } = (await res.json()) as { comments: Comment[] };
    expect(comments.map((c) => c.body)).toEqual([
      '👍🏽 hay quá',
      'a'.repeat(200),
      'Việt'.normalize('NFC'),
    ]);
    expect(comments.map((c) => c.mine)).toEqual([true, false, false]);
    expect(JSON.stringify(comments)).not.toContain(fan.deviceId);
  });

  it('chưa đăng nhập thì as_identity bị bỏ qua; người định danh mặc định ẩn danh', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const id = await insertNote(deviceId);
    const acc = await createAccount();
    const authed = await login(headers, acc.username, acc.password);
    for (const [h, body] of [
      [headers, { body: 'x', as_identity: true }],
      [authed, { body: 'y' }],
    ] as const) {
      const c = (await (await comment(id, h, body)).json()) as Comment;
      expect(c.author).toBeNull();
      const row = await env.DB.prepare('SELECT * FROM comments WHERE id = ?').bind(c.id).first();
      expect(row).toMatchObject({ author_account_id: null });
      expect(JSON.stringify(row)).not.toContain(acc.id);
    }
  });

  it('bình luận đăng với tên: trả tên kèm ✓, không kèm biệt danh', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const id = await insertNote(deviceId);
    const acc = await createAccount();
    const authed = await login(headers, acc.username, acc.password);
    const res = await comment(id, authed, { body: 'Cảm ơn mọi người', as_identity: true });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      nickname: null,
      avatar_color: null,
      author: { display_name: `Tên ${acc.username}`, verified: true },
    });
  });

  it('không trả bình luận bị ẩn; bình luận đăng với tên không kèm biệt danh', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const id = await insertNote(deviceId);
    const account = await insertAccount('Chị Lan');
    const insert = (status: string, accountId: string | null, at: number) =>
      env.DB.prepare(
        `INSERT INTO comments (id, note_id, device_id, author_account_id, body, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(crypto.randomUUID(), id, deviceId, accountId, status, status, at)
        .run();
    await insert('visible', account, 1);
    await insert('hidden_by_admin', null, 2);
    await insert('deleted', null, 3);
    const { comments } = (await (await listComments(id, headers)).json()) as {
      comments: Comment[];
    };
    expect(comments).toHaveLength(1);
    expect(comments[0]).toMatchObject({
      nickname: null,
      avatar_color: null,
      author: { display_name: 'Chị Lan', verified: true },
    });
  });

  it('note lưu trữ: đọc được, viết → 409; note ẩn: đọc 404, viết 409', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const archived = await insertNote(deviceId, { archived_at: Date.now() });
    const hidden = await insertNote(deviceId, { status: 'hidden_by_admin' });

    expect((await listComments(archived, headers)).status).toBe(200);
    expect((await comment(archived, headers, { body: 'x' })).status).toBe(409);
    expect((await listComments(hidden, headers)).status).toBe(404);
    expect((await comment(hidden, headers, { body: 'x' })).status).toBe(409);
    expect((await listComments('khong-co', headers)).status).toBe(404);
  });
});
