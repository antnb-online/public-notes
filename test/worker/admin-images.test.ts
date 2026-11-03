import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { ViewNote } from '../../src/shared/types';
import { createAccount, login, postJson } from '../helpers/accounts';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';
import { insertNote } from '../helpers/notes';

type Headers = Record<string, string>;
type Pending = { key: string; note_id: string; body: string; author: string; url: string };

/** Note ẩn danh có ảnh đang chờ duyệt (ảnh có thật trong KV). */
async function pendingNote(deviceId: string, body = 'có ảnh') {
  const key = crypto.randomUUID();
  await env.IMAGES.put(key, new Uint8Array([1, 2, 3]), { metadata: { mime: 'image/png' } });
  const id = await insertNote(deviceId, { body, image_key: key, image_status: 'pending' });
  await env.DB.prepare(
    'INSERT INTO images (key, device_id, mime, bytes, note_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(key, deviceId, 'image/png', 3, id, Date.now())
    .run();
  return { id, key };
}

async function adminHeaders() {
  const { headers } = await deviceHeaders();
  const boss = await createAccount({ role: 'super_admin' });
  return { headers: await login(headers, boss.username, boss.password), bossId: boss.id };
}

const getImage = (key: string, headers: Headers) =>
  exports.default.fetch(`${ORIGIN}/api/images/${key}`, { headers });

const wallNote = async (id: string, headers: Headers) => {
  const res = await exports.default.fetch(`${ORIGIN}/api/wall`, { headers });
  return ((await res.json()) as { notes: ViewNote[] }).notes.find((n) => n.id === id);
};

const auditRows = (key: string) =>
  env.DB.prepare('SELECT account_id, action FROM audit_log WHERE target_id = ?')
    .bind(key)
    .all()
    .then((r) => r.results);

describe('hàng đợi duyệt ảnh', () => {
  it('liệt kê ảnh chờ duyệt kèm chữ và biệt danh, không có device_id; super admin xem được ảnh', async () => {
    const owner = await deviceHeaders();
    const other = await deviceHeaders();
    const { id, key } = await pendingNote(owner.deviceId, 'ảnh mèo');
    const gone = await pendingNote(owner.deviceId);
    await env.DB.prepare("UPDATE notes SET status = 'deleted' WHERE id = ?").bind(gone.id).run();
    const { headers } = await adminHeaders();

    const res = await exports.default.fetch(`${ORIGIN}/api/admin/images`, { headers });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(owner.deviceId);
    const list = (JSON.parse(text) as { images: Pending[] }).images;
    const nickname = await env.DB.prepare('SELECT nickname FROM devices WHERE id = ?')
      .bind(owner.deviceId)
      .first<string>('nickname');
    expect(list.find((i) => i.key === key)).toEqual({
      key,
      note_id: id,
      body: 'ảnh mèo',
      created_at: expect.any(Number),
      author: nickname,
      url: `/api/images/${key}`,
    });
    expect(list.map((i) => i.key)).not.toContain(gone.key);

    expect((await getImage(key, headers)).status).toBe(200);
    expect((await getImage(key, other.headers)).status).toBe(404);
  });

  it('duyệt → mọi người thấy ảnh; có audit; duyệt lại → 404', async () => {
    const owner = await deviceHeaders();
    const other = await deviceHeaders();
    const { id, key } = await pendingNote(owner.deviceId);
    const { headers, bossId } = await adminHeaders();

    expect(await wallNote(id, other.headers)).toBeUndefined();
    const res = await postJson(`/admin/images/${key}/approve`, headers);
    expect(res.status).toBe(200);
    expect((await wallNote(id, other.headers))?.image_url).toBe(`/api/images/${key}`);
    expect((await getImage(key, other.headers)).status).toBe(200);
    expect(await auditRows(key)).toEqual([{ account_id: bossId, action: 'approve' }]);

    expect((await postJson(`/admin/images/${key}/approve`, headers)).status).toBe(404);
    expect(await auditRows(key)).toHaveLength(1);
  });

  it('từ chối → xoá khỏi KV, người đăng thấy nhãn, người khác thấy phần chữ không ảnh', async () => {
    const owner = await deviceHeaders();
    const other = await deviceHeaders();
    const { id, key } = await pendingNote(owner.deviceId, 'chữ vẫn giữ');
    const { headers, bossId } = await adminHeaders();

    expect((await postJson(`/admin/images/${key}/reject`, headers)).status).toBe(200);
    expect(await env.IMAGES.get(key)).toBeNull();
    expect(await wallNote(id, owner.headers)).toMatchObject({
      image_url: null,
      image_label: 'rejected',
    });
    expect(await wallNote(id, other.headers)).toMatchObject({
      body: 'chữ vẫn giữ',
      image_url: null,
      image_label: null,
    });
    expect(await auditRows(key)).toEqual([{ account_id: bossId, action: 'reject' }]);
    expect((await postJson(`/admin/images/${key}/reject`, headers)).status).toBe(404);
  });

  it('từ chối ảnh của note không có chữ → note bị huỷ', async () => {
    const owner = await deviceHeaders();
    const { id, key } = await pendingNote(owner.deviceId, '');
    const { headers } = await adminHeaders();
    await postJson(`/admin/images/${key}/reject`, headers);
    const status = await env.DB.prepare('SELECT status FROM notes WHERE id = ?')
      .bind(id)
      .first<string>('status');
    expect(status).toBe('cancelled');
    expect(await wallNote(id, owner.headers)).toBeUndefined();
  });

  it('người định danh thường không duyệt được', async () => {
    const owner = await deviceHeaders();
    const { key } = await pendingNote(owner.deviceId);
    const user = await createAccount();
    const headers = await login(owner.headers, user.username, user.password);
    expect((await postJson(`/admin/images/${key}/approve`, headers)).status).toBe(403);
    expect((await postJson(`/admin/images/${key}/reject`, headers)).status).toBe(403);
    expect(await env.IMAGES.get(key)).not.toBeNull();
  });
});
