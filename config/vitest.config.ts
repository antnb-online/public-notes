import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

const migrations = await readD1Migrations(fileURLToPath(new URL('../migrations', import.meta.url)));

// Mật khẩu chung dùng trong test; khớp test/helpers/gate.ts. Cùng định dạng src/shared/password.ts.
const TEST_PASSWORD = 'mat khau test';
const salt = randomBytes(16);
const hash = pbkdf2Sync(TEST_PASSWORD, salt, 100_000, 32, 'sha256');
const passwordHash = `pbkdf2-sha256$100000$${salt.toString('base64url')}$${hash.toString('base64url')}`;

export default defineConfig({
  // File cấu hình nằm trong config/, gốc dự án là thư mục cha.
  root: fileURLToPath(new URL('..', import.meta.url)),
  plugins: [
    cloudflareTest({
      wrangler: { configPath: fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)) },
      // Test luôn bật cổng thật (ghi đè .dev.vars).
      miniflare: {
        bindings: {
          GATE_MODE: 'verify',
          GATE_SECRET: 'khoa-ky-cookie-test',
          SHARED_PASSWORD_HASH: passwordHash,
          TEST_MIGRATIONS: migrations,
        },
      },
    }),
  ],
  test: {
    include: ['test/worker/**/*.test.ts', 'test/shared/**/*.test.ts'],
    setupFiles: ['test/helpers/db.ts'],
    // Mỗi lần qua cổng/đăng nhập là một lần PBKDF2 100.000 vòng; test đăng nhập nhiều lần
    // chạy song song dễ vượt mặc định 5 giây.
    testTimeout: 30_000,
  },
});
