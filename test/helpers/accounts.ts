import { env, exports } from 'cloudflare:workers';
import { hashPassword } from '../../src/shared/password';
import { ORIGIN } from './gate';

type Headers = Record<string, string>;

/** Tạo tài khoản có mật khẩu thật (băm như production). */
export async function createAccount(
  opts: { role?: 'identified' | 'super_admin'; mustChange?: boolean; password?: string } = {},
) {
  const id = crypto.randomUUID();
  const username = `u${id.slice(0, 8)}`;
  const password = opts.password ?? 'mat-khau-dai-du-10';
  await env.DB.prepare(
    `INSERT INTO accounts (id, username, display_name, password_hash, must_change_password, role, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      username,
      `Tên ${username}`,
      await hashPassword(password),
      opts.mustChange ? 1 : 0,
      opts.role ?? 'identified',
      Date.now(),
    )
    .run();
  return { id, username, password };
}

export function postJson(path: string, headers: Headers, body?: unknown) {
  return exports.default.fetch(`${ORIGIN}/api${path}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
}

/** Cookie `sid=...` trong Set-Cookie, nếu có. */
export const sidCookie = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith('sid='))
    ?.split(';')[0];

/** Đăng nhập trên thiết bị có sẵn; trả header đã kèm cookie `sid`. */
export async function login(headers: Headers, username: string, password: string) {
  const res = await postJson('/login', headers, { username, password });
  const sid = sidCookie(res);
  if (res.status !== 200 || !sid) throw new Error(`Không đăng nhập được: ${res.status}`);
  return { ...headers, Cookie: `${headers.Cookie}; ${sid}` };
}
