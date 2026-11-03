import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { audit } from '../../src/worker/lib/audit';
import { createAccount, login } from '../helpers/accounts';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';
import { insertNote } from '../helpers/notes';

const get = (path: string, headers: Record<string, string>) =>
  exports.default.fetch(`${ORIGIN}/api/admin${path}`, { headers });

describe('quyền vào /api/admin', () => {
  it('chưa đăng nhập → 401; người định danh thường → 403; super admin → 200', async () => {
    const { headers } = await deviceHeaders();
    const res = await get('/summary', headers);
    expect(res.status).toBe(401);

    const user = await createAccount();
    const userRes = await get('/summary', await login(headers, user.username, user.password));
    expect(userRes.status).toBe(403);
    expect(await userRes.json()).toMatchObject({ error: { code: 'forbidden' } });
    // Cả đường không tồn tại cũng bị chặn trước, không lộ route nào có
    expect((await get('/khong-co', headers)).status).toBe(401);

    const boss = await createAccount({ role: 'super_admin' });
    const bossRes = await get('/summary', await login(headers, boss.username, boss.password));
    expect(bossRes.status).toBe(200);
  });

  it('summary đếm ảnh chờ duyệt và note bị tự ẩn', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const boss = await createAccount({ role: 'super_admin' });
    const authed = await login(headers, boss.username, boss.password);
    const before = (await (await get('/summary', authed)).json()) as Record<string, number>;
    await insertNote(deviceId, { image_key: 'a', image_status: 'pending' });
    await insertNote(deviceId, { image_key: 'b', image_status: 'pending', status: 'deleted' });
    await insertNote(deviceId, { status: 'hidden_by_reports' });
    const after = (await (await get('/summary', authed)).json()) as Record<string, number>;
    expect(after).toEqual({
      pending_images: before.pending_images! + 1,
      reported_notes: before.reported_notes! + 1,
    });
  });
});

describe('audit', () => {
  it('ghi một dòng cùng batch với thao tác chính', async () => {
    const boss = await createAccount({ role: 'super_admin' });
    const { deviceId } = await deviceHeaders();
    const id = await insertNote(deviceId);
    await env.DB.batch([
      env.DB.prepare("UPDATE notes SET status = 'hidden_by_admin' WHERE id = ?").bind(id),
      audit(env.DB, boss.id, 'hide', 'note', id),
    ]);
    const row = await env.DB.prepare('SELECT * FROM audit_log WHERE target_id = ?')
      .bind(id)
      .first();
    expect(row).toMatchObject({ account_id: boss.id, action: 'hide', target_type: 'note' });
  });
});
