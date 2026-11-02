import { env, exports } from 'cloudflare:workers';
import { Hono } from 'hono';
import { serializeSigned } from 'hono/utils/cookie';
import { describe, expect, it } from 'vitest';
import type { AppEnv } from '../../src/worker/index';
import { requireGate } from '../../src/worker/middleware/gate';
import gateRouteSource from '../../src/worker/routes/gate.ts?raw';
import wranglerConfig from '../../wrangler.jsonc?raw';
import { ORIGIN, TEST_PASSWORD, gateHeaders, postGate } from '../helpers/gate';

const health = (headers: Record<string, string> = {}) =>
  exports.default.fetch(`${ORIGIN}/api/health`, { headers });

describe('cổng mật khẩu chung', () => {
  it('không có cookie → 401', async () => {
    const res = await health();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: { code: 'gate_required', message: 'Nhập mật khẩu công ty để vào' },
    });
  });

  it('đúng mật khẩu → 204, cookie an toàn, dùng cookie vào được', async () => {
    const res = await postGate(TEST_PASSWORD);
    expect(res.status).toBe(204);
    const setCookie = res.headers.get('Set-Cookie') ?? '';
    expect(setCookie).toMatch(/^gate=/);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Max-Age=2592000');
    expect((await health(await gateHeaders())).status).toBe(200);
  });

  it('sai mật khẩu hoặc body hỏng → 401', async () => {
    expect((await postGate('sai roi')).status).toBe(401);
    expect((await postGate(123)).status).toBe(401);
    expect((await postGate('x'.repeat(201))).status).toBe(401);
  });

  it('cookie bị sửa → 401', async () => {
    const { Cookie } = await gateHeaders();
    const forged = Cookie.replace(/=(\d)/, (_, d) => `=${(Number(d) + 1) % 10}`);
    expect((await health({ Cookie: forged })).status).toBe(401);
  });

  it('cookie ký theo mật khẩu cũ → 401 (đổi mật khẩu đẩy mọi người ra)', async () => {
    const value = String(Date.now() + 60_000);
    const old = await serializeSigned('gate', value, `${env.GATE_SECRET}:hash-cu`);
    expect((await health({ Cookie: old.split(';')[0]! })).status).toBe(401);
  });

  it('cookie hết hạn → 401', async () => {
    const key = `${env.GATE_SECRET}:${env.SHARED_PASSWORD_HASH}`;
    const expired = await serializeSigned('gate', String(Date.now() - 1000), key);
    expect((await health({ Cookie: expired.split(';')[0]! })).status).toBe(401);
  });

  it('POST thiếu hoặc sai Origin → 403', async () => {
    expect((await postGate(TEST_PASSWORD, { Origin: 'https://khac.example.com' })).status).toBe(
      403,
    );
    const res = await exports.default.fetch(`${ORIGIN}/api/gate`, {
      method: 'POST',
      body: JSON.stringify({ password: TEST_PASSWORD }),
    });
    expect(res.status).toBe(403);
  });

  it('quá 5 lần/phút từ một IP → 429', async () => {
    const ip = { 'CF-Connecting-IP': '10.9.9.9' };
    // Bộ đếm theo cửa sổ 60 giây cố định: 11 lần thì dù vắt qua 2 cửa sổ vẫn có cửa sổ ≥ 6 lần.
    const statuses = [];
    for (let i = 0; i < 11; i++) statuses.push((await postGate('sai', ip)).status);
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(new Set(statuses)).toEqual(new Set([401, 429]));
  });

  it('dev-insecure: chỉ cho qua trên localhost', async () => {
    const app = new Hono<AppEnv>().use(requireGate).get('/', (c) => c.text('ok'));
    const devEnv = { ...env, GATE_MODE: 'dev-insecure' };
    expect((await app.request('http://localhost:5173/', {}, devEnv)).status).toBe(200);
    expect((await app.request('https://x.workers.dev/', {}, devEnv)).status).toBe(401);
  });

  it('wrangler.jsonc: mọi môi trường đều GATE_MODE = verify, không chứa secret', () => {
    const json = wranglerConfig.replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1');
    const cfg = JSON.parse(json) as {
      vars: Record<string, string>;
      env: Record<string, { vars: Record<string, string> }>;
    };
    expect(cfg.vars).toEqual({ GATE_MODE: 'verify' });
    expect(Object.keys(cfg.env).sort()).toEqual(['dev', 'prod']);
    for (const e of Object.values(cfg.env)) expect(e.vars).toEqual({ GATE_MODE: 'verify' });
    expect(wranglerConfig).not.toContain('dev-insecure');
    expect(wranglerConfig).not.toContain('pbkdf2-sha256$');
  });

  it('route không log gì', () => {
    expect(gateRouteSource).not.toMatch(/console\./);
  });
});
