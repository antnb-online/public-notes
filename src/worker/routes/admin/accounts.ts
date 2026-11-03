import { Hono } from 'hono';
import { hashPassword } from '../../../shared/password';
import { graphemeLength } from '../../../shared/text';
import type { AppEnv } from '../../index';
import { audit } from '../../lib/audit';
import { tempPassword } from '../../lib/crypto';

// Quản lý tài khoản định danh (T28). Không có cách nào tạo/sửa super admin từ đây:
// tài khoản tạo mới luôn `identified`, và chỉ tài khoản `identified` mới thu hồi/đặt lại được.

const USERNAME = /^[a-z0-9._-]{3,32}$/;
const DISPLAY_NAME_MAX = 50;

const fail = (code: string, message: string) => ({ error: { code, message } });
const NOT_FOUND = fail('not_found', 'Không tìm thấy tài khoản này');

type AccountRow = {
  id: string;
  username: string;
  display_name: string;
  role: string;
  active: number;
  must_change_password: number;
  created_at: number;
};

// Chỉ xoá phiên của người dùng định danh (không bao giờ đăng xuất super admin qua đây).
const deleteSessions = (db: D1Database, id: string) =>
  db
    .prepare(
      `DELETE FROM sessions WHERE account_id = ?1
         AND EXISTS (SELECT 1 FROM accounts WHERE id = ?1 AND role = 'identified')`,
    )
    .bind(id);

export const adminAccounts = new Hono<AppEnv>()
  .get('/', async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT id, username, display_name, role, active, must_change_password, created_at
       FROM accounts ORDER BY created_at`,
    ).all<AccountRow>();
    return c.json({
      accounts: results.map((r) => ({
        ...r,
        active: r.active === 1,
        must_change_password: r.must_change_password === 1,
      })),
    });
  })
  .post('/', async (c) => {
    const input = await c.req
      .json<{ username?: unknown; display_name?: unknown }>()
      .catch(() => null);
    const username = typeof input?.username === 'string' ? input.username.trim().toLowerCase() : '';
    const displayName =
      typeof input?.display_name === 'string' ? input.display_name.normalize('NFC').trim() : '';
    if (!USERNAME.test(username)) {
      return c.json(
        fail('invalid_username', 'Tên đăng nhập 3–32 ký tự: chữ không dấu, số, dấu . - _'),
        400,
      );
    }
    if (!displayName || graphemeLength(displayName) > DISPLAY_NAME_MAX) {
      return c.json(
        fail('invalid_display_name', `Tên hiển thị cần 1–${DISPLAY_NAME_MAX} ký tự`),
        400,
      );
    }

    const db = c.env.DB;
    const id = crypto.randomUUID();
    const password = tempPassword();
    // Tham số role (nếu có) bị bỏ qua: luôn tạo người dùng định danh.
    const [inserted] = await db.batch([
      db
        .prepare(
          `INSERT INTO accounts (id, username, display_name, password_hash, must_change_password,
             role, created_at)
           VALUES (?, ?, ?, ?, 1, 'identified', ?)
           ON CONFLICT (username) DO NOTHING`,
        )
        .bind(id, username, displayName, await hashPassword(password), Date.now()),
      audit(db, c.get('account')!.id, 'create', 'account', id, { onlyIfChanged: true }),
    ]);
    if (inserted!.meta.changes === 0) {
      return c.json(fail('username_taken', 'Tên đăng nhập này đã có người dùng'), 409);
    }
    // Mật khẩu tạm chỉ trả đúng lần này; D1 chỉ giữ bản băm.
    return c.json({ id, username, display_name: displayName, temp_password: password }, 201);
  })
  .post('/:id/revoke', async (c) => {
    const db = c.env.DB;
    const id = c.req.param('id');
    // Thu hồi có hiệu lực ngay: xoá mọi phiên. Note cũ giữ tên, bỏ dấu ✓ (Q8 mặc định).
    const [updated] = await db.batch([
      db
        .prepare(
          "UPDATE accounts SET active = 0 WHERE id = ? AND role = 'identified' AND active = 1",
        )
        .bind(id),
      audit(db, c.get('account')!.id, 'revoke', 'account', id, { onlyIfChanged: true }),
      deleteSessions(db, id),
    ]);
    if (updated!.meta.changes === 0) return c.json(NOT_FOUND, 404);
    return c.json({ ok: true });
  })
  .post('/:id/reset-password', async (c) => {
    const db = c.env.DB;
    const id = c.req.param('id');
    const password = tempPassword();
    const [updated] = await db.batch([
      db
        .prepare(
          `UPDATE accounts SET password_hash = ?, must_change_password = 1, failed_logins = 0,
             locked_until = NULL
           WHERE id = ? AND role = 'identified' AND active = 1`,
        )
        .bind(await hashPassword(password), id),
      audit(db, c.get('account')!.id, 'reset_password', 'account', id, { onlyIfChanged: true }),
      deleteSessions(db, id),
    ]);
    if (updated!.meta.changes === 0) return c.json(NOT_FOUND, 404);
    return c.json({ temp_password: password });
  });
