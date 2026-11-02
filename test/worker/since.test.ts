import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';
import { insertNote } from '../helpers/notes';

const since = async (headers: Record<string, string>, ts: string) => {
  const res = await exports.default.fetch(`${ORIGIN}/api/wall/since?ts=${ts}`, { headers });
  return { status: res.status, body: (await res.json()) as { count?: number } };
};

describe('GET /api/wall/since', () => {
  it('đếm note mới của người khác sau mốc ts', async () => {
    const reader = await deviceHeaders();
    const writer = await deviceHeaders();
    // Mốc tương lai xa để không đụng note của các test khác trong file.
    const base = Date.now() + 10 * 60 * 1000;
    await insertNote(writer.deviceId, { created_at: base - 1 });
    await insertNote(writer.deviceId, { created_at: base + 1 });
    await insertNote(writer.deviceId, { created_at: base + 2 });

    expect(await since(reader.headers, String(base))).toEqual({ status: 200, body: { count: 2 } });
    expect((await since(reader.headers, String(base + 2))).body).toEqual({ count: 0 });
  });

  it('không đếm note của chính mình, pending của người khác, note ẩn, lưu trữ hay ghim', async () => {
    const reader = await deviceHeaders();
    const writer = await deviceHeaders();
    const base = Date.now() + 20 * 60 * 1000;
    await insertNote(reader.deviceId, { created_at: base + 1 });
    await insertNote(writer.deviceId, {
      created_at: base + 1,
      image_key: 'k',
      image_status: 'pending',
    });
    await insertNote(writer.deviceId, { created_at: base + 1, status: 'hidden_by_admin' });
    await insertNote(writer.deviceId, { created_at: base + 1, archived_at: base + 2 });
    await insertNote(writer.deviceId, { created_at: base + 1, pinned_until: base + 99_999_999 });

    expect((await since(reader.headers, String(base))).body).toEqual({ count: 0 });
  });

  it('ts thiếu hoặc sai → 400; chưa qua cổng → 401', async () => {
    const { headers } = await deviceHeaders();
    for (const ts of ['', 'abc', '-1', '1.5', '9'.repeat(20)]) {
      expect((await since(headers, ts)).status).toBe(400);
    }
    const res = await exports.default.fetch(`${ORIGIN}/api/wall/since?ts=1`);
    expect(res.status).toBe(401);
  });
});
