import { fileURLToPath } from 'node:url';
import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // File cấu hình nằm trong config/, gốc dự án là thư mục cha.
  root: fileURLToPath(new URL('..', import.meta.url)),
  plugins: [
    cloudflareTest({
      wrangler: { configPath: fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)) },
    }),
  ],
  test: {
    include: ['test/worker/**/*.test.ts', 'test/shared/**/*.test.ts'],
  },
});
