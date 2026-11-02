import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { gateHeaders } from '../helpers/gate';

describe('/api', () => {
  it('GET /api/health trả { ok: true }', async () => {
    const res = await exports.default.fetch('https://example.com/api/health', {
      headers: await gateHeaders(),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('route không tồn tại trả lỗi 404 đúng định dạng', async () => {
    const res = await exports.default.fetch('https://example.com/api/khong-co', {
      headers: await gateHeaders(),
    });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: { code: 'not_found', message: 'Không tìm thấy địa chỉ này' },
    });
  });
});
