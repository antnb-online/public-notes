import { Hono } from 'hono';
import type { AppEnv } from '../index';

export const me = new Hono<AppEnv>().get('/', async (c) => {
  const row = await c.env.DB.prepare('SELECT nickname, avatar_color FROM devices WHERE id = ?')
    .bind(c.get('deviceId'))
    .first<{ nickname: string; avatar_color: string }>();
  const account = c.get('account');
  return c.json({
    nickname: row!.nickname,
    avatar_color: row!.avatar_color,
    account: account && {
      display_name: account.display_name,
      role: account.role,
      must_change_password: account.must_change_password,
    },
  });
});
