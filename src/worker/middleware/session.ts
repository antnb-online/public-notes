import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../index';
import { newToken, sha256 } from '../lib/crypto';

// Phiên tài khoản định danh: cookie `sid` → sessions (lưu SHA-256 của token) → accounts đang hoạt động.
// Không liên kết với thiết bị: không bảng nào nối sessions/accounts với devices.

const COOKIE = 'sid';
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: 'Strict', path: '/' } as const;

export type Account = {
  id: string;
  display_name: string;
  role: 'identified' | 'super_admin';
  must_change_password: boolean;
  session_id: string;
};

// Khi phải đổi mật khẩu, chỉ được gọi các route ghi này.
const ALLOWED_WHILE_MUST_CHANGE = new Set(['/api/login', '/api/logout', '/api/password']);

export async function startSession(c: Context<AppEnv>, accountId: string) {
  const token = newToken();
  const now = Date.now();
  await c.env.DB.prepare(
    'INSERT INTO sessions (id, account_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
  )
    .bind(await sha256(token), accountId, now + MAX_AGE_SECONDS * 1000, now)
    .run();
  setCookie(c, COOKIE, token, { ...COOKIE_OPTIONS, maxAge: MAX_AGE_SECONDS });
}

export const endSessionCookie = (c: Context<AppEnv>) => deleteCookie(c, COOKIE, COOKIE_OPTIONS);

export const session = createMiddleware<AppEnv>(async (c, next) => {
  c.set('account', null);
  const token = getCookie(c, COOKIE);
  if (token) {
    const row = await c.env.DB.prepare(
      `SELECT a.id, a.display_name, a.role, a.must_change_password, s.id AS session_id
       FROM sessions s JOIN accounts a ON a.id = s.account_id
       WHERE s.id = ? AND s.expires_at > ? AND a.active = 1`,
    )
      .bind(await sha256(token), Date.now())
      .first<Omit<Account, 'must_change_password'> & { must_change_password: number }>();
    if (row) c.set('account', { ...row, must_change_password: row.must_change_password === 1 });
  }

  const account = c.get('account');
  if (
    account?.must_change_password &&
    c.req.method !== 'GET' &&
    c.req.method !== 'HEAD' &&
    !ALLOWED_WHILE_MUST_CHANGE.has(c.req.path)
  ) {
    return c.json(
      { error: { code: 'must_change_password', message: 'Bạn cần đổi mật khẩu trước đã' } },
      403,
    );
  }
  return next();
});
