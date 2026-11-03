import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { ViewNote } from '../../src/shared/types';
import { createAccount, login, postJson } from '../helpers/accounts';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';
import { insertAccount, insertNote } from '../helpers/notes';

type Headers = Record<string, string>;
type Queued = { id: string; reports: number; pinned: boolean; author: string };

const DAY = 24 * 60 * 60 * 1000;

async function adminHeaders() {
  const { headers } = await deviceHeaders();
  const boss = await createAccount({ role: 'super_admin' });
  return { headers: await login(headers, boss.username, boss.password), bossId: boss.id };
}

const report = (id: string, headers: Headers) => postJson(`/notes/${id}/reports`, headers);

async function reportBy(id: string, n: number) {
  for (let i = 0; i < n; i++) await report(id, (await deviceHeaders()).headers);
}

const queue = async (headers: Headers) => {
  const res = await exports.default.fetch(`${ORIGIN}/api/admin/reports`, { headers });
  expect(res.status).toBe(200);
  const text = await res.text();
  return { text, notes: (JSON.parse(text) as { notes: Queued[] }).notes };
};

const wallIds = async (headers: Headers) => {
  const res = await exports.default.fetch(`${ORIGIN}/api/wall`, { headers });
  return ((await res.json()) as { notes: ViewNote[] }).notes.map((n) => n.id);
};

const status = (id: string) =>
  env.DB.prepare('SELECT status FROM notes WHERE id = ?').bind(id).first<string>('status');

describe('hàng đợi note bị báo cáo', () => {
  it('có note tự ẩn và thông báo ghim bị báo cáo, kèm số báo cáo; không lộ device_id', async () => {
    const owner = await deviceHeaders();
    const hidden = await insertNote(owner.deviceId);
    await reportBy(hidden, 3);
    const account = await insertAccount('Phòng nhân sự');
    const pinned = await insertNote(owner.deviceId, {
      author_account_id: account,
      pinned_until: Date.now() + DAY,
    });
    await reportBy(pinned, 1);
    const clean = await insertNote(owner.deviceId);
    const { headers } = await adminHeaders();

    const { text, notes } = await queue(headers);
    expect(text).not.toContain(owner.deviceId);
    expect(notes.find((n) => n.id === hidden)).toMatchObject({ reports: 3, pinned: false });
    expect(notes.find((n) => n.id === pinned)).toMatchObject({
      reports: 1,
      pinned: true,
      author: 'Phòng nhân sự',
    });
    expect(notes.map((n) => n.id)).not.toContain(clean);
  });

  it('khôi phục → về đúng vị trí trên tường theo thời gian; báo cáo cũ không làm ẩn lại', async () => {
    const owner = await deviceHeaders();
    const now = Date.now();
    const older = await insertNote(owner.deviceId, { created_at: now - 3000 });
    const target = await insertNote(owner.deviceId, { created_at: now - 2000 });
    const newer = await insertNote(owner.deviceId, { created_at: now - 1000 });
    const reporters = await Promise.all([1, 2, 3].map(() => deviceHeaders()));
    for (const r of reporters) await report(target, r.headers);
    expect(await status(target)).toBe('hidden_by_reports');
    const { headers, bossId } = await adminHeaders();

    expect((await postJson(`/admin/reports/${target}/restore`, headers)).status).toBe(200);
    expect(await status(target)).toBe('visible');
    const ids = (await wallIds(owner.headers)).filter((id) => [older, target, newer].includes(id));
    expect(ids).toEqual([newer, target, older]);

    // Cùng các thiết bị báo lại 1 lần nữa: chỉ khi đủ 3 báo cáo mới thì mới ẩn lại
    await report(target, reporters[0]!.headers);
    expect(await status(target)).toBe('visible');
    const audit = await env.DB.prepare(
      'SELECT account_id, action FROM audit_log WHERE target_id = ?',
    )
      .bind(target)
      .all();
    expect(audit.results).toEqual([{ account_id: bossId, action: 'restore' }]);
    expect((await queue(headers)).notes.map((n) => n.id)).not.toContain(target);
    expect((await postJson(`/admin/reports/${target}/restore`, headers)).status).toBe(404);
  });

  it('khôi phục thông báo ghim = bỏ qua báo cáo, ghim vẫn giữ', async () => {
    const owner = await deviceHeaders();
    const account = await insertAccount('Phòng nhân sự');
    const until = Date.now() + DAY;
    const pinned = await insertNote(owner.deviceId, {
      author_account_id: account,
      pinned_until: until,
    });
    await reportBy(pinned, 2);
    const { headers } = await adminHeaders();
    expect((await postJson(`/admin/reports/${pinned}/restore`, headers)).status).toBe(200);
    expect((await queue(headers)).notes.map((n) => n.id)).not.toContain(pinned);
    const row = await env.DB.prepare('SELECT status, pinned_until FROM notes WHERE id = ?')
      .bind(pinned)
      .first();
    expect(row).toEqual({ status: 'visible', pinned_until: until });
  });

  it('xoá → xoá mềm, ảnh khỏi KV, có audit', async () => {
    const owner = await deviceHeaders();
    const key = crypto.randomUUID();
    await env.IMAGES.put(key, new Uint8Array([1]), { metadata: { mime: 'image/png' } });
    const id = await insertNote(owner.deviceId, { image_key: key, image_status: 'approved' });
    await reportBy(id, 3);
    const { headers, bossId } = await adminHeaders();

    expect((await postJson(`/admin/reports/${id}/delete`, headers)).status).toBe(200);
    expect(await status(id)).toBe('deleted');
    expect(await env.IMAGES.get(key)).toBeNull();
    const audit = await env.DB.prepare(
      'SELECT account_id, action FROM audit_log WHERE target_id = ?',
    )
      .bind(id)
      .all();
    expect(audit.results).toEqual([{ account_id: bossId, action: 'delete' }]);
    expect((await postJson(`/admin/reports/${id}/delete`, headers)).status).toBe(404);
  });

  it('note không trong hàng đợi → 404; người định danh thường → 403', async () => {
    const owner = await deviceHeaders();
    const id = await insertNote(owner.deviceId);
    const { headers } = await adminHeaders();
    expect((await postJson(`/admin/reports/${id}/delete`, headers)).status).toBe(404);
    expect(await status(id)).toBe('visible');

    const user = await createAccount();
    const userHeaders = await login(owner.headers, user.username, user.password);
    expect((await postJson(`/admin/reports/${id}/restore`, userHeaders)).status).toBe(403);
  });
});
