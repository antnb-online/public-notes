import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // File cấu hình nằm trong config/, gốc dự án là thư mục cha.
  root: fileURLToPath(new URL('..', import.meta.url)),
  plugins: [preact(), cloudflare()],
});
