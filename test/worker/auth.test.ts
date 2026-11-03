import { env, exports } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Me } from '../../src/shared/types';
import { createAccount, login, postJson, sidCookie } from '../helpers/accounts';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';

type Headers = Record<string, string>;

const getMe = async (headers: Headers) =>
  (await (await exports.default.fetch(`${ORIGIN}/api/me`, { headers })).json()) as Me;

const postNote = (headers: Headers) => postJson('/notes', headers, { body: 'xin chào' });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('đăng nhập', () => {
  it('đúng mật khẩu → cookie sid an toàn, /api/me có tài khoản; D1 chỉ lưu bản băm', async () => {
    const logs = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'info'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'error'),
    ];
    const { headers } = await deviceHeaders();
    const acc = await createAccount();
    expect((await getMe(headers)).account).toBeNull();

    const res = await postJson('/login', headers, {
      username: ` ${acc.username.toUpperCase()} `,
      password: acc.password,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      display_name: `Tên ${acc.username}`,
      role: 'identified',
      must_change_password: false,
    });
    const setCookie = res.headers.getSetCookie().find((c) => c.startsWith('sid='))!;
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/Secure/);
    expect(setCookie).toMatch(/SameSite=Strict/);
    expect(setCookie).toMatch(/Max-Age=2592000/);

    const token = sidCookie(res)!.slice('sid='.length);
    const authed = { ...headers, Cookie: `${headers.Cookie}; sid=${token}` };
    expect((await getMe(authed)).account).toEqual({
      display_name: `Tên ${acc.username}`,
      role: 'identified',
      must_change_password: false,
    });

    // Không bảng nào chứa mật khẩu thuần hay token thuần.
    const dump = JSON.stringify([
      (await env.DB.prepare('SELECT * FROM accounts').all()).results,
      (await env.DB.prepare('SELECT * FROM sessions').all()).results,
    ]);
    expect(dump).not.toContain(acc.password);
    expect(dump).not.toContain(token);
    for (const spy of logs) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(acc.password);
    }
  });

  it('sai mật khẩu và sai tên đăng nhập trả cùng một lỗi chung', async () => {
    const { headers } = await deviceHeaders();
    const acc = await createAccount();
    const wrongPass = await postJson('/login', headers, { username: acc.username, password: 'x' });
    const wrongUser = await postJson('/login', headers, { username: 'khong-co', password: 'x' });
    const empty = await postJson('/login', headers, {});
    for (const res of [wrongPass, wrongUser, empty]) {
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({
        error: { code: 'wrong_credentials', message: 'Sai tên đăng nhập hoặc mật khẩu' },
      });
      expect(sidCookie(res)).toBeUndefined();
    }
  });

  it('tài khoản bị thu hồi không đăng nhập được', async () => {
    const { headers } = await deviceHeaders();
    const acc = await createAccount();
    await env.DB.prepare('UPDATE accounts SET active = 0 WHERE id = ?').bind(acc.id).run();
    const res = await postJson('/login', headers, acc);
    expect(res.status).toBe(401);
  });

  it('sai 5 lần liên tiếp → khoá 15 phút, kể cả mật khẩu đúng; hết hạn thì vào được', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { headers } = await deviceHeaders();
    const acc = await createAccount();
    for (let i = 0; i < 4; i++) {
      expect((await postJson('/login', headers, { ...acc, password: 'sai' })).status).toBe(401);
    }
    const fifth = await postJson('/login', headers, { ...acc, password: 'sai' });
    expect(fifth.status).toBe(429);
    expect(await fifth.json()).toMatchObject({ error: { code: 'account_locked' } });
    expect((await postJson('/login', headers, acc)).status).toBe(429);

    vi.setSystemTime(Date.now() + 14 * 60 * 1000);
    expect((await postJson('/login', headers, acc)).status).toBe(429);
    vi.setSystemTime(Date.now() + 2 * 60 * 1000);
    expect((await postJson('/login', headers, acc)).status).toBe(200);
  });

  it('đăng nhập đúng xoá bộ đếm lần sai', async () => {
    const { headers } = await deviceHeaders();
    const acc = await createAccount();
    for (let i = 0; i < 4; i++) await postJson('/login', headers, { ...acc, password: 'sai' });
    expect((await postJson('/login', headers, acc)).status).toBe(200);
    for (let i = 0; i < 4; i++) await postJson('/login', headers, { ...acc, password: 'sai' });
    expect((await postJson('/login', headers, acc)).status).toBe(200);
  });
});

describe('phiên', () => {
  it('đăng xuất xoá phiên; cookie cũ thành ẩn danh', async () => {
    const { headers } = await deviceHeaders();
    const acc = await createAccount();
    const authed = await login(headers, acc.username, acc.password);
    const res = await postJson('/logout', authed);
    expect(res.status).toBe(204);
    expect(res.headers.getSetCookie().some((c) => /^sid=;/.test(c))).toBe(true);
    expect((await getMe(authed)).account).toBeNull();
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE account_id = ?')
      .bind(acc.id)
      .first<number>('n');
    expect(left).toBe(0);
  });

  it('phiên bị xoá hoặc tài khoản bị thu hồi → ẩn danh; đổi mật khẩu → 401', async () => {
    const { headers } = await deviceHeaders();
    const acc = await createAccount();
    const authed = await login(headers, acc.username, acc.password);
    await env.DB.prepare('UPDATE accounts SET active = 0 WHERE id = ?').bind(acc.id).run();
    expect((await getMe(authed)).account).toBeNull();
    const res = await postJson('/password', authed, {
      current_password: acc.password,
      new_password: 'mot-mat-khau-moi',
    });
    expect(res.status).toBe(401);

    const acc2 = await createAccount();
    const authed2 = await login(headers, acc2.username, acc2.password);
    await env.DB.prepare('DELETE FROM sessions WHERE account_id = ?').bind(acc2.id).run();
    expect((await getMe(authed2)).account).toBeNull();
  });

  it('phiên hết hạn (30 ngày) không còn hiệu lực', async () => {
    const { headers } = await deviceHeaders();
    const acc = await createAccount();
    const authed = await login(headers, acc.username, acc.password);
    const expires = await env.DB.prepare('SELECT expires_at FROM sessions WHERE account_id = ?')
      .bind(acc.id)
      .first<number>('expires_at');
    expect(expires! - Date.now()).toBeGreaterThan(29.9 * 24 * 60 * 60 * 1000);
    await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE account_id = ?')
      .bind(Date.now() - 1, acc.id)
      .run();
    expect((await getMe(authed)).account).toBeNull();
  });
});

describe('đổi mật khẩu', () => {
  it('must_change_password chặn mọi thao tác ghi khác, đọc vẫn được; đổi xong thì gỡ chặn', async () => {
    const { headers } = await deviceHeaders();
    const acc = await createAccount({ mustChange: true });
    const authed = await login(headers, acc.username, acc.password);
    expect((await getMe(authed)).account?.must_change_password).toBe(true);

    const blocked = await postNote(authed);
    expect(blocked.status).toBe(403);
    expect(await blocked.json()).toMatchObject({ error: { code: 'must_change_password' } });
    const wall = await exports.default.fetch(`${ORIGIN}/api/wall`, { headers: authed });
    expect(wall.status).toBe(200);
    // Thiết bị chưa đăng nhập không bị ảnh hưởng
    expect((await postNote(headers)).status).toBe(201);

    const changed = await postJson('/password', authed, {
      current_password: acc.password,
      new_password: 'mat khau moi dai',
    });
    expect(changed.status).toBe(204);
    expect((await getMe(authed)).account?.must_change_password).toBe(false);
    expect((await postNote(authed)).status).toBe(201);
  });

  it('mật khẩu mới ngắn, mật khẩu hiện tại sai, hoặc trùng cũ → 400', async () => {
    const { headers } = await deviceHeaders();
    const acc = await createAccount();
    const authed = await login(headers, acc.username, acc.password);
    const cases = [
      [{ current_password: acc.password, new_password: '123456789' }, 'weak_password'],
      [{ current_password: 'sai', new_password: 'mat khau moi dai' }, 'wrong_password'],
      [{ current_password: acc.password, new_password: acc.password }, 'same_password'],
    ] as const;
    for (const [body, code] of cases) {
      const res = await postJson('/password', authed, body);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code } });
    }
  });

  it('đổi mật khẩu đăng xuất các phiên khác, giữ phiên hiện tại; mật khẩu cũ hết dùng được', async () => {
    const a = await deviceHeaders();
    const b = await deviceHeaders();
    const acc = await createAccount();
    const here = await login(a.headers, acc.username, acc.password);
    const elsewhere = await login(b.headers, acc.username, acc.password);

    const res = await postJson('/password', here, {
      current_password: acc.password,
      new_password: 'mat khau moi dai',
    });
    expect(res.status).toBe(204);
    expect((await getMe(here)).account).not.toBeNull();
    expect((await getMe(elsewhere)).account).toBeNull();
    expect((await postJson('/login', a.headers, acc)).status).toBe(401);
    expect(
      (
        await postJson('/login', a.headers, {
          username: acc.username,
          password: 'mat khau moi dai',
        })
      ).status,
    ).toBe(200);
  });
});
