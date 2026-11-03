import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

// Chạy bằng `eslint -c config/eslint.config.js` từ gốc dự án; mẫu đường dẫn tính từ gốc.
export default defineConfig(
  {
    ignores: [
      'dist/',
      '.wrangler/',
      'node_modules/',
      'test-results/',
      'playwright-report/',
      '**/worker-configuration.d.ts',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      // Quy tắc bảo mật: mọi nội dung hiển thị qua JSX, không chèn HTML thô.
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'Cấm dangerouslySetInnerHTML — hiển thị qua JSX.',
        },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: { globals: { console: 'readonly', process: 'readonly' } },
  },
);
