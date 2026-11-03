import { defineConfig, devices } from '@playwright/test';

// Chạy bằng `playwright test -c config/playwright.config.ts`; đường dẫn tính từ config/.
// E2e dùng `npm run dev` (GATE_MODE=dev-insecure chỉ có hiệu lực trên localhost).
const BASE_URL = 'http://localhost:5173';

export default defineConfig({
  testDir: '../e2e',
  outputDir: '../test-results',
  // Chạy lần lượt: ca cuộn vô hạn dựa vào thứ tự note trên tường.
  workers: 1,
  reporter: [['list']],
  use: { baseURL: BASE_URL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: true,
    cwd: '..',
  },
});
