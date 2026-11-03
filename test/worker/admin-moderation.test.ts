import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { ViewComment, ViewNote } from '../../src/shared/types';
import { createAccount, login, postJson } from '../helpers/accounts';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';
import { insertNote } from '../helpers/notes';

type Headers = Record<string, string>;

async function adminHeaders() {
  const { headers } = await deviceHeaders();
  const boss = await createAccount({ role: 'super_admin' });
  return { headers: await login(headers, boss.username, boss.password), bossId: boss.id };
}

const wallNote = async (id: string, headers: Headers) => {
  const res = await exports.default.fetch(`${ORIGIN}/api/wall`, { headers });
  return ((await res.json()) as { notes: ViewNote[] }).notes.find((n) => n.id === id);
};

const comments = async (noteId: string, headers: Headers) => {
  const res = await exports.default.fetch(`${ORIGIN}/api/notes/${noteId}/comments`, { headers });
  return ((await res.json()) as { comments: ViewComment[] }).comments;
};

const auditRows = (targetId: string) =>
  env.DB.prepare(
    'SELECT account_id, action, target_type FROM audit_log WHERE target_id = ? ORDER BY created_at',
  )
    .bind(targetId)
    .all()
    .then((r) => r.results);

const noteRow = (id: string) =>
  env.DB.prepare('SELECT status, image_status FROM notes WHERE id = ?').bind(id).first();

async function noteWithImage(deviceId: string, body: string) {
  const key = crypto.randomUUID();
  await env.IMAGES.put(key, new Uint8Array([1]), { metadata: { mime: 'image/png' } });
  const id = await insertNote(deviceId, { body, image_key: key, image_status: 'approved' });
  return { id, key };
}

describe('ẩn/xoá note ngay trên tường', () => {
  it('ẩn → rời tường, có audit; ẩn lần nữa → 404, không thêm audit', async () => {
    const owner = await deviceHeaders();
    const id = await insertNote(owner.deviceId);
    const { headers, bossId } = await adminHeaders();

    expect((await postJson(`/admin/notes/${id}/hide`, headers)).status).toBe(200);
    expect(await noteRow(id)).toMatchObject({ status: 'hidden_by_admin' });
    expect(await wallNote(id, owner.headers)).toBeUndefined();
    expect((await postJson(`/admin/notes/${id}/hide`, headers)).status).toBe(404);
    expect(await auditRows(id)).toEqual([
      { account_id: bossId, action: 'hide', target_type: 'note' },
    ]);
  });

  it('xoá → xoá mềm và xoá ảnh khỏi KV (kể cả note đang ẩn); xoá lần nữa → 404', async () => {
    const owner = await deviceHeaders();
    const { id, key } = await noteWithImage(owner.deviceId, 'có ảnh');
    const { headers, bossId } = await adminHeaders();
    await postJson(`/admin/notes/${id}/hide`, headers);

    expect((await postJson(`/admin/notes/${id}/delete`, headers)).status).toBe(200);
    expect(await noteRow(id)).toMatchObject({ status: 'deleted' });
    expect(await env.IMAGES.get(key)).toBeNull();
    expect((await postJson(`/admin/notes/${id}/delete`, headers)).status).toBe(404);
    expect(await auditRows(id)).toEqual([
      { account_id: bossId, action: 'hide', target_type: 'note' },
      { account_id: bossId, action: 'delete', target_type: 'note' },
    ]);
  });

  it('xoá ảnh → KV mất ảnh, note còn chữ; note chỉ có ảnh thì bị huỷ', async () => {
    const owner = await deviceHeaders();
    const other = await deviceHeaders();
    const withText = await noteWithImage(owner.deviceId, 'vẫn còn chữ');
    const onlyImage = await noteWithImage(owner.deviceId, '');
    const { headers, bossId } = await adminHeaders();

    expect((await postJson(`/admin/notes/${withText.id}/image/delete`, headers)).status).toBe(200);
    expect(await env.IMAGES.get(withText.key)).toBeNull();
    expect(await wallNote(withText.id, other.headers)).toMatchObject({
      body: 'vẫn còn chữ',
      image_url: null,
    });
    expect(await auditRows(withText.key)).toEqual([
      { account_id: bossId, action: 'delete', target_type: 'image' },
    ]);
    expect((await postJson(`/admin/notes/${withText.id}/image/delete`, headers)).status).toBe(404);

    await postJson(`/admin/notes/${onlyImage.id}/image/delete`, headers);
    expect(await noteRow(onlyImage.id)).toMatchObject({ status: 'cancelled' });
  });
});

describe('ẩn/xoá bình luận', () => {
  it('ẩn hoặc xoá → không còn trong danh sách; có audit; lặp lại → 404', async () => {
    const owner = await deviceHeaders();
    const noteId = await insertNote(owner.deviceId);
    const add = async (body: string) =>
      (
        (await (await postJson(`/notes/${noteId}/comments`, owner.headers, { body })).json()) as {
          id: string;
        }
      ).id;
    const a = await add('bình luận a');
    const b = await add('bình luận b');
    const keep = await add('bình luận giữ');
    const { headers, bossId } = await adminHeaders();

    expect((await postJson(`/admin/comments/${a}/hide`, headers)).status).toBe(200);
    expect((await postJson(`/admin/comments/${b}/delete`, headers)).status).toBe(200);
    expect((await comments(noteId, owner.headers)).map((cm) => cm.id)).toEqual([keep]);
    expect((await postJson(`/admin/comments/${a}/hide`, headers)).status).toBe(404);
    expect((await postJson(`/admin/comments/${b}/delete`, headers)).status).toBe(404);
    // Bình luận đã ẩn vẫn xoá được
    expect((await postJson(`/admin/comments/${a}/delete`, headers)).status).toBe(200);
    expect(await auditRows(a)).toEqual([
      { account_id: bossId, action: 'hide', target_type: 'comment' },
      { account_id: bossId, action: 'delete', target_type: 'comment' },
    ]);
  });
});

describe('quyền', () => {
  it('người định danh thường → 403, không đổi gì', async () => {
    const owner = await deviceHeaders();
    const id = await insertNote(owner.deviceId);
    const user = await createAccount();
    const headers = await login(owner.headers, user.username, user.password);
    for (const path of [`/admin/notes/${id}/hide`, `/admin/notes/${id}/delete`]) {
      expect((await postJson(path, headers)).status).toBe(403);
    }
    expect(await noteRow(id)).toMatchObject({ status: 'visible' });
  });
});
