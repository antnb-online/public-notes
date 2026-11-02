import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

// setupFiles: áp migrations/ vào D1 test trước mỗi file test (bỏ qua migration đã chạy).
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
