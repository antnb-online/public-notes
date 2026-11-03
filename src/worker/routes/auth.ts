import { Hono } from 'hono';
import { PASSWORD_MIN } from '../../shared/constants';
import { hashPassword, verifyPassword } from '../../shared/password';
import { graphemeLength } from '../../shared/text';
import type { AppEnv } from '../index';
import { endSessionCookie, startSession } from '../middleware/session';

const MAX_FAILED = 5;
const LOCK_MS = 15 * 60 * 1000;
const INPUT_MAX = 200;

const WRONG = { error: { code: 'wrong_credentials', message: 'Sai tên đăng nhập hoặc mật khẩu' } };
const LOCKED = {
  error: { code: 'account_locked', message: 'Sai quá nhiều lần, thử lại sau 15 phút nhé' },
};
const fail = (code: string, message: string) => ({ error: { code, message } });

// Hash giả: tên đăng nhập không tồn tại cũng tốn thời gian như sai mật khẩu.
let dummyHash: Promise<string> | undefined;

const isText = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= INPUT_MAX;

type AccountRow = {
  id: string;
  display_name: string;
  role: string;
  password_hash: string;
  must_change_password: number;
  active: number;
  failed_logins: number;
  locked_until: number | null;
};

export const auth = new Hono<AppEnv>()
  .post('/login', async (c) => {
    const db = c.env.DB;
    const input = await c.req.json<{ username?: unknown; password?: unknown }>().catch(() => null);
    const username = input?.username;
    const password = input?.password;
    if (!isText(username) || !isText(password)) return c.json(WRONG, 401);

    const now = Date.now();
    const row = await db
      .prepare('SELECT * FROM accounts WHERE username = ?')
      .bind(username.trim().toLowerCase())
      .first<AccountRow>();
    if (!row || row.active !== 1) {
      await verifyPassword(password, await (dummyHash ??= hashPassword('dummy')));
      return c.json(WRONG, 401);
    }
    if (row.locked_until !== null && row.locked_until > now) return c.json(LOCKED, 429);

    if (!(await verifyPassword(password, row.password_hash))) {
      const failed = row.failed_logins + 1;
      const locked = failed >= MAX_FAILED;
      await db
        .prepare('UPDATE accounts SET failed_logins = ?, locked_until = ? WHERE id = ?')
        .bind(locked ? 0 : failed, locked ? now + LOCK_MS : null, row.id)
        .run();
      return locked ? c.json(LOCKED, 429) : c.json(WRONG, 401);
    }

    await db
      .prepare('UPDATE accounts SET failed_logins = 0, locked_until = NULL WHERE id = ?')
      .bind(row.id)
      .run();
    await startSession(c, row.id);
    return c.json({
      display_name: row.display_name,
      role: row.role,
      must_change_password: row.must_change_password === 1,
    });
  })
  .post('/logout', async (c) => {
    const account = c.get('account');
    if (account) {
      await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(account.session_id).run();
    }
    endSessionCookie(c);
    return c.body(null, 204);
  })
  .post('/password', async (c) => {
    const account = c.get('account');
    if (!account) return c.json(fail('not_logged_in', 'Bạn chưa đăng nhập'), 401);
    const input = await c.req
      .json<{ current_password?: unknown; new_password?: unknown }>()
      .catch(() => null);
    const current = input?.current_password;
    const next = input?.new_password;
    if (
      typeof next !== 'string' ||
      next.length > INPUT_MAX ||
      graphemeLength(next) < PASSWORD_MIN
    ) {
      return c.json(fail('weak_password', `Mật khẩu mới cần ít nhất ${PASSWORD_MIN} ký tự`), 400);
    }

    const db = c.env.DB;
    const stored = await db
      .prepare('SELECT password_hash FROM accounts WHERE id = ?')
      .bind(account.id)
      .first<string>('password_hash');
    if (!isText(current) || !(await verifyPassword(current, stored!))) {
      return c.json(fail('wrong_password', 'Mật khẩu hiện tại chưa đúng'), 400);
    }
    if (current === next) {
      return c.json(fail('same_password', 'Mật khẩu mới phải khác mật khẩu cũ'), 400);
    }

    await db.batch([
      db
        .prepare('UPDATE accounts SET password_hash = ?, must_change_password = 0 WHERE id = ?')
        .bind(await hashPassword(next), account.id),
      // Đăng xuất mọi nơi khác, giữ phiên đang dùng.
      db
        .prepare('DELETE FROM sessions WHERE account_id = ? AND id != ?')
        .bind(account.id, account.session_id),
    ]);
    return c.body(null, 204);
  });
