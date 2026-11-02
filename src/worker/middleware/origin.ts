import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../index';

// Mọi request ghi (khác GET/HEAD) phải đến từ chính trang này.
export const checkOrigin = createMiddleware<AppEnv>(async (c, next) => {
  if (c.req.method === 'GET' || c.req.method === 'HEAD') return next();
  if (c.req.header('Origin') !== new URL(c.req.url).origin) {
    return c.json({ error: { code: 'bad_origin', message: 'Yêu cầu không hợp lệ' } }, 403);
  }
  return next();
});
