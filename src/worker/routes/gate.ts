import { Hono } from 'hono';
import { verifyPassword } from '../../shared/password';
import type { AppEnv } from '../index';
import { issueGateCookie } from '../middleware/gate';

export const gate = new Hono<AppEnv>().post('/', async (c) => {
  // Chống dò mật khẩu: giới hạn theo IP, IP không được lưu ở đâu.
  const { success } = await c.env.GATE_LIMITER.limit({
    key: c.req.header('CF-Connecting-IP') ?? 'local',
  });
  if (!success) {
    return c.json(
      { error: { code: 'too_many_attempts', message: 'Bạn thử nhiều quá, đợi một phút nhé' } },
      429,
    );
  }

  const body = await c.req.json<{ password?: unknown }>().catch(() => null);
  const password = body?.password;
  const ok =
    typeof password === 'string' &&
    password.length <= 200 &&
    !!c.env.SHARED_PASSWORD_HASH &&
    (await verifyPassword(password, c.env.SHARED_PASSWORD_HASH));
  if (!ok) {
    return c.json({ error: { code: 'wrong_password', message: 'Mật khẩu chưa đúng' } }, 401);
  }

  await issueGateCookie(c);
  return c.body(null, 204);
});
