import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { scheduled } from './cron';
import { device } from './middleware/device';
import { requireGate } from './middleware/gate';
import { checkOrigin } from './middleware/origin';
import { type Account, session } from './middleware/session';
import { auth } from './routes/auth';
import { gate } from './routes/gate';
import { me } from './routes/me';
import { meta } from './routes/meta';
import { admin } from './routes/admin';
import { archive } from './routes/archive';
import { comments } from './routes/comments';
import { images } from './routes/images';
import { notes } from './routes/notes';
import { reactions } from './routes/reactions';
import { reports } from './routes/reports';
import { wall } from './routes/wall';

export type AppEnv = {
  Bindings: Env;
  Variables: { deviceId: string; account: Account | null };
};

const app = new Hono<AppEnv>().basePath('/api');

// Header bảo mật cho mọi phản hồi API (T31); SPA đặt trong public/_headers.
app.use(
  '*',
  secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    xFrameOptions: 'DENY',
  }),
);
app.use('*', checkOrigin, requireGate, session, device);

app.route('/gate', gate);
app.route('/', auth);
app.route('/me', me);
app.route('/meta', meta);
app.route('/notes', notes);
app.route('/notes', reactions);
app.route('/notes', comments);
app.route('/notes', reports);
app.route('/wall', wall);
app.route('/archive', archive);
app.route('/images', images);
app.route('/admin', admin);
app.get('/health', (c) => c.json({ ok: true }));

app.notFound((c) =>
  c.json({ error: { code: 'not_found', message: 'Không tìm thấy địa chỉ này' } }, 404),
);

export default { fetch: app.fetch, scheduled } satisfies ExportedHandler<Env>;
