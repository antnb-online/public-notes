import type { D1Migration } from 'cloudflare:test';

// Binding chỉ có trong test (config/vitest.config.ts).
declare global {
  namespace Cloudflare {
    interface Env {
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
