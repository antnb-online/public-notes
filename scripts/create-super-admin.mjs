// Tạo tài khoản super admin ban đầu (T21). Chạy lại với cùng tên đăng nhập thì không đổi gì.
// Dùng: node scripts/create-super-admin.mjs <tên_đăng_nhập> "<Tên hiển thị>" [--env dev|prod]
//   không có --env → D1 local (dùng cho `npm run dev`).
// Mật khẩu tạm chỉ in ra một lần; lần đăng nhập đầu bắt buộc đổi.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { webcrypto as crypto } from 'node:crypto';
import { hashPassword, toBase64Url } from '../src/shared/password.ts';

const args = process.argv.slice(2);
const envIndex = args.indexOf('--env');
const env = envIndex === -1 ? null : args.splice(envIndex, 2)[1];
const [rawUsername, displayName] = args;
const username = rawUsername?.trim().toLowerCase();

if (!username || !displayName?.trim() || (env !== null && env !== 'dev' && env !== 'prod')) {
  console.error(
    'Dùng: node scripts/create-super-admin.mjs <tên_đăng_nhập> "<Tên hiển thị>" [--env dev|prod]',
  );
  process.exit(1);
}
if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
  console.error('Tên đăng nhập: 3–32 ký tự a-z, 0-9, dấu chấm, gạch ngang, gạch dưới.');
  process.exit(1);
}

// wrangler d1 execute không bind tham số được → tên đăng nhập đã kiểm bằng regex,
// tên hiển thị nhân đôi dấu nháy; hash và id chỉ gồm ký tự base64url/hex.
const quote = (text) => `'${text.replaceAll("'", "''")}'`;
const password = toBase64Url(crypto.getRandomValues(new Uint8Array(12)));
const sql = `INSERT INTO accounts (id, username, display_name, password_hash, must_change_password, role, created_at)
VALUES (${quote(crypto.randomUUID())}, ${quote(username)}, ${quote(displayName.trim())},
  ${quote(await hashPassword(password))}, 1, 'super_admin', ${Date.now()})
ON CONFLICT (username) DO NOTHING;`;

const target = env ? ['--remote', '--env', env] : ['--local'];
const wrangler = (...args) => {
  // Gọi thẳng wrangler bằng node (không qua shell) để tham số không bị shell diễn giải.
  const result = spawnSync(
    process.execPath,
    ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'DB', ...target, '--json', ...args],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) {
    console.error(result.stderr || result.stdout);
    process.exit(1);
  }
  return JSON.parse(result.stdout.slice(result.stdout.indexOf('[')));
};
const exists = () =>
  wrangler('--command', `SELECT 1 FROM accounts WHERE username = ${quote(username)}`)[0].results
    .length > 0;

if (exists()) {
  console.log(`Tài khoản "${username}" đã có, không thay đổi gì.`);
  process.exit(0);
}
const dir = mkdtempSync(join(tmpdir(), 'super-admin-'));
const file = join(dir, 'insert.sql');
writeFileSync(file, sql);
try {
  wrangler('--file', file);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
if (!exists()) {
  console.error('Không ghi được tài khoản vào D1.');
  process.exit(1);
}
console.log(`Đã tạo super admin "${username}" (${env ?? 'local'}).`);
console.log(`Mật khẩu tạm (chỉ hiện lần này): ${password}`);
console.log('Đăng nhập tại /dang-nhap, hệ thống sẽ bắt đổi mật khẩu.');
