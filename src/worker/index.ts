import { Hono } from 'hono';
import { scheduled } from './cron';
import { requireGate } from './middleware/gate';
import { checkOrigin } from './middleware/origin';
import { gate } from './routes/gate';

export type AppEnv = { Bindings: Env };

const app = new Hono<AppEnv>().basePath('/api');

app.use('*', checkOrigin, requireGate);

app.route('/gate', gate);
app.get('/health', (c) => c.json({ ok: true }));

app.notFound((c) =>
  c.json({ error: { code: 'not_found', message: 'Không tìm thấy địa chỉ này' } }, 404),
);

export default { fetch: app.fetch, scheduled } satisfies ExportedHandler<Env>;
