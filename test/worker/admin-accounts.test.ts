import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { Me, ViewNote } from '../../src/shared/types';
import { createAccount, login, postJson } from '../helpers/accounts';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';

type Headers = Record<string, string>;
type Created = { id: string; username: string; display_name: string; temp_password: string };

async function adminHeaders() {
  const { headers } = await deviceHeaders();
  const boss = await createAccount({ role: 'super_admin' });
  return { headers: await login(headers, boss.username, boss.password), boss };
}

const getMe = async (headers: Headers) =>
  (await (await exports.default.fetch(`${ORIGIN}/api/me`, { headers })).json()) as Me;

const accountRow = (id: string) =>
  env.DB.prepare('SELECT * FROM accounts WHERE id = ?').bind(id).first<Record<string, unknown>>();

const auditActions = (id: string) =>
  env.DB.prepare('SELECT action FROM audit_log WHERE target_id = ? ORDER BY created_at')
    .bind(id)
    .all<{ action: string }>()
    .then((r) => r.results.map((x) => x.action));

let seq = 0;
const uniqueName = () => `nv.${Date.now().toString(36)}${++seq}`;

async function create(headers: Headers, body: Record<string, unknown>) {
  return postJson('/admin/accounts', headers, body);
}

describe('cấp tài khoản định danh', () => {
  it('tạo → mật khẩu tạm trả một lần, D1 chỉ có bản băm; đăng nhập được và bị buộc đổi mật khẩu', async () => {
    const { headers } = await adminHeaders();
    const username = uniqueName();
    const res = await create(headers, {
      username: ` ${username.toUpperCase()} `,
      display_name: 'Chị Lan',
    });
    expect(res.status).toBe(201);
    const created = (await res.json()) as Created;
    expect(created).toMatchObject({ username, display_name: 'Chị Lan' });
    expect(created.temp_password).toHaveLength(16);

    const row = (await accountRow(created.id))!;
    expect(row).toMatchObject({ role: 'identified', must_change_password: 1, active: 1 });
    expect(JSON.stringify(row)).not.toContain(created.temp_password);
    expect(await auditActions(created.id)).toEqual(['create']);

    const user = await deviceHeaders();
    const authed = await login(user.headers, username, created.temp_password);
    expect((await getMe(authed)).account).toMatchObject({
      display_name: 'Chị Lan',
      role: 'identified',
      must_change_password: true,
    });
  });

  it('gửi role=super_admin bị bỏ qua; trùng tên → 409; tên sai dạng → 400', async () => {
    const { headers } = await adminHeaders();
    const username = uniqueName();
    const res = await create(headers, { username, display_name: 'X', role: 'super_admin' });
    const created = (await res.json()) as Created;
    expect((await accountRow(created.id))!.role).toBe('identified');

    const dup = await create(headers, { username, display_name: 'Y' });
    expect(dup.status).toBe(409);
    expect(await dup.json()).toMatchObject({ error: { code: 'username_taken' } });

    for (const bad of [
      { username: 'ab', display_name: 'X' },
      { username: 'có dấu', display_name: 'X' },
      { username: uniqueName(), display_name: '  ' },
      { username: uniqueName(), display_name: 'x'.repeat(51) },
    ]) {
      expect((await create(headers, bad)).status).toBe(400);
    }
  });
});

describe('thu hồi và đặt lại mật khẩu', () => {
  it('thu hồi → phiên cũ thành ẩn danh ngay; note cũ còn tên nhưng mất ✓', async () => {
    const { headers } = await adminHeaders();
    const acc = await createAccount();
    const user = await deviceHeaders();
    const authed = await login(user.headers, acc.username, acc.password);
    const note = (await (
      await postJson('/notes', authed, { body: 'Thông báo cũ', as_identity: true })
    ).json()) as { id: string };

    expect((await postJson(`/admin/accounts/${acc.id}/revoke`, headers)).status).toBe(200);
    expect((await getMe(authed)).account).toBeNull();
    expect((await postJson('/login', user.headers, acc)).status).toBe(401);
    const wall = (await (
      await exports.default.fetch(`${ORIGIN}/api/wall`, { headers: user.headers })
    ).json()) as { notes: ViewNote[] };
    expect(wall.notes.find((n) => n.id === note.id)?.author).toEqual({
      display_name: `Tên ${acc.username}`,
      verified: false,
    });
    expect(await auditActions(acc.id)).toEqual(['revoke']);
    expect((await postJson(`/admin/accounts/${acc.id}/revoke`, headers)).status).toBe(404);
  });

  it('đặt lại → mật khẩu cũ hết dùng, phiên cũ bị xoá, mở khoá, mật khẩu tạm buộc đổi', async () => {
    const { headers } = await adminHeaders();
    const acc = await createAccount();
    const user = await deviceHeaders();
    const authed = await login(user.headers, acc.username, acc.password);
    await env.DB.prepare('UPDATE accounts SET locked_until = ?, failed_logins = 3 WHERE id = ?')
      .bind(Date.now() + 60_000, acc.id)
      .run();

    const res = await postJson(`/admin/accounts/${acc.id}/reset-password`, headers);
    expect(res.status).toBe(200);
    const { temp_password } = (await res.json()) as { temp_password: string };
    expect((await getMe(authed)).account).toBeNull();
    expect((await postJson('/login', user.headers, acc)).status).toBe(401);
    const again = await login(user.headers, acc.username, temp_password);
    expect((await getMe(again)).account?.must_change_password).toBe(true);
    expect(await auditActions(acc.id)).toEqual(['reset_password']);
  });

  it('không thu hồi hay đặt lại được super admin, phiên của super admin còn nguyên', async () => {
    const { headers, boss } = await adminHeaders();
    for (const action of ['revoke', 'reset-password']) {
      expect((await postJson(`/admin/accounts/${boss.id}/${action}`, headers)).status).toBe(404);
    }
    expect((await getMe(headers)).account?.role).toBe('super_admin');
    expect(await auditActions(boss.id)).toEqual([]);
  });

  it('danh sách không có hash mật khẩu; người định danh thường → 403', async () => {
    const { headers } = await adminHeaders();
    const res = await exports.default.fetch(`${ORIGIN}/api/admin/accounts`, { headers });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain('pbkdf2');
    expect(text).not.toContain('password_hash');

    const acc = await createAccount();
    const user = await login((await deviceHeaders()).headers, acc.username, acc.password);
    expect((await create(user, { username: uniqueName(), display_name: 'X' })).status).toBe(403);
  });
});
