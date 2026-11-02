import type { Context } from 'hono';
import { getSignedCookie, setSignedCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../index';

// Cổng vào bằng mật khẩu chung (D14). Cookie chỉ chứa thời điểm hết hạn, không định danh ai.
// Khoá ký gồm cả hash mật khẩu → đổi mật khẩu là mọi cookie cũ mất hiệu lực.

const COOKIE = 'gate';
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // Q1: 30 ngày
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const signingKey = (env: Env) => `${env.GATE_SECRET}:${env.SHARED_PASSWORD_HASH}`;

export async function issueGateCookie(c: Context<AppEnv>) {
  const expiresAt = Date.now() + MAX_AGE_SECONDS * 1000;
  await setSignedCookie(c, COOKIE, String(expiresAt), signingKey(c.env), {
    httpOnly: true,
    secure: true,
    sameSite: 'Strict',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  });
}

export const requireGate = createMiddleware<AppEnv>(async (c, next) => {
  if (c.req.method === 'POST' && c.req.path === '/api/gate') return next();

  const denied = () =>
    c.json({ error: { code: 'gate_required', message: 'Nhập mật khẩu công ty để vào' } }, 401);

  if (c.env.GATE_MODE === 'dev-insecure') {
    // Chỉ dùng khi chạy local (.dev.vars); ở mọi host khác thì từ chối.
    if (!LOCAL_HOSTS.has(new URL(c.req.url).hostname)) return denied();
    return next();
  }

  if (!c.env.GATE_SECRET || !c.env.SHARED_PASSWORD_HASH) return denied();
  const value = await getSignedCookie(c, signingKey(c.env), COOKIE);
  if (!value || !(Number(value) > Date.now())) return denied();
  return next();
});
