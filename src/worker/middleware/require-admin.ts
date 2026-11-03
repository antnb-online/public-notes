import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../index';

// Mọi route /api/admin/* chỉ cho phiên super admin.
export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const account = c.get('account');
  if (!account) {
    return c.json({ error: { code: 'not_logged_in', message: 'Bạn chưa đăng nhập' } }, 401);
  }
  if (account.role !== 'super_admin') {
    return c.json(
      { error: { code: 'forbidden', message: 'Bạn không có quyền vào trang quản trị' } },
      403,
    );
  }
  return next();
});
