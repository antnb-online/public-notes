import { fileURLToPath } from 'node:url';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vitest/config';

// Test client (Preact) chạy trong jsdom; Worker test ở config/vitest.config.ts.
export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  plugins: [preact()],
  test: {
    environment: 'jsdom',
    include: ['test/client/**/*.test.{ts,tsx}'],
  },
});
