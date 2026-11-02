import { getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../index';
import { createDevice } from '../lib/nickname';

// Danh tính ẩn danh theo thiết bị: cookie `did` → bảng devices. Không liên kết với tài khoản.

const COOKIE = 'did';
const MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

export const device = createMiddleware<AppEnv>(async (c, next) => {
  // Đăng nhập cổng chưa cần thiết bị; tránh tạo thiết bị cho lần nhập sai mật khẩu.
  if (c.req.path === '/api/gate') return next();

  const cookieId = getCookie(c, COOKIE);
  const known =
    cookieId &&
    (await c.env.DB.prepare('SELECT id FROM devices WHERE id = ?')
      .bind(cookieId)
      .first<string>('id'));
  if (known) {
    c.set('deviceId', known);
  } else {
    const { id } = await createDevice(c.env.DB);
    setCookie(c, COOKIE, id, {
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/',
      maxAge: MAX_AGE_SECONDS,
    });
    c.set('deviceId', id);
  }
  return next();
});
